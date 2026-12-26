import { getAgentDir, type ExtensionAPI, type ExtensionToolContext, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Type } from "typebox";
import { consoleSpentTodayUsd, observeAnthropicApi } from "./api.ts";
import { observeAnthropic } from "./anthropic.ts";
import { goFallback, goCache, codexbarQueries } from "./telemetry.ts";
import { observeCodexbarCredits } from "./credits.ts";
import { readLedger } from "../anthropic-api.ts";
import { QuotaCache } from "./cache.ts";
import { LastSuccess } from "./codexbar.ts";
import { createLoginNotifier } from "./login.ts";
import { compactResult } from "./compact.ts";
import { createResetSignals } from "./reset-signals.ts";
import { publishReset, RESET_ENTRY, type CodexReset } from "./reset-observation.ts";
import type { CreditsObservation } from "./credits.ts";
import { observe, PROVIDERS, unavailable, type Observation, type Helpers } from "./quota.ts";

async function loadHelpers(signal: AbortSignal): Promise<Helpers | undefined> {
  if (signal.aborted) return undefined;
  let abortLoad!: () => void;
  const interrupted = new Promise<never>((_resolve, reject) => {
    abortLoad = () => reject(new Error("Loading interrupted"));
    if (signal.aborted) abortLoad();
    else signal.addEventListener("abort", abortLoad, { once: true });
  });
  const load = (async () => {
    const root = join(getAgentDir(), "npm", "node_modules", "@narumitw", "pi-usage");
    let manifest: unknown;
    try {
      manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    } catch {
      return undefined;
    }
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) || !("name" in manifest) || !("version" in manifest)) return undefined;
    // Exact pin, matching the versioned install in settings.json: bump both together after `node scripts/test-pi-quota-status.mjs --runtime <pi>` passes on the new release.
    if (manifest.name !== "@narumitw/pi-usage" || manifest.version !== "0.66.0") return undefined;
    const addon = await import(pathToFileURL(join(root, "dist", "index.ts")).href);
    // SAFETY: The three helper exports were checked above against the runtime contract.
    return [addon.adapterForProvider, addon.resolveUsageAuth, addon.queryProviderUsage].every((value) => typeof value === "function")
      ? addon as unknown as Helpers
      : undefined;
  })();
  try {
    return await Promise.race([load, interrupted]);
  } finally {
    signal.removeEventListener("abort", abortLoad);
  }
}

const nullableNumber = Type.Union([Type.Number(), Type.Null()]);
const status = Type.Union([Type.Literal("fresh"), Type.Literal("unknown"), Type.Literal("unavailable")]);
const consoleSchema = Type.Object({
  totalBalanceUsd: Type.Number(),
  grants: Type.Array(Type.Object({ label: Type.Literal("Prepaid grant"), grantUsd: Type.Number(), remainingUsd: Type.Number(), expiresAt: Type.Union([Type.String(), Type.Null()]) }, { additionalProperties: false })),
  monthSpendUsd: Type.Union([Type.Number(), Type.Null()]),
}, { additionalProperties: false });
const SELECTABLE = [...PROVIDERS, "codexbarCredits"] as const;
const cacheSchema = Type.Optional(Type.Object({ hit: Type.Boolean(), ageMs: Type.Number(), ttlMs: Type.Number() }, { additionalProperties: false }));
const usageWindows = Type.Array(Type.Object({
  usedPercent: Type.Number(), windowMinutes: Type.Number(), resetsAt: nullableNumber,
  expectedUsedPercent: nullableNumber, etaSeconds: nullableNumber,
  willLastToReset: Type.Union([Type.Boolean(), Type.Null()]),
}, { additionalProperties: false }));
const outputSchema = Type.Object({
  compact: Type.Optional(Type.String()),
  codexReset: Type.Optional(Type.Object({
    status: Type.Union([Type.Literal("announced"), Type.Literal("none"), Type.Literal("unavailable"), Type.Literal("conflict")]),
    deadlineMs: nullableNumber,
    validUntilMs: Type.Optional(Type.Number()),
    postId: Type.Union([Type.String({ pattern: "^[0-9]{1,24}$" }), Type.Null()]),
    checkedAt: Type.Number(),
    eligible: Type.Boolean(),
  }, { additionalProperties: false })),
  codexbarGo: Type.Optional(Type.Union([Type.Null(), Type.Object({
    status: Type.Literal("fresh"), capturedAt: Type.Number(), cache: cacheSchema, updatedAt: Type.Number(), windows: usageWindows,
  }, { additionalProperties: false })])),
  codexbarCredits: Type.Optional(Type.Object({
    source: Type.Union([Type.Literal("codexbar-codex-oauth"), Type.Null()]),
    cache: cacheSchema,
    capturedAt: nullableNumber,
    status: Type.Union([Type.Literal("fresh"), Type.Literal("unavailable")]),
    reason: Type.Union(["ok", "dependency-unavailable", "query-failed", "auth-expired", "network-failed", "rate-limited", "timeout", "cancelled"].map((reason) => Type.Literal(reason))),
    updatedAt: Type.Optional(nullableNumber),
    exact: Type.Optional(Type.Union([Type.Boolean(), Type.Null()])),
    service: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    resetCredits: Type.Optional(nullableNumber),
    nextExpiresAt: Type.Optional(nullableNumber),
    windows: Type.Optional(usageWindows),
    remainingCredits: nullableNumber,
    balanceIsWorkspace: Type.Union([Type.Boolean(), Type.Null()]),
    staleLastSuccess: Type.Optional(Type.Object({
      status: Type.Literal("stale"), capturedAt: Type.Number(), ageMs: Type.Number(), remainingCredits: Type.Number(), balanceIsWorkspace: Type.Boolean(),
    }, { additionalProperties: false })),
  }, { additionalProperties: false })),
  providers: Type.Array(Type.Object({
    provider: Type.Union(PROVIDERS.map((provider) => Type.Literal(provider))),
    source: Type.Union([Type.Literal("openai-chatgpt-auth"), Type.Literal("openai-chatgpt-companion-experimental"), Type.Literal("anthropic-oauth-usage"), Type.Literal("codexbar-console-web"), Type.Literal("github-copilot-user"), Type.Literal("opencode-zen-usage"), Type.Null()]),
    cache: cacheSchema,
    capturedAt: nullableNumber,
    status,
    reason: Type.Union(["ok", "unsupported", "no-quota-data", "dependency-unavailable", "auth-unavailable", "auth-failed", "auth-expired", "query-failed", "network-failed", "rate-limited", "identity-changed", "timeout", "cancelled"].map((reason) => Type.Literal(reason))),
    console: Type.Optional(consoleSchema),
    staleLastSuccess: Type.Optional(Type.Object({ status: Type.Literal("stale"), capturedAt: Type.Number(), ageMs: Type.Number(), console: consoleSchema }, { additionalProperties: false })),
    piLocalRefusal: Type.Optional(Type.Object({ source: Type.Literal("pi-local-exhausted-refusal"), status: Type.Literal("observed") }, { additionalProperties: false })),

    windows: Type.Array(Type.Object({
      label: Type.String(),
      group: Type.Union([Type.Literal("ChatGPT plan"), Type.Literal("ChatGPT app"), Type.Null()]),
      status: Type.Union([Type.Literal("fresh"), Type.Literal("unknown")]),
      unit: Type.Union([Type.Literal("percent"), Type.Literal("count"), Type.Null()]),
      used: nullableNumber,
      remaining: nullableNumber,
      limit: nullableNumber,
      usedPercent: nullableNumber,
      usedFraction: nullableNumber,
      windowMinutes: nullableNumber,
      resetsAt: nullableNumber,
    }, { additionalProperties: false })),
  }, { additionalProperties: false }), { maxItems: 6 }),
}, { additionalProperties: false });

export default function (pi: ExtensionAPI) {
  const caches = Object.fromEntries(PROVIDERS.map((provider) => [provider, new QuotaCache<Observation>()]));
  const webGo = goCache();
  const queries = codexbarQueries();
  const creditsCache = new QuotaCache<CreditsObservation>();
  const apiLastSuccess = new LastSuccess<NonNullable<Observation["console"]>>();
  const creditsLastSuccess = new LastSuccess<{ remainingCredits: number; balanceIsWorkspace: boolean }>();
  const notifyLogin = createLoginNotifier();
  const collectResetSignal = createResetSignals();
  pi.registerTool({
    name: "quota_status",
    label: "Subscription quota",
    description: "Fetch Anthropic subscription quota and live Anthropic Console prepaid-credit telemetry through the installed CodexBar CLI (anthropic-api source is codexbar-console-web). Console output exposes its numeric total balance, fixed-label grant rows, and This month (UTC) spend; grants are not summed into the total. A Pi-local exhausted-credit refusal, when present, is separate evidence and never a balance. Also return separate codexbarCredits from CodexBar’s selected Codex OAuth account: windows include pace estimates; resetCredits are separate from remainingCredits, which are credit counts, not USD or percentages; account agreement with Pi is unverified and this is not spending authorization. Also fetch native OpenAI ChatGPT companion (experimental telemetry only; inference remains native openai), GitHub Copilot and OpenCode Go quota. codexbarGo is a separate web fallback when native Go is unavailable. OpenCode Zen (opencode) is unsupported and is not a prepaid wallet balance (15s full-operation deadline). Optional providers selects an independent subset (any of the six providers and codexbarCredits); unselected collectors are never called and omitted from the result; omitting it returns everything. Transient CodexBar failures are retried with backoff inside the deadline and reported with distinct reasons: network-failed or rate-limited (never authentication failures, which are not retried); lost Codex OAuth credentials or Console web login are reported as auth-expired with a fixed action. After a transient failure only, staleLastSuccess carries the last good Console or credit balance as dated history (in-memory, at most 6 hours old): it is never current or spendable. Reuses successful in-memory observations for at most 60 seconds, never across a known reset; cache.hit/ageMs/ttlMs identify reuse without changing capturedAt. Failed CodexBar exits are not relaunched for 10s (the classified failure is replayed). Set refresh=true to bypass reuse and retry delays. Auth identity is rechecked; local refusal evidence is reread even on cache hits. Cached headroom is not spending authorization or evidence that a refusal cleared. usedPercent/usedFraction are consumed quota; count windows expose native counts. Count fractions require a known positive limit; fresh counts may have unknown fractions; capturedAt is Unix milliseconds, resetsAt is Unix seconds, windowMinutes is minutes. Null/unknown/unavailable never means zero use or full capacity. Quota may change after observation; no model-to-pool mapping is implied.",
    parameters: Type.Object({
      providers: Type.Optional(Type.Array(Type.Union(SELECTABLE.map((name) => Type.Literal(name))), { minItems: 1, uniqueItems: true, description: "Collect only these providers (default: all, including codexbarCredits)" })),
      refresh: Type.Optional(Type.Boolean({ description: "Bypass cached quota observations and collect fresh telemetry" })),
      compact: Type.Optional(Type.Boolean({ description: "Include a compact decision view in the structured result" })),
      resetSignals: Type.Optional(Type.Boolean({ description: "With compact=true and OpenAI selected, observe public Codex reset announcements for the equal-fit weekly pace tie-break only; never quota or spending evidence" })),
    }, { additionalProperties: false }),
    outputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async execute(_id: string, _params: { providers?: (typeof SELECTABLE)[number][]; refresh?: boolean; compact?: boolean; resetSignals?: boolean }, signal: AbortSignal | undefined, _onUpdate: Parameters<ToolDefinition["execute"]>[3], ctx: ExtensionToolContext) {
      const startedAt = Date.now();
      const signals = [signal, ctx.signal].filter((value): value is AbortSignal => value !== undefined);
      const cancellation = signals.length ? AbortSignal.any(signals) : undefined;
      const deadline = Date.now() + 15000;
      const expired = AbortSignal.timeout(15000);
      const loadingSignal = AbortSignal.any([expired, ...signals]);
      const runner = queries(_params.refresh);
      const selected = new Set<string>(_params.providers ?? SELECTABLE);
      const reset = _params.compact === true && _params.resetSignals === true && selected.has("openai") ? collectResetSignal(loadingSignal) : undefined;
      const anthropic = selected.has("anthropic") ? observeAnthropic(ctx, cancellation, Math.max(1, deadline - Date.now()), { cache: caches.anthropic, refresh: _params.refresh }) : undefined;
      const credits = selected.has("codexbarCredits")
        ? observeCodexbarCredits(cancellation, Math.max(1, deadline - Date.now()), undefined, runner, { cache: creditsCache, refresh: _params.refresh, stale: creditsLastSuccess })
        : undefined;
      let helpers: Helpers | undefined;
      if (!cancellation?.aborted && ["openai", "github-copilot", "opencode-go"].some((provider) => selected.has(provider))) {
        try {
          helpers = await loadHelpers(loadingSignal);
        } catch {
          // Other providers remain unavailable when the optional shared helper is missing.
        }
      }
      const missingReason = cancellation?.aborted ? "cancelled" : expired.aborted ? "timeout" : "dependency-unavailable";
      const selectedProviders = PROVIDERS.filter((provider) => selected.has(provider));
      const pending = selectedProviders.map((provider) => {
        if (provider === "anthropic") return anthropic!;
        if (provider === "anthropic-api") return observeAnthropicApi(readLedger, cancellation, Math.max(1, deadline - Date.now()), undefined, runner, { cache: caches[provider], refresh: _params.refresh, stale: apiLastSuccess });
        if (provider === "opencode") return Promise.resolve(unavailable(provider, "unsupported"));
        if (!helpers) {
          caches[provider].clear();
          return Promise.resolve(unavailable(provider, missingReason));
        }
        return observe(provider, helpers, ctx, cancellation, Math.max(1, deadline - Date.now()), deadline, { cache: caches[provider], refresh: _params.refresh });
      });
      // The web Go fallback exists only to back a selected native Go observation.
      const goIndex = selectedProviders.indexOf("opencode-go");
      const fallback = goIndex < 0 ? Promise.resolve(undefined) : pending[goIndex].then(go => {
        if (go.status === "fresh" || go.reason === "identity-changed") {
          webGo.clear();
          return undefined;
        }
        return goFallback(loadingSignal, runner, webGo, _params.refresh);
      });
      const [providers, codexbarCredits, codexbarGo, resetSignal] = await Promise.all([Promise.all(pending), credits, fallback, reset]);
      const decisionSnapshotAt = Date.now();
      const snapshot = {
        ...(codexbarGo !== undefined ? { codexbarGo: codexbarGo && webGo.isValid(codexbarGo, decisionSnapshotAt) ? codexbarGo : null } : {}),
        providers: providers.map((value) => caches[value.provider].publish(value, {
          ...unavailable(value.provider, "no-quota-data"),
          source: value.source,
          ...(value.piLocalRefusal ? { piLocalRefusal: value.piLocalRefusal } : {}),
        }, decisionSnapshotAt)),
        ...(codexbarCredits ? { codexbarCredits: creditsCache.publish(codexbarCredits, {
          source: null, capturedAt: null, status: "unavailable", reason: "query-failed", remainingCredits: null, balanceIsWorkspace: null,
        }, decisionSnapshotAt) } : {}),
      };
      for (const value of snapshot.providers) if (value.provider === "anthropic-api") notifyLogin(ctx, "anthropic-api", value);
      if (snapshot.codexbarCredits) notifyLogin(ctx, "codexbarCredits", snapshot.codexbarCredits);
      const api = snapshot.providers.find((value) => value.provider === "anthropic-api" && value.status === "fresh")?.console;
      // The higher of real and Pi-local spend: Console sees every client, the ledger covers Console lag and spend before today's first reading.
      const apiTodayUsd = api ? await Promise.all([consoleSpentTodayUsd(join(getAgentDir(), "anthropic-api-day.json"), api.totalBalanceUsd, decisionSnapshotAt), readLedger()])
        .then(([spent, ledger]) => Math.max(spent, ledger.todayUsd), () => null) : null;
      let codexReset: CodexReset | undefined;
      if (resetSignal) {
        const entries = ctx.sessionManager.getEntries();
        const now = Date.now();
        const published = publishReset(
          loadingSignal.aborted || now >= deadline ? { status: "unavailable", checkedAt: now, deadlineMs: null, postId: null } : resetSignal,
          snapshot.providers.find((value) => value.provider === "openai"),
          entries,
          now,
        );
        codexReset = published.codexReset;
        pi.appendEntry(RESET_ENTRY, published.observation);
      }
      // Allowlisted timing only: never persist balances, credentials, or raw provider errors here.
      pi.appendEntry("quota-status-metrics", {
        version: 1,
        decisionSnapshotAt,
        fetchDurationMs: Math.max(0, decisionSnapshotAt - startedAt),
        refreshReason: _params.refresh ? "explicit" : "default",
        observations: [...snapshot.providers.map((value) => ({ provider: value.provider, value })), ...(snapshot.codexbarCredits ? [{ provider: "codexbarCredits", value: snapshot.codexbarCredits }] : [])].map(({ provider, value }) => ({
          provider,
          capturedAt: value.capturedAt,
          cacheHit: value.cache?.hit ?? null,
          ageMs: value.capturedAt === null ? null : Math.max(0, decisionSnapshotAt - value.capturedAt),
        })),
      });
      return compactResult(codexReset ? { ...snapshot, codexReset } : snapshot, decisionSnapshotAt, _params.compact === true, apiTodayUsd);
    },
  });
}
