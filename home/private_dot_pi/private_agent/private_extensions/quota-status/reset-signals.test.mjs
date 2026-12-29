import assert from "node:assert/strict";
import { createResetSignals } from "./reset-signals.ts";

const originalFetch = globalThis.fetch;
const originalNow = Date.now;
let now = Date.parse("2026-12-26T15:15:00Z");
Date.now = () => now;
const iso = (ms) => new Date(ms).toISOString();
const deadline = now + 30_000;
const trackerOne = ({ meta, ...overrides } = {}) => ({
  meta: meta ?? { generated_at: iso(now) },
  data: { scheduled_reset: { id: "2136595292728484104", status: "scheduled", reset_type: "regular", scheduled_for: iso(deadline), ...overrides } },
});
const trackerTwo = (overrides = {}) => ({
  updated_at: iso(now), mode: "announced",
  official_signal: { signal_type: "dated_commitment", tweet_id: "2136595292728484104", window: { end_at: iso(deadline) } },
  reset_outlook: { updated_at: iso(now), display_signal: { reset_type: "global", tweet_id: "2136595292728484104", window: { end_at: iso(deadline) } } },
  ...overrides,
});
const reply = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });
let calls = [];
let fixtures = [trackerOne(), trackerTwo()];
const fixtureFetch = async (url, options) => {
  calls.push({ url, options });
  return reply(fixtures[url.includes("codex-resets.com") ? 0 : 1]);
};

try {
  globalThis.fetch = fixtureFetch;
  const collect = createResetSignals();
  const announced = await collect(new AbortController().signal);
  assert.deepEqual(announced, { status: "announced", deadlineMs: deadline, validUntilMs: deadline, postId: "2136595292728484104", checkedAt: now });
  assert.equal(calls.length, 2, "both fixed endpoints are queried in parallel");
  assert(calls.every(({ options }) => options.method === "GET" && options.redirect === "error" && options.headers["User-Agent"]));
  await collect(new AbortController().signal);
  assert.equal(calls.length, 2, "successful result cached");
  now = deadline;
  assert.equal((await collect(new AbortController().signal)).status, "none", "cached announcement expires at its deadline");
  assert.equal(calls.length, 2, "deadline expiry is checked without another request");
  now += 60_001;
  const nextDeadline = now + 60 * 60_000;
  fixtures = [trackerOne({ id: "2136595292728484105", scheduled_for: iso(nextDeadline) }), trackerTwo({
    official_signal: { signal_type: "dated_commitment", tweet_id: "2136595292728484105", window: { end_at: iso(nextDeadline) } },
    reset_outlook: { updated_at: iso(now), display_signal: { reset_type: "global", tweet_id: "2136595292728484105", window: { end_at: iso(nextDeadline) } } },
  })];
  assert.equal((await collect(new AbortController().signal)).postId, "2136595292728484105", "new announcement is collected after old deadline");

  now = Date.parse("2026-12-26T16:00:00Z");
  fixtures = [trackerOne({ id: "2136595292728484105" }), trackerTwo()];
  calls = [];
  const mismatch = await createResetSignals()(new AbortController().signal);
  assert.equal(mismatch.status, "conflict");
  fixtures = [trackerOne({ id: "post-1", scheduled_for: iso(nextDeadline) }), trackerTwo({
    official_signal: { signal_type: "dated_commitment", tweet_id: "post-1", window: { end_at: iso(nextDeadline) } },
    reset_outlook: { updated_at: iso(now), display_signal: { reset_type: "global", tweet_id: "post-1", window: { end_at: iso(nextDeadline) } } },
  })];
  assert.equal((await createResetSignals()(new AbortController().signal)).status, "conflict", "matching nonnumeric IDs are rejected");

  now = Date.parse("2026-12-29T16:38:00Z");
  const postId = "2137714741552595054";
  const nextMidnight = Date.parse("2026-12-30T08:00:00.000Z");
  const endOfDay = nextMidnight - 1;
  const globalCommitment = (endAt) => ({
    official_signal: { signal_type: "dated_commitment", tweet_id: postId, window: { end_at: iso(endAt) } },
    reset_outlook: { updated_at: iso(now), display_signal: { reset_type: "global", tweet_id: postId, window: { end_at: iso(endAt) } } },
  });
  fixtures = [trackerOne({ id: postId, scheduled_for: iso(nextMidnight) }), trackerTwo(globalCommitment(endOfDay))];
  const dayBoundary = await createResetSignals()(new AbortController().signal);
  assert.equal(dayBoundary.status, "announced", "last millisecond and following midnight describe the same deadline");
  assert.equal(dayBoundary.deadlineMs, endOfDay, "keep the earlier bound");
  fixtures[1] = trackerTwo(globalCommitment(endOfDay - 60_000));
  assert.equal((await createResetSignals()(new AbortController().signal)).status, "conflict", "a real deadline discrepancy still fails closed");
  fixtures[1] = trackerTwo(globalCommitment(endOfDay));
  fixtures[1].reset_outlook.display_signal.window.end_at = iso(nextMidnight);
  assert.equal((await createResetSignals()(new AbortController().signal)).status, "conflict", "the forecast must still be internally consistent");

  now += 60_001;
  fixtures = [trackerOne(), trackerTwo({ reset_outlook: { updated_at: iso(now - 11 * 60_000), display_signal: { reset_type: "global", tweet_id: "post-1", window: { end_at: iso(nextDeadline) } } } })];
  calls = [];
  assert.equal((await createResetSignals()(new AbortController().signal)).status, "unavailable", "stale source fails closed");

  now += 60_001;
  calls = [];
  const noAnnouncement = createResetSignals();
  fixtures = [trackerOne({ status: "none" }), trackerTwo({ mode: "quiet" })];
  assert.equal((await noAnnouncement(new AbortController().signal)).status, "none", "fresh non-announcement is distinct from failure");
  fixtures = [trackerOne({ meta: { generated_at: "2026-02-30T15:15:00Z" } }), trackerTwo()];
  assert.equal((await createResetSignals()(new AbortController().signal)).status, "unavailable", "invalid ISO dates fail closed");

  now += 60_001;
  calls = [];
  let retryCalls = 0;
  globalThis.fetch = async (url) => {
    retryCalls++;
    return retryCalls <= 2 && url.includes("codex-resets.com")
      ? reply({}, 429, { "Retry-After": "900" })
      : reply(url.includes("codex-resets.com") ? trackerOne({ status: "none" }) : trackerTwo({ mode: "quiet" }));
  };
  const throttled = createResetSignals();
  assert.equal((await throttled(new AbortController().signal)).status, "unavailable");
  assert.equal(retryCalls, 2, "both tracker calls occurred despite one 429");
  now += 10 * 60_000 + 1;
  assert.equal((await throttled(new AbortController().signal)).status, "unavailable", "long Retry-After outlives the failure cache");
  assert.equal(retryCalls, 2, "no request before Retry-After");
  now += 5 * 60_000;
  assert.equal((await throttled(new AbortController().signal)).status, "none");
  assert.equal(retryCalls, 4, "request resumes after Retry-After");

  now += 60_001;
  const coalesced = createResetSignals();
  let fetchCount = 0;
  const releases = [];
  globalThis.fetch = async (url) => {
    fetchCount++;
    await new Promise((resolve) => releases.push(resolve));
    return reply(url.includes("codex-resets.com") ? trackerOne({ scheduled_for: iso(now + 60 * 60_000) }) : trackerTwo({
      official_signal: { signal_type: "dated_commitment", tweet_id: "2136595292728484104", window: { end_at: iso(now + 60 * 60_000) } },
      reset_outlook: { updated_at: iso(now), display_signal: { reset_type: "global", tweet_id: "2136595292728484104", window: { end_at: iso(now + 60 * 60_000) } } },
    }));
  };
  const a = coalesced(new AbortController().signal);
  const b = coalesced(new AbortController().signal);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(fetchCount, 2, "simultaneous callers share the two-request operation");
  releases.forEach((resolve) => resolve());
  assert.equal((await a).status, "announced");
  assert.equal((await b).status, "announced");

  now += 60_001;
  globalThis.fetch = fixtureFetch;
  const publicationBound = createResetSignals();
  const oldPublication = now - 9 * 60_000;
  const oldDeadline = now + 60 * 60_000;
  fixtures = [trackerOne({ id: "2136595292728484110", scheduled_for: iso(oldDeadline), meta: { generated_at: iso(oldPublication) } }), trackerTwo({
    official_signal: { signal_type: "dated_commitment", tweet_id: "2136595292728484110", window: { end_at: iso(oldDeadline) } },
    reset_outlook: { updated_at: iso(now), display_signal: { reset_type: "global", tweet_id: "2136595292728484110", window: { end_at: iso(oldDeadline) } } },
  })];
  const aging = await publicationBound(new AbortController().signal);
  assert.equal(aging.status, "announced");
  assert.equal(aging.validUntilMs, oldPublication + 10 * 60_000);
  const beforeRefresh = calls.length;
  now += 2 * 60_000;
  const refreshedDeadline = now + 60 * 60_000;
  fixtures = [trackerOne({ id: "2136595292728484111", scheduled_for: iso(refreshedDeadline) }), trackerTwo({
    official_signal: { signal_type: "dated_commitment", tweet_id: "2136595292728484111", window: { end_at: iso(refreshedDeadline) } },
    reset_outlook: { updated_at: iso(now), display_signal: { reset_type: "global", tweet_id: "2136595292728484111", window: { end_at: iso(refreshedDeadline) } } },
  })];
  assert.equal((await publicationBound(new AbortController().signal)).postId, "2136595292728484111", "eligibility cache expires at oldest publication + 10m");
  assert.equal(calls.length, beforeRefresh + 2);

  now += 60_001;
  let aborts = 0;
  globalThis.fetch = async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => { aborts++; reject(new DOMException("aborted", "AbortError")); }, { once: true });
  });
  const abortController = new AbortController();
  const aborting = createResetSignals()(abortController.signal);
  await new Promise((resolve) => setImmediate(resolve));
  abortController.abort();
  assert.equal((await aborting).status, "unavailable");
  assert.equal(aborts, 2, "abort cancels both in-flight requests");

  console.log("PASS: matching global commitment, bounded requests, cache expiry, ID/date validation, stale data, no signal, Retry-After, coalescing and abort");
} finally {
  globalThis.fetch = originalFetch;
  Date.now = originalNow;
}
