import assert from "node:assert/strict";
import { observeCodexbarCredits, parseCodexbarCredits } from "./credits.ts";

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
  assert(!Check(tool.outputSchema, { providers, codexbarCredits: { ...fresh, remainingCredits: "123" } }));
  console.log("PASS: Pi extension loading and fresh/unavailable credit output schemas (no telemetry calls)");
}
