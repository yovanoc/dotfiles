import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { QuotaCache } from "./cache.ts";
import { classifyExecError, CodexbarFailure, type CodexbarRunner, type FailureKind } from "./codexbar.ts";

const exec = promisify(execFile);
const run: CodexbarRunner = (file, args, options) => exec(file, args, options);

// Back off only failed CLI exits, never local cancellation, missing binaries or successful observations.
// The cooldown replays the classified failure (auth stays auth, network stays network) without relaunching the CLI;
// backoff retries inside one observation (attempt > 1) are part of that query, not new ones.
export function codexbarQueries(runner = run, clock = Date.now) {
  const cooling = new Map<string, { until: number; kind: FailureKind }>();
  return (refresh = false): CodexbarRunner => async (file, args, options) => {
    const key = args.join(" ");
    const hold = cooling.get(key);
    if (!refresh && (options.attempt ?? 1) === 1 && hold && hold.until > clock()) throw new CodexbarFailure(hold.kind, true);
    cooling.delete(key);
    try {
      return await runner(file, args, options);
    } catch (error) {
      if (!options.signal.aborted && typeof record(error)?.code === "number") {
        cooling.set(key, { until: clock() + 10000, kind: classifyExecError(error, args[args.indexOf("--provider") + 1]).kind });
      }
      throw error;
    }
  };
}

const record = (v: unknown) => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : undefined;
const amount = (v: unknown) => typeof v === "number" && v >= 0 && v <= Number.MAX_SAFE_INTEGER ? v : null;
const count = (v: unknown) => Number.isSafeInteger(v) ? amount(v) : null;
function timestamp(v: unknown) {
  const ms = typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? Date.parse(v) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

export function usageWindows(row: Record<string, unknown>) {
  const usage = record(row.usage);
  return ["primary", "secondary", "tertiary"].flatMap(key => {
    const window = record(usage?.[key]);
    const usedPercent = amount(window?.usedPercent);
    const windowMinutes = count(window?.windowMinutes);
    if (usedPercent === null || usedPercent > 100 || !windowMinutes) return [];
    const reset = timestamp(window?.resetsAt);
    const pace = record(record(row.pace)?.[key]);
    const expected = amount(pace?.expectedUsedPercent);
    return [{
      usedPercent, windowMinutes, resetsAt: reset === null ? null : Math.floor(reset / 1000),
      expectedUsedPercent: expected !== null && expected <= 100 ? expected : null,
      etaSeconds: amount(pace?.etaSeconds),
      willLastToReset: typeof pace?.willLastToReset === "boolean" ? pace.willLastToReset : null,
    }];
  });
}

export function codexExtras(row: Record<string, unknown>) {
  const usage = record(row.usage);
  const resets = record(row.resetCredits);
  const indicator = record(row.status)?.indicator;
  return {
    updatedAt: timestamp(usage?.updatedAt),
    exact: usage?.dataConfidence === "exact" ? true : null,
    service: typeof indicator === "string" && ["none", "minor", "major", "critical", "maintenance"].includes(indicator) ? indicator : null,
    resetCredits: count(resets?.available),
    nextExpiresAt: timestamp(resets?.nextExpiresAt),
    windows: usageWindows(row),
  };
}

type GoSnapshot = { status: "fresh"; capturedAt: number; updatedAt: number; windows: ReturnType<typeof usageWindows> };
export function goCache() { return new QuotaCache<GoSnapshot>(); }

export async function goFallback(signal: AbortSignal, runner: CodexbarRunner = run, cache = goCache(), refresh = false) {
  if (signal.aborted) return null;
  const cached = cache.read("go-web", refresh);
  if (cached) return cached;
  let row;
  try {
    const args = ["usage", "--provider", "opencodego", "--source", "web", "--json"];
    const { stdout } = await runner("codexbar", args, { encoding: "utf8", maxBuffer: 64 * 1024, signal });
    signal.throwIfAborted();
    const rows: unknown = JSON.parse(stdout.toString());
    row = Array.isArray(rows) && rows.length === 1 ? record(rows[0]) : undefined;
  } catch {
    return null;
  }
  if (!row || row.error || row.provider !== "opencodego" || row.source !== "web") return null;
  const windows = usageWindows(row);
  const updatedAt = timestamp(record(row.usage)?.updatedAt);
  return windows.length && updatedAt ? cache.write("go-web", { status: "fresh", capturedAt: Date.now(), updatedAt, windows }) : null;
}
