import type { CacheOptions, CacheProvenance } from "./cache.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { failureReason, recallStale, runCodexbar, type CodexbarRunner, type CollectorExtras, type FailureReason } from "./codexbar.ts";

import { codexExtras } from "./telemetry.ts";

const exec = promisify(execFile);
const run: CodexbarRunner = async (file, args, options) => exec(file, args, options);
type Balance = { remainingCredits: number; balanceIsWorkspace: boolean };
export type CreditsOptions = CacheOptions<CreditsObservation> & CollectorExtras<Balance>;
export type CreditsObservation = Partial<ReturnType<typeof codexExtras>> & {
  source: "codexbar-codex-oauth" | null;
  cache?: CacheProvenance;
  capturedAt: number | null;
  status: "fresh" | "unavailable";
  reason: "ok" | FailureReason;
  remainingCredits: number | null;
  balanceIsWorkspace: boolean | null;
  // Last good balance after a transient (network/rate-limit/timeout) CodexBar failure: dated history, never current or spendable.
  staleLastSuccess?: { status: "stale"; capturedAt: number; ageMs: number } & Balance;
};
const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const unavailable = (reason: FailureReason): CreditsObservation => ({
  source: null, capturedAt: null, status: "unavailable", reason, remainingCredits: null, balanceIsWorkspace: null,
});

export function parseCodexbarCredits(json: string, capturedAt: number): CreditsObservation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Invalid credits response");
  }
  if (!Array.isArray(parsed)) throw new Error("Invalid credits response");
  const matching = parsed.filter((item) => record(item)?.provider === "codex");
  if (matching.length !== 1) throw new Error("Missing or duplicate provider");
  const provider = record(matching[0]);
  const credits = record(provider?.credits);
  if (provider?.source !== "oauth" || !credits || credits.balanceReadSucceeded !== true || typeof credits.balanceIsWorkspace !== "boolean"
    || typeof credits.remaining !== "number" || !Number.isFinite(credits.remaining) || credits.remaining < 0
    || credits.remaining > Number.MAX_SAFE_INTEGER || !Number.isFinite(capturedAt) || capturedAt < 0
    || !Number.isFinite(new Date(capturedAt).getTime())) throw new Error("Invalid credits balance");
  return {
    source: "codexbar-codex-oauth", capturedAt, status: "fresh", reason: "ok",
    ...codexExtras(provider),
    remainingCredits: credits.remaining, balanceIsWorkspace: credits.balanceIsWorkspace,
  };
}

export async function observeCodexbarCredits(
  signal?: AbortSignal,
  timeoutMs = 15000,
  clock: () => number = Date.now,
  runner: CodexbarRunner = run,
  options?: CreditsOptions,
): Promise<CreditsObservation> {
  const deadlineAt = Date.now() + Math.max(1, timeoutMs);
  const timeout = AbortSignal.timeout(Math.max(1, timeoutMs));
  const active = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let rejectAbort!: () => void;
  const interrupted = new Promise<never>((_resolve, reject) => {
    rejectAbort = () => reject(new Error("Observation interrupted"));
    if (active.aborted) rejectAbort();
    else active.addEventListener("abort", rejectAbort, { once: true });
  });
  try {
    const work = async () => {
      active.throwIfAborted();
      const cached = options?.cache.read("codexbar-oauth", options.refresh);
      if (cached) return cached;
      // Explicit OAuth source avoids CodexBar's automatic CLI/inference-agent fallback and any web session.
      const output = await runCodexbar(runner, ["usage", "--provider", "codex", "--source", "oauth", "--status", "--json"], "codex", active, deadlineAt, options?.retry);
      const observation = parseCodexbarCredits(output, clock());
      if (observation.remainingCredits !== null && observation.balanceIsWorkspace !== null && observation.capturedAt !== null) {
        options?.stale?.remember(observation.capturedAt, { remainingCredits: observation.remainingCredits, balanceIsWorkspace: observation.balanceIsWorkspace });
      }
      return options ? options.cache.write("codexbar-oauth", observation) : observation;
    };
    return await Promise.race([work(), interrupted]);
  } catch (error) {
    options?.cache.read("", true);
    const reason = failureReason(error, signal?.aborted === true, timeout.aborted);
    const last = recallStale(options?.stale, reason, clock());
    return last ? { ...unavailable(reason), staleLastSuccess: { status: "stale", capturedAt: last.capturedAt, ageMs: last.ageMs, ...last.payload } } : unavailable(reason);
  } finally {
    active.removeEventListener("abort", rejectAbort);
  }
}
