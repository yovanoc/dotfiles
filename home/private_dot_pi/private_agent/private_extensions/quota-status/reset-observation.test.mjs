import assert from "node:assert/strict";
import { publishReset, RESET_ENTRY } from "./reset-observation.ts";

const now = Date.parse("2026-12-26T15:15:00Z");
const hour = 3_600_000;
const postId = "1234567890123456789";
const announcement = { status: "announced", checkedAt: now, deadlineMs: now + hour, postId };
const reset = { ...announcement, validUntilMs: now + 60_000 };
const weeklyResetAtMs = now + 5 * 24 * hour;
const weekly = { group: "ChatGPT plan", status: "fresh", usedPercent: 79, windowMinutes: 10080, resetsAt: weeklyResetAtMs / 1000 };
const short = { ...weekly, usedPercent: 69, windowMinutes: 300, resetsAt: (now + hour) / 1000 };
const plan = { provider: "openai", source: "openai-chatgpt-companion-experimental", status: "fresh", capturedAt: now, cache: { ttlMs: 60_000 }, windows: [weekly, short] };
const evaluate = (options = {}) => publishReset(options.signal ?? reset, options.plan ?? plan, options.entries ?? [], options.now ?? now);
const off = (message, options) => assert.equal(evaluate(options).codexReset.eligible, false, message);
assert.deepEqual(evaluate(), { codexReset: { ...reset, eligible: true }, observation: { ...announcement, weeklyResetAtMs } });
off("missing tracker validity", { signal: announcement });
off("tracker aged out during quota collection", { signal: { ...reset, validUntilMs: now + 1_000 }, now: now + 1_000 });
assert.equal(evaluate({ signal: { ...reset, deadlineMs: now + 24 * hour } }).codexReset.eligible, true, "includes the 24h boundary");
for (const [message, deadlineMs] of [["deadline passed during aggregation", now], ["more than 24h away", now + 24 * hour + 1]]) {
  off(message, { signal: { ...reset, deadlineMs } });
}
const withWindows = (...windows) => ({ ...plan, windows });
off("not earlier than the natural reset", { plan: withWindows({ ...weekly, resetsAt: reset.deadlineMs / 1000 }) });
off("app weekly is not a plan window", { plan: withWindows({ ...weekly, group: "ChatGPT app" }, short) });
off("unknown weekly reset time", { plan: withWindows({ ...weekly, resetsAt: null }, short) });
off("unknown weekly usage", { plan: withWindows({ ...weekly, status: "unknown", usedPercent: null }, short) });
off("no ambiguous plan weekly", { plan: withWindows(weekly, weekly, short) });
off("no future or impossible weekly window", { plan: withWindows({ ...weekly, resetsAt: (now + 8 * 24 * hour) / 1000 }, short) });
off("stale native quota", { plan: { ...plan, capturedAt: now - 60_000 } });
off("auth-only is not quota", { plan: { ...plan, source: "openai-chatgpt-auth" } });
off("at 80% weekly Conserve", { plan: withWindows({ ...weekly, usedPercent: 80 }, short) });
off("app short-window guard at 70% when weekly pace is ahead", { plan: withWindows(weekly, { ...short, usedPercent: 70, group: "ChatGPT app" }) });
assert.equal(evaluate({ plan: withWindows({ ...weekly, usedPercent: 5 }, { ...short, usedPercent: 79 }) }).codexReset.eligible, true, "Normal when below weekly pace and short window below 80%");
for (const status of ["none", "unavailable", "conflict"]) off(status, { signal: { ...reset, status, postId: null, deadlineMs: null } });

const history = (data) => ({ type: "custom", customType: RESET_ENTRY, data });
const beforeReset = history({ ...reset, weeklyResetAtMs: weeklyResetAtMs + hour });
const latest = history(evaluate().observation);
off("same post does not become eligible after an observed weekly window change, even after re-observing the new window", { entries: [beforeReset, latest] });
assert.equal(evaluate({ entries: [latest] }).codexReset.eligible, true, "same window stays eligible");
assert.equal(evaluate({ entries: [beforeReset], signal: { ...reset, postId: "1234567890123456790" } }).codexReset.eligible, true, "different post is independent");
console.log("PASS: Codex reset publication deadlines, native plan headroom, guard thresholds, and same-post history");
