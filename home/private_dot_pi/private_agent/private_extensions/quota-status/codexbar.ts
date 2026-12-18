import { setTimeout as sleepFor } from "node:timers/promises";

export const MAX_OUTPUT_BYTES = 64 * 1024;
// attempt > 1 marks a backoff retry inside one observation (see codexbarQueries).
export type RunnerOptions = { encoding: "utf8"; maxBuffer: number; signal: AbortSignal; attempt?: number };
export type CodexbarRunner = (file: string, args: string[], options: RunnerOptions) => Promise<{ stdout: string | Buffer }>;

// auth: lost login/OAuth credentials (never retried); network and rate-limit: transient (retried, distinct reasons); missing: no executable.
export type FailureKind = "auth" | "network" | "rate-limit" | "missing" | "other";
export class CodexbarFailure extends Error {
  readonly kind: FailureKind;
  /** Replayed from a cooldown: do not retry inside this observation. */
  readonly final: boolean;
  constructor(kind: FailureKind, final = false) {
    super(`CodexBar ${kind} failure`); // fixed text: raw CLI output never reaches callers
    this.kind = kind;
    this.final = final;
  }
}
const transient = (kind: FailureKind | undefined) => kind === "network" || kind === "rate-limit";

const REASONS = { missing: "dependency-unavailable", auth: "auth-expired", network: "network-failed", "rate-limit": "rate-limited", other: "query-failed" } as const;
export type FailureReason = "cancelled" | "timeout" | (typeof REASONS)[FailureKind];
/** Safe, distinct reason for a collector failure: cancellation and deadline win over the CLI classification. */
export function failureReason(error: unknown, cancelled: boolean, timedOut: boolean): FailureReason {
  return cancelled ? "cancelled" : timedOut ? "timeout" : REASONS[error instanceof CodexbarFailure ? error.kind : "other"];
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const text = (value: unknown): string => typeof value === "string" ? value : Buffer.isBuffer(value) ? value.toString("utf8") : "";

// Exact messages CodexBar is known to emit for a lost web session, plus generic login and Codex OAuth indicators.
const AUTH_MESSAGES = new Set(["openai web access requires login."]);
const AUTH_INDICATORS = /\b(?:requires? (?:a )?log ?in|log ?in (?:is )?required|not (?:logged|signed) in|sign ?in (?:is )?required|session (?:has )?expired|cookies? (?:are |is )?(?:missing|expired|not found)|no (?:browser |session )?cookies?|unauthori[sz]ed|invalid (?:session|credentials|token)|token (?:expired|invalid)|expired or invalid|auth\.json (?:not found|exists but contains no tokens|needs refresh|could not be read)|codex login|re-?authenticate|HTTP (?:status )?40[13])\b/iu;
// Rate limits are checked first: CodexBar's Claude rate-limit message also suggests a re-login.
const RATE_LIMIT_INDICATORS = /\b(?:rate.?limit(?:ed)?|too many requests|HTTP (?:status )?429)\b/iu;
const NETWORK_INDICATORS = /\b(?:timed? ?out|timeout|temporar(?:y|ily)|try again|service unavailable|bad gateway|gateway time-?out|network|unreachable|connection (?:reset|refused|lost|closed)|offline|HTTP (?:status )?50[234])\b/iu;
const TRANSIENT_CODES = new Set(["ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "ECONNABORTED", "EAI_AGAIN", "ENOTFOUND", "ENETDOWN", "ENETUNREACH", "EHOSTUNREACH", "EPIPE"]);

function classifyMessage(message: string): FailureKind {
  const trimmed = message.trim();
  if (RATE_LIMIT_INDICATORS.test(trimmed)) return "rate-limit";
  if (AUTH_MESSAGES.has(trimmed.toLowerCase()) || AUTH_INDICATORS.test(trimmed)) return "auth";
  return NETWORK_INDICATORS.test(trimmed) ? "network" : "other";
}

// CodexBar reports per-provider failures as [{provider, error:{message,kind,code}}], even with a nonzero exit.
function providerError(stdout: string, provider: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (!Array.isArray(parsed)) return undefined;
    const entry = parsed.map(record).find((item) => item?.provider === provider && record(item.error));
    if (!entry) return undefined;
    const message = record(entry.error)?.message;
    return typeof message === "string" ? message : "";
  } catch {
    return undefined;
  }
}

export function classifyExecError(error: unknown, provider: string): CodexbarFailure {
  const details = record(error);
  if (details?.code === "ENOENT") return new CodexbarFailure("missing");
  const message = providerError(text(details?.stdout), provider) ?? text(details?.stderr);
  const kind = classifyMessage(message);
  return new CodexbarFailure(kind === "other" && typeof details?.code === "string" && TRANSIENT_CODES.has(details.code) ? "network" : kind);
}

export type RetryOptions = {
  attempts?: number;
  baseDelayMs?: number;
  /** Do not start another attempt unless this much of the deadline remains after the backoff. */
  minAttemptMs?: number;
  random?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
};

/** Run CodexBar once per attempt; retry only transient failures with jittered exponential backoff inside the deadline. */
export async function runCodexbar(
  runner: CodexbarRunner,
  args: readonly string[],
  provider: string,
  signal: AbortSignal,
  deadlineAt: number,
  { attempts = 3, baseDelayMs = 500, minAttemptMs = 2000, random = Math.random, sleep = (ms, abort) => sleepFor(ms, undefined, { signal: abort }) }: RetryOptions = {},
): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    signal.throwIfAborted();
    let failure: CodexbarFailure;
    try {
      const result = await runner("codexbar", [...args], { encoding: "utf8", maxBuffer: MAX_OUTPUT_BYTES, signal, attempt });
      signal.throwIfAborted();
      const output = text(result.stdout);
      if (Buffer.byteLength(output, "utf8") > MAX_OUTPUT_BYTES) throw new CodexbarFailure("other");
      const message = providerError(output, provider);
      if (message === undefined) return output;
      failure = new CodexbarFailure(classifyMessage(message));
    } catch (error) {
      failure = error instanceof CodexbarFailure ? error : classifyExecError(error, provider);
    }
    const delay = baseDelayMs * 2 ** (attempt - 1) * (0.75 + random() * 0.5);
    if (!transient(failure.kind) || failure.final || attempt >= attempts || deadlineAt - Date.now() - delay < minAttemptMs) throw failure;
    await sleep(delay, signal);
  }
}

// One bounded in-memory entry per web balance; sanitized payload only, never persisted.
export class LastSuccess<P> {
  static readonly maxAgeMs = 6 * 60 * 60 * 1000;
  private entry?: { capturedAt: number; payload: P };
  remember(capturedAt: number, payload: P): void { this.entry = { capturedAt, payload: structuredClone(payload) }; }
  clear(): void { this.entry = undefined; }
  recall(now: number): { capturedAt: number; ageMs: number; payload: P } | undefined {
    const entry = this.entry;
    if (!entry) return undefined;
    const ageMs = now - entry.capturedAt;
    if (!(ageMs >= 0 && ageMs <= LastSuccess.maxAgeMs)) {
      this.entry = undefined;
      return undefined;
    }
    return { capturedAt: entry.capturedAt, ageMs, payload: structuredClone(entry.payload) };
  }
}

export type CollectorExtras<P> = { stale?: LastSuccess<P>; retry?: RetryOptions };

/** Settle the stale store for a failure: only transient failures and timeouts may surface it; cancellation leaves it untouched. */
export function recallStale<P>(store: LastSuccess<P> | undefined, reason: FailureReason, now: number) {
  const recoverable = reason === "timeout" || reason === "network-failed" || reason === "rate-limited";
  if (!recoverable && reason !== "cancelled") store?.clear();
  return recoverable ? store?.recall(now) : undefined;
}
