export type ResetSignal = {
  status: "announced" | "none" | "unavailable" | "conflict";
  deadlineMs: number | null;
  postId: string | null;
  checkedAt: number;
  validUntilMs?: number;
};

type TrackerOne = {
  meta?: { generated_at?: unknown };
  data?: { scheduled_reset?: { id?: unknown; status?: unknown; reset_type?: unknown; scheduled_for?: unknown } };
};
type TrackerTwo = {
  updated_at?: unknown;
  mode?: unknown;
  official_signal?: { signal_type?: unknown; tweet_id?: unknown; window?: { end_at?: unknown } };
  reset_outlook?: {
    updated_at?: unknown;
    display_signal?: { reset_type?: unknown; tweet_id?: unknown; window?: { end_at?: unknown } };
  };
};

const URLS = ["https://codex-resets.com/api/v1/status", "https://codex-reset.com/api/forecast"] as const;
const UA = "pi-codex-reset-signals/1.0 (https://github.com/yovanoc/dotfiles)";
const MAX_AGE_MS = 10 * 60_000;
const MIN_INTERVAL_MS = 60_000;
const MAX_BODY_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 2_000;

function timestamp(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || Number(match[4]) > 23 || Number(match[5]) > 59 || Number(match[6]) > 59) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function fresh(value: unknown, now: number): boolean {
  const parsed = timestamp(value);
  return parsed !== undefined && parsed <= now + 30_000 && now - parsed <= MAX_AGE_MS;
}

class RetryAfterError extends Error {
  readonly retryAt: number;
  constructor(retryAt: number) { super("tracker asked us to retry later"); this.retryAt = retryAt; }
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json", "User-Agent": UA },
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    if (response.status === 429) {
      const retryAfter = response.headers.get("retry-after");
      const seconds = retryAfter === null ? NaN : Number(retryAfter);
      const date = retryAfter === null ? NaN : Date.parse(retryAfter);
      throw new RetryAfterError(Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Number.isFinite(date) ? date : Date.now() + MIN_INTERVAL_MS);
    }
    throw new Error("tracker request failed");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("missing tracker response body");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new Error("tracker response too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function waitFor(signal: AbortSignal, promise: Promise<ResetSignal>): Promise<ResetSignal> {
  return new Promise((resolve) => {
    const aborted = () => resolve({ status: "unavailable", deadlineMs: null, postId: null, checkedAt: Date.now() });
    if (signal.aborted) return aborted();
    signal.addEventListener("abort", aborted, { once: true });
    promise.then((value) => { signal.removeEventListener("abort", aborted); resolve(value); });
  });
}

function publicationExpiry(one: unknown, two: unknown): number {
  // SAFETY: evaluate validates these JSON objects and timestamps before publicationExpiry is used.
  const a = one as TrackerOne;
  // SAFETY: evaluate validates these JSON objects and timestamps before publicationExpiry is used.
  const b = two as TrackerTwo;
  return Math.min(timestamp(a.meta?.generated_at)!, timestamp(b.updated_at)!, timestamp(b.reset_outlook?.updated_at)!) + MAX_AGE_MS;
}

function evaluate(one: unknown, two: unknown, now: number): ResetSignal {
  const unavailable = (): ResetSignal => ({ status: "unavailable", deadlineMs: null, postId: null, checkedAt: now });
  if (!one || typeof one !== "object" || !two || typeof two !== "object") return unavailable();
  // SAFETY: evaluate receives only the two JSON objects returned by getJson; their fields are checked before use.
  const a = one as TrackerOne;
  // SAFETY: evaluate receives only the two JSON objects returned by getJson; their fields are checked before use.
  const b = two as TrackerTwo;
  if (!fresh(a.meta?.generated_at, now) || !fresh(b.updated_at, now) || !fresh(b.reset_outlook?.updated_at, now)) return unavailable();

  const first = a.data?.scheduled_reset;
  const official = b.official_signal;
  const display = b.reset_outlook?.display_signal;
  const hasFirst = first?.status === "scheduled" && first.reset_type === "regular";
  const hasSecond = b.mode === "announced" && official?.signal_type === "dated_commitment" && display?.reset_type === "global";
  if (hasFirst !== hasSecond) return { status: "conflict", deadlineMs: null, postId: null, checkedAt: now };
  if (hasFirst && hasSecond) {
    const firstDeadline = timestamp(first?.scheduled_for);
    const secondDeadline = timestamp(official?.window?.end_at);
    const displayDeadline = timestamp(display?.window?.end_at);
    // A tracker can encode end of day as the last millisecond instead of next midnight.
    const sameBoundary = firstDeadline !== undefined && firstDeadline % 60_000 === 0 && secondDeadline === firstDeadline - 1;
    if (typeof first?.id !== "string" || !/^\d{1,24}$/.test(first.id) || official?.tweet_id !== first.id || display?.tweet_id !== first.id ||
        secondDeadline === undefined || secondDeadline !== displayDeadline || (firstDeadline !== secondDeadline && !sameBoundary)) {
      return { status: "conflict", deadlineMs: null, postId: null, checkedAt: now };
    }
    if (secondDeadline > now) return { status: "announced", deadlineMs: secondDeadline, postId: first.id, checkedAt: now };
  }
  return { status: "none", deadlineMs: null, postId: null, checkedAt: now };
}

export function createResetSignals(): (signal: AbortSignal) => Promise<ResetSignal> {
  let cached: { value: ResetSignal; expiresAt: number } | undefined;
  let inFlight: Promise<ResetSignal> | undefined;
  let lastStartedAt = -Infinity;
  let retryAfterAt = 0;
  return async (signal) => {
    const now = Date.now();
    if (signal.aborted) return { status: "unavailable", deadlineMs: null, postId: null, checkedAt: now };
    const expiredAnnouncement = cached?.value.status === "announced" && cached.value.deadlineMs !== null && cached.value.deadlineMs <= now;
    if (expiredAnnouncement) cached = undefined;
    if (cached && now < cached.expiresAt) return cached.value;
    if (inFlight) return waitFor(signal, inFlight);
    if (now < retryAfterAt || now - lastStartedAt < MIN_INTERVAL_MS) {
      return { status: expiredAnnouncement ? "none" : "unavailable", deadlineMs: null, postId: null, checkedAt: now };
    }

    lastStartedAt = now;
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    inFlight = (async () => {
      let value: ResetSignal;
      let publishedUntil = 0;
      try {
        const [one, two] = await Promise.all(URLS.map((url) => getJson(url, controller.signal)));
        value = evaluate(one, two, Date.now());
        if (value.status !== "unavailable") publishedUntil = publicationExpiry(one, two);
      } catch (error) {
        controller.abort();
        if (error instanceof RetryAfterError) retryAfterAt = Math.max(retryAfterAt, error.retryAt);
        value = { status: "unavailable", deadlineMs: null, postId: null, checkedAt: Date.now() };
      } finally {
        clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
      }
      if (value.status === "unavailable") {
        cached = { value, expiresAt: Math.max(Date.now() + MAX_AGE_MS, retryAfterAt) };
      } else {
        const expiresAt = Math.min(value.checkedAt + MAX_AGE_MS, publishedUntil, value.deadlineMs ?? Infinity);
        if (value.status === "announced") value.validUntilMs = expiresAt;
        cached = { value, expiresAt };
      }
      return value;
    })();
    try { return await inFlight; }
    finally { inFlight = undefined; }
  };
}
