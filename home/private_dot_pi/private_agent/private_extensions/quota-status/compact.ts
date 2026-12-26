import type { Observation } from "./quota.ts";
import type { CreditsObservation } from "./credits.ts";
import type { CodexReset } from "./reset-observation.ts";
import { LOGIN_ACTION } from "./login.ts";

import type { goFallback, usageWindows } from "./telemetry.ts";

type Snapshot = {
  providers: Observation[];
  codexReset?: CodexReset;
  codexbarCredits?: CreditsObservation;
  codexbarGo?: Awaited<ReturnType<typeof goFallback>>;
};
const date = (ms: number | null) => ms === null ? "unknown" : new Date(ms).toISOString();
const number = (value: number | null) => value === null ? "unknown" : String(value);
const rounded = (value: number) => number(Math.round(value * 100) / 100);

// USD to spend this UTC day so that every dated grant is used before it expires, soonest first.
// Today's spend is added back so the budget does not shrink as it is used.
export function dailyBudgetUsd(grants: NonNullable<Observation["console"]>["grants"], todayUsd: number, now: number) {
  const today = Math.floor(now / 86400000);
  let total = todayUsd;
  let budget = 0;
  for (const grant of grants.filter((value) => value.expiresAt !== null && value.remainingUsd > 0).sort((a, b) => Date.parse(a.expiresAt!) - Date.parse(b.expiresAt!))) {
    const days = Date.parse(grant.expiresAt!) / 86400000 - today;
    if (days < 0) continue;
    total += grant.remainingUsd;
    budget = Math.max(budget, total / Math.max(1, days));
  }
  return budget;
}

export function compactResult(snapshot: Snapshot, now: number, compact: boolean, apiTodayUsd: number | null = null) {
  const lines = [`Quota snapshot ${date(now)} (UTC); billing org/account agreement unverified; not spending authorization.`];
  const provenance = (value: { status: string; reason: string; capturedAt: number | null; source: string | null; cache?: { hit: boolean; ageMs: number; ttlMs: number } }) =>
    `${value.status}/${value.reason}; source ${value.source ?? "unknown"}; captured ${date(value.capturedAt)}; ${value.cache ? `${value.cache.hit ? "cached" : "fresh fetch"} age ${value.cache.ageMs}ms / TTL ${value.cache.ttlMs}ms${value.cache.hit && value.status !== "fresh" ? " (stale/invalidated)" : ""}` : `cache unknown; age ${value.capturedAt === null ? "unknown" : `${Math.max(0, now - value.capturedAt)}ms`}`}`;
  const credits = snapshot.codexbarCredits;
  const stale = "STALE last success (dated history; not current, not spendable)";
  const creditsExtras = (value: CreditsObservation) => [
    ...(value.staleLastSuccess ? [`  ${stale}: captured ${date(value.staleLastSuccess.capturedAt)}, age ${value.staleLastSuccess.ageMs}ms; ${number(value.staleLastSuccess.remainingCredits)} credits; workspace ${value.staleLastSuccess.balanceIsWorkspace}`] : []),
    ...(value.reason === "auth-expired" ? [`  Action: ${LOGIN_ACTION.codexbarCredits}`] : []),
  ];
  const attributed = snapshot.providers.some((provider) => provider.provider === "openai");
  for (const provider of snapshot.providers) {
    lines.push(`${provider.provider}: ${provenance(provider)}`);
    for (const window of provider.windows) {
      const usage = window.unit === "count"
        ? `used ${number(window.used)}, remaining ${number(window.remaining)}, limit ${number(window.limit)}${window.usedPercent === null ? "" : ` (${number(window.usedPercent)}% used)`}`
        : `used ${number(window.usedPercent)}${window.usedPercent === null ? "" : "%"}`;
      let pace = "";
      if (provider.status === "fresh" && window.status === "fresh" && provider.capturedAt !== null && window.resetsAt !== null && window.resetsAt * 1000 > now && window.windowMinutes !== null && window.windowMinutes > 0) {
        const elapsed = (provider.capturedAt - (window.resetsAt * 1000 - window.windowMinutes * 60000)) / (window.windowMinutes * 60000);
        if (elapsed >= 0 && elapsed <= 1) {
          const gap = window.usedPercent === null ? null : Math.round((window.usedPercent - elapsed * 100) * 100) / 100;
          pace = `; elapsed ${rounded(elapsed * 100)}%${gap === null ? "" : `; usage vs linear pace ${gap >= 0 ? "+" : ""}${number(gap)} pp`}`;
        }
      }
      lines.push(`  ${window.group && window.group !== window.label ? `${window.group} / ` : ""}${window.label}: ${window.status}; ${usage}; duration ${number(window.windowMinutes)} min; reset ${date(window.resetsAt === null ? null : window.resetsAt * 1000)}${window.resetsAt !== null && window.resetsAt * 1000 <= now ? " (reset passed)" : ""}${pace}`);
    }
    if (provider.console) {
      lines.push(`  Console balance USD ${number(provider.console.totalBalanceUsd)}; this month UTC spend USD ${number(provider.console.monthSpendUsd)}`);
      for (const grant of provider.console.grants) lines.push(`  ${grant.label}: USD ${number(grant.grantUsd)}, remaining USD ${number(grant.remainingUsd)}, expires ${grant.expiresAt ?? "unknown"}`);
      // $20 reserve: coordinator-routing.md, "Anthropic prepaid credit priority".
      const budget = apiTodayUsd === null ? null : dailyBudgetUsd(provider.console.grants, apiTodayUsd, now);
      const open = provider.status === "fresh" && !provider.piLocalRefusal && provider.console.totalBalanceUsd > 20 && budget !== null && apiTodayUsd! < budget;
      lines.push(`  ROUTE Claude workers: ${open ? "anthropic-api/ first" : "subscription"}; API today (UTC) USD ${apiTodayUsd === null ? "unknown" : rounded(apiTodayUsd)} of ${budget === null ? "unknown" : rounded(budget)} daily budget`);
    }
    if (provider.staleLastSuccess) {
      const last = provider.staleLastSuccess;
      lines.push(`  ${stale}: captured ${date(last.capturedAt)}, age ${last.ageMs}ms; Console balance USD ${number(last.console.totalBalanceUsd)}; this month UTC spend USD ${number(last.console.monthSpendUsd)}`);
      for (const grant of last.console.grants) lines.push(`  ${grant.label} (stale): USD ${number(grant.grantUsd)}, remaining USD ${number(grant.remainingUsd)}, expires ${grant.expiresAt ?? "unknown"}`);
    }
    if (provider.provider === "anthropic-api" && provider.reason === "auth-expired") lines.push(`  Action: ${LOGIN_ACTION["anthropic-api"]}`);
    if (provider.piLocalRefusal) lines.push("  Pi-local exhausted-credit refusal observed (separate evidence, not a balance)");
    if (provider.provider === "openai" && credits) lines.push(`  Credits (CodexBar OAuth, codex): ${credits.status === "fresh" ? "" : `${credits.status}/${credits.reason}; `}${number(credits.remainingCredits)} remaining; workspace ${credits.balanceIsWorkspace === null ? "unknown" : credits.balanceIsWorkspace}`, ...creditsExtras(credits));
  }
  if (!attributed && credits) lines.push(`CodexBar credits: ${provenance(credits)}; remaining ${number(credits.remainingCredits)} credits; workspace ${credits.balanceIsWorkspace === null ? "unknown" : credits.balanceIsWorkspace}`, ...creditsExtras(credits));
  const addWindows = (windows: ReturnType<typeof usageWindows>) => {
    for (const w of windows) {
      const reset = w.resetsAt === null ? null : w.resetsAt * 1000;
      const pace = w.expectedUsedPercent === null ? "" : `; expected ${rounded(w.expectedUsedPercent)}%`;
      const eta = w.etaSeconds === null ? "" : `; estimated exhaustion in ${rounded(w.etaSeconds / 3600)}h at observation`;
      lines.push(`  ${w.windowMinutes} min: ${rounded(w.usedPercent)}% used; reset ${date(reset)}${reset !== null && reset <= now ? " (reset passed)" : pace + eta}`);
    }
  };
  if (credits?.status === "fresh" && credits.windows) {
    lines.push(`CodexBar Codex OAuth: ${date(credits.updatedAt ?? null)}; confidence ${credits.exact ? "exact" : "unknown"}; incident ${credits.service ?? "unknown"}`);
    addWindows(credits.windows);
    lines.push(`  Reset credits: ${number(credits.resetCredits ?? null)}; next expiry ${date(credits.nextExpiresAt ?? null)}`);
  }
  if (snapshot.codexbarGo !== undefined) {
    lines.push(`CodexBar Go web fallback: ${snapshot.codexbarGo ? date(snapshot.codexbarGo.updatedAt) : "unavailable"}`);
    if (snapshot.codexbarGo) addWindows(snapshot.codexbarGo.windows);
  }
  if (snapshot.codexReset) {
    const { status, deadlineMs, checkedAt, eligible } = snapshot.codexReset;
    lines.push(`Codex reset: ${status}; UTC deadline ${date(deadlineMs)}; checked ${date(checkedAt)}${snapshot.codexReset.validUntilMs === undefined ? "" : `; valid until ${date(snapshot.codexReset.validUntilMs)}`}; pace tie-break: ${eligible ? "eligible" : "off"}; public sources: https://codex-resets.com/ and https://codex-reset.com/ (not account-level evidence)`);
  }
  const text = lines.join("\n");
  const result = compact ? { ...snapshot, compact: text } : snapshot;
  return { content: [{ type: "text" as const, text: compact ? text : JSON.stringify(snapshot) }], details: snapshot, structuredContent: result };
}
