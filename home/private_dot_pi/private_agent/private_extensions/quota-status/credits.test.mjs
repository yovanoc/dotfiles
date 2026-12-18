import assert from "node:assert/strict";
import { observeCodexbarCredits, parseCodexbarCredits } from "./credits.ts";
import { QuotaCache } from "./cache.ts";
import { LastSuccess } from "./codexbar.ts";

import { goFallback, goCache, codexbarQueries } from "./telemetry.ts";
import { compactResult } from "./compact.ts";

const secret = "private-account-token-cookie-error";
const now = 1800000000000;
const fixture = {
  provider: "codex", source: "oauth", accountEmail: secret,
  credits: { remaining: 1234.567891, balanceReadSucceeded: true, balanceIsWorkspace: false, events: [secret] },
  openaiDashboard: { accountID: secret, creditsRemaining: 999 },
  usage: { providerCost: { balance: 999, currencyCode: "USD" } },
};
const json = (value = fixture) => JSON.stringify([value]);
const safe = (value) => assert(!JSON.stringify(value).includes(secret));
const fresh = parseCodexbarCredits(json(), now);
assert.deepEqual(fresh, {
  source: "codexbar-codex-oauth", capturedAt: now, status: "fresh", reason: "ok",
  updatedAt: null, exact: null, service: null, resetCredits: null, nextExpiresAt: null, windows: [],
  remainingCredits: 1234.567891, balanceIsWorkspace: false,
});
safe(fresh);
for (const balanceIsWorkspace of [false, true]) {
  const zero = parseCodexbarCredits(json({ ...fixture, credits: { ...fixture.credits, remaining: 0, balanceIsWorkspace } }), now);
  assert.equal(zero.remainingCredits, 0);
  assert.equal(zero.balanceIsWorkspace, balanceIsWorkspace);
}
for (const remaining of [null, -1, "123", Number.MAX_VALUE]) {
  assert.throws(() => parseCodexbarCredits(json({ ...fixture, credits: { ...fixture.credits, remaining } }), now));
}
for (const credits of [undefined, {}, { ...fixture.credits, balanceReadSucceeded: false }, { ...fixture.credits, balanceIsWorkspace: undefined }]) {
  assert.throws(() => parseCodexbarCredits(json({ ...fixture, credits }), now));
}
for (const invalid of [secret, "null", "{}", "[]", JSON.stringify([fixture, fixture]), json({ ...fixture, provider: secret }), json({ ...fixture, source: "cli" })]) {
  assert.throws(() => parseCodexbarCredits(invalid, now));
}
for (const capturedAt of [NaN, Infinity, -1, Number.MAX_VALUE]) assert.throws(() => parseCodexbarCredits(json(), capturedAt));
let calls = 0;
const runner = async (file, args, options) => {
  calls++;
  assert.equal(file, "codexbar");
  assert.deepEqual(args, ["usage", "--provider", "codex", "--source", "oauth", "--status", "--json"]);
  assert.equal(options.maxBuffer, 64 * 1024);
  assert.equal(options.encoding, "utf8");
  assert(options.signal instanceof AbortSignal);
  return { stdout: Buffer.from(json()), stderr: secret };
};
assert.deepEqual(await observeCodexbarCredits(undefined, 100, () => now, runner), fresh);
assert.equal(calls, 1);
for (const [runner, reason] of [
  [async () => { throw Object.assign(new Error(secret), { code: "ENOENT" }); }, "dependency-unavailable"],
  [async () => { throw Object.assign(new Error(secret), { code: "EACCES" }); }, "query-failed"],
  [async () => ({ stdout: secret }), "query-failed"],
  [async () => ({ stdout: "x".repeat(64 * 1024 + 1) }), "query-failed"],
]) {
  const result = await observeCodexbarCredits(undefined, 100, () => now, runner);
  assert.deepEqual(result, { source: null, capturedAt: null, status: "unavailable", reason, remainingCredits: null, balanceIsWorkspace: null });
  safe(result);
}
const cancelled = new AbortController();
cancelled.abort();
assert.equal((await observeCodexbarCredits(cancelled.signal, 100, () => now, runner)).reason, "cancelled");
assert.equal(calls, 1, "pre-cancellation never launches the CLI");
let aborted = false;
const pending = (_file, _args, options) => new Promise((_resolve, reject) => {
  options.signal.addEventListener("abort", () => { aborted = true; reject(new Error(secret)); }, { once: true });
});
const controller = new AbortController();
const waiting = observeCodexbarCredits(controller.signal, 100, () => now, pending);
controller.abort();
assert.equal((await waiting).reason, "cancelled");
assert(aborted, "cancellation reaches the child-process signal");
const keepAlive = setTimeout(() => {}, 100);
try {
  aborted = false;
  const result = await observeCodexbarCredits(undefined, 5, () => now, pending);
  assert.equal(result.reason, "timeout");
  assert(aborted, "deadline reaches the child-process signal");
  safe(result);
} finally { clearTimeout(keepAlive); }
console.log("PASS: CodexBar credit counts, scope, zero/invalid/missing balances, privacy, fixed OAuth-only argv, failures, timeout and cancellation");

const updatedAt = new Date(now).toISOString();
const weekly = { usedPercent: 97, windowMinutes: 10080, resetsAt: new Date(now + 60000).toISOString() };
const usage = { updatedAt, dataConfidence: "exact", primary: null, secondary: weekly, tertiary: { usedPercent: 101, windowMinutes: 60 } };
const rich = parseCodexbarCredits(json({
  ...fixture, usage, status: { indicator: "none", description: secret },
  resetCredits: { available: 1, nextExpiresAt: weekly.resetsAt },
  pace: { secondary: { expectedUsedPercent: 54, etaSeconds: 7200, willLastToReset: false, summary: secret } },
}), now);
assert.equal(rich.windows.length, 1);
assert.deepEqual(rich.windows[0], { ...weekly, resetsAt: now / 1000 + 60, expectedUsedPercent: 54, etaSeconds: 7200, willLastToReset: false });
assert.equal(rich.nextExpiresAt, now + 60000);
assert.equal(rich.resetCredits, 1);
assert.equal(rich.exact, true);
const signal = new AbortController().signal;
const reply = row => async () => ({ stdout: json(row) });
const go = await goFallback(signal, reply({ provider: "opencodego", source: "web", usage }));
assert.equal(go.windows[0].usedPercent, 97);
assert.equal(await goFallback(signal, reply({ provider: "opencode", source: "web", usage })), null);
const goStore = goCache();
let goCalls = 0;
const web = async () => {
  goCalls++;
  return { stdout: json({ provider: "opencodego", source: "web", usage: { updatedAt, primary: { ...weekly, resetsAt: null } } }) };
};
assert.equal((await goFallback(signal, web, goStore)).cache.hit, false);
assert.equal((await goFallback(signal, web, goStore)).cache.hit, true);
assert.equal((await goFallback(signal, web, goStore, true)).cache.hit, false);
assert.equal(goCalls, 2);
let exits = 0;
let time = now;
const failing = codexbarQueries(async () => { exits++; throw Object.assign(new Error(secret), { code: 1 }); }, () => time);
const retry = refresh => assert.rejects(failing(refresh)("codexbar", ["usage"], { signal }));
await retry(false);
await retry(false);
assert.equal(exits, 1);
await retry(true);
assert.equal(exits, 2);
time += 10000;
await retry(false);
assert.equal(exits, 3);
const extras = { codexbarCredits: rich, codexbarGo: go };
const compact = compactResult({ providers: [], ...extras }, now, true).structuredContent;
safe(compact);
for (const part of ["estimated exhaustion in 2h", "Reset credits: 1"]) assert(compact.compact.includes(part));
console.log("PASS: Codex pace and resets, Go fallback, and private field filtering");

// Reliability: nonzero exit with the CodexBar login-failure JSON on stdout, transient retries and bounded stale balances.
const codexFailure = (message) => Object.assign(new Error(secret), {
  code: 1, stderr: secret,
  stdout: JSON.stringify([{ provider: "codex", error: { message, kind: "provider", code: 1 } }]),
});
const loginFailure = () => codexFailure("Codex OAuth token expired or invalid. Run `codex login` to re-authenticate.");
const transientFailure = () => codexFailure("Codex OAuth network error: The request timed out.");
const rateLimited = () => codexFailure("The provider rate limited the refresh. Wait and retry.");
const steps = (list) => {
  let count = 0;
  return { calls: () => count, runner: async () => {
    const step = list[Math.min(count++, list.length - 1)];
    if (step instanceof Error) throw step;
    return { stdout: step };
  } };
};
const delays = [];
const backoff = { random: () => 0.5, minAttemptMs: 0, sleep: async (ms) => { delays.push(ms); } };
{
  const lost = steps([loginFailure()]);
  const result = await observeCodexbarCredits(undefined, 15000, () => now, lost.runner, { cache: new QuotaCache(() => now), stale: new LastSuccess(), retry: backoff });
  assert.deepEqual(result, { source: null, capturedAt: null, status: "unavailable", reason: "auth-expired", remainingCredits: null, balanceIsWorkspace: null });
  assert.equal(lost.calls(), 1, "login failures are never retried");
  safe(result);
}
{
  const stale = new LastSuccess();
  const base = { cache: new QuotaCache(() => now), stale, retry: backoff };
  const first = steps([json()]);
  assert.equal((await observeCodexbarCredits(undefined, 15000, () => now, first.runner, base)).status, "fresh");
  delays.length = 0;
  const flaky = steps([transientFailure(), transientFailure(), json()]);
  const recovered = await observeCodexbarCredits(undefined, 15000, () => now + 1000, flaky.runner, { ...base, refresh: true });
  assert.equal(recovered.status, "fresh");
  assert.deepEqual(delays, [500, 1000]);
  assert.equal(recovered.staleLastSuccess, undefined);
  const down = steps([transientFailure()]);
  const failed = await observeCodexbarCredits(undefined, 15000, () => now + 5000, down.runner, { ...base, refresh: true });
  assert.equal(down.calls(), 3);
  assert.deepEqual(failed, {
    source: null, capturedAt: null, status: "unavailable", reason: "network-failed", remainingCredits: null, balanceIsWorkspace: null,
    staleLastSuccess: { status: "stale", capturedAt: now + 1000, ageMs: 4000, remainingCredits: 1234.567891, balanceIsWorkspace: false },
  }, "stale history is separate and never fills the current balance");
  safe(failed);
  // Rate limits are retried like network loss but report their own reason and keep history.
  const limited = steps([rateLimited()]);
  const throttled = await observeCodexbarCredits(undefined, 15000, () => now + 5500, limited.runner, { ...base, refresh: true });
  assert.equal(limited.calls(), 3);
  assert.deepEqual([throttled.reason, throttled.staleLastSuccess.ageMs], ["rate-limited", 4500]);
  safe(throttled);
  // Timeouts keep history; auth loss and malformed output clear it permanently.
  const keepHung = setTimeout(() => {}, 100);
  const hung = await observeCodexbarCredits(undefined, 5, () => now + 6000, pending, { ...base, refresh: true });
  clearTimeout(keepHung);
  assert.equal(hung.reason, "timeout");
  assert.equal(hung.staleLastSuccess.ageMs, 5000);
  const malformed = await observeCodexbarCredits(undefined, 15000, () => now + 7000, steps([secret]).runner, { ...base, refresh: true });
  assert.equal(malformed.staleLastSuccess, undefined);
  assert.equal((await observeCodexbarCredits(undefined, 15000, () => now + 8000, down.runner, { ...base, refresh: true })).staleLastSuccess, undefined, "cleared by a non-transient failure");
  await observeCodexbarCredits(undefined, 15000, () => now + 9000, steps([json()]).runner, { ...base, refresh: true });
  assert.equal((await observeCodexbarCredits(undefined, 15000, () => now + 9500, steps([loginFailure()]).runner, { ...base, refresh: true })).reason, "auth-expired");
  assert.equal((await observeCodexbarCredits(undefined, 15000, () => now + 9600, down.runner, { ...base, refresh: true })).staleLastSuccess, undefined, "cleared by authentication loss");
  await observeCodexbarCredits(undefined, 15000, () => now + 10000, steps([json()]).runner, { ...base, refresh: true });
  const cancelled = new AbortController();
  cancelled.abort();
  assert.equal((await observeCodexbarCredits(cancelled.signal, 15000, () => now + 10100, down.runner, { ...base, refresh: true })).staleLastSuccess, undefined, "cancellation never reports history");
  const tooOld = await observeCodexbarCredits(undefined, 15000, () => now + 10000 + 6 * 3600_000 + 1, down.runner, { ...base, refresh: true });
  assert.equal(tooOld.staleLastSuccess, undefined, "stale history is bounded in age");
}
// Every Codex OAuth credential-loss message is auth-expired, never retried and never relayed.
for (const message of ["Codex auth.json not found. Run `codex login` to sign in.", "Codex auth.json exists but contains no tokens.", "Codex auth.json needs refresh. Reauthenticate this account or run `codex login` in the same Codex home.", "Codex OAuth token expired or invalid. Run `codex login` to re-authenticate."]) {
  const lost = steps([codexFailure(message)]);
  const result = await observeCodexbarCredits(undefined, 15000, () => now, lost.runner, { cache: new QuotaCache(() => now), stale: new LastSuccess(), retry: backoff });
  assert.equal(result.reason, "auth-expired", message);
  assert.equal(lost.calls(), 1, "authentication failures are never retried");
  assert(!JSON.stringify(result).includes("codex login"), "raw CLI text is never relayed");
}
// Unclassified errors stay generic; a login hint inside a rate-limit message is still a rate limit.
assert.equal((await observeCodexbarCredits(undefined, 15000, () => now, steps([codexFailure("Invalid response from Codex usage API.")]).runner, { cache: new QuotaCache(() => now), retry: backoff })).reason, "query-failed");
assert.equal((await observeCodexbarCredits(undefined, 15000, () => now, steps([codexFailure("usage endpoint is rate limited. Run `codex login` if it persists.")]).runner, { cache: new QuotaCache(() => now), retry: backoff })).reason, "rate-limited");
// The 10s cooldown after a failed exit is not consumed by the backoff retries of one observation, and replays the classified failure.
{
  let exits = 0, clock = now;
  const queries = codexbarQueries(async () => { exits++; throw transientFailure(); }, () => clock);
  const options = { cache: new QuotaCache(() => now), stale: new LastSuccess(), retry: backoff };
  assert.equal((await observeCodexbarCredits(undefined, 15000, () => now, queries(false), options)).reason, "network-failed");
  assert.equal(exits, 3, "backoff retries run despite the cooldown armed by the first failed exit");
  assert.equal((await observeCodexbarCredits(undefined, 15000, () => now, queries(false), options)).reason, "network-failed");
  assert.equal(exits, 3, "inside the cooldown the CLI is not relaunched, and the failure stays classified");
  clock += 10000;
  await observeCodexbarCredits(undefined, 15000, () => now, queries(false), options);
  assert.equal(exits, 6);
  let logins = 0;
  const lostQueries = codexbarQueries(async () => { logins++; throw loginFailure(); }, () => clock);
  for (let i = 0; i < 2; i++) assert.equal((await observeCodexbarCredits(undefined, 15000, () => now, lostQueries(false), options)).reason, "auth-expired");
  assert.equal(logins, 1, "authentication loss is neither retried nor relaunched during the cooldown");
}
console.log("PASS: CodexBar credits reliability (login-failure stdout JSON, bounded transient retries, separate dated stale balance)");

if (process.argv[2] === "--runtime") {
  const { createRequire } = await import("node:module");
  const { join, resolve } = await import("node:path");
  const { pathToFileURL, fileURLToPath } = await import("node:url");
  const { PROVIDERS, unavailable } = await import("./quota.ts");
  const host = resolve(process.argv[3]);
  const { loadExtensions } = await import(pathToFileURL(join(host, "dist/core/extensions/loader.js")));
  const loaded = await loadExtensions([fileURLToPath(new URL("./index.ts", import.meta.url))], process.cwd());
  assert.deepEqual(loaded.errors, []);
  const tool = loaded.extensions[0].tools.get("quota_status").definition;
  const hostRequire = createRequire(join(host, "package.json"));
  const { Check } = await import(pathToFileURL(hostRequire.resolve("typebox/value")));
  const providers = PROVIDERS.map((provider) => unavailable(provider, "query-failed"));
  assert(Check(tool.outputSchema, { providers, ...extras }));
  assert(Check(tool.outputSchema, { providers, codexbarCredits: fresh }));
  const failed = await observeCodexbarCredits(cancelled.signal);
  assert(Check(tool.outputSchema, { providers, codexbarCredits: failed }));
  assert(!Check(tool.outputSchema, { providers, codexbarCredits: { ...fresh, accountID: secret } }));
  const staleCredits = { ...failed, reason: "auth-expired", staleLastSuccess: { status: "stale", capturedAt: now, ageMs: 5, remainingCredits: 3, balanceIsWorkspace: true } };
  assert(Check(tool.outputSchema, { providers, codexbarCredits: staleCredits }));
  assert(!Check(tool.outputSchema, { providers, codexbarCredits: { ...staleCredits, staleLastSuccess: { ...staleCredits.staleLastSuccess, status: "fresh" } } }));
  assert(Check(tool.outputSchema, { providers: [] }), "selection may omit every provider");
  assert(Check(tool.parameters, { providers: ["codexbarCredits"] }));
  assert(!Check(tool.parameters, { providers: [] }) && !Check(tool.parameters, { providers: ["codex"] }) && !Check(tool.parameters, { providers: ["openai", "openai"] }));
  assert(!Check(tool.outputSchema, { providers, codexbarCredits: { ...fresh, remainingCredits: "123" } }));
  console.log("PASS: Pi extension loading and fresh/unavailable credit output schemas (no telemetry calls)");
}
