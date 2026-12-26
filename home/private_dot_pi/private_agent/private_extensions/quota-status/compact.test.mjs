import assert from "node:assert/strict";
import { mkdtemp, mkdir, cp, rm, access, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { compactResult, dailyBudgetUsd } from "./compact.ts";
import { consoleSpentTodayUsd } from "./api.ts";

const now = Date.parse("2027-01-15T08:00:00Z");
const base = { source: null, capturedAt: now, status: "fresh", reason: "ok", windows: [] };
const window = (label, group, unit, used, limit, reset, duration) => ({ label, group, status: "fresh", unit, used, remaining: null, limit, usedPercent: unit === "percent" ? used : null, usedFraction: null, windowMinutes: duration, resetsAt: reset });
const snapshot = {
  providers: [
    { ...base, provider: "openai", source: "openai-chatgpt-companion-experimental", windows: [window("ChatGPT plan", "ChatGPT plan", "percent", 40, null, now / 1000 + 9000, 300), window("ChatGPT app", "ChatGPT app", "percent", 20, null, null, null)] },
    { ...base, provider: "anthropic", cache: { hit: false, ageMs: 0, ttlMs: 60000 }, windows: [window("Weekly", null, "percent", 60, null, now / 1000 - 1, 10080)] },
    { ...base, provider: "anthropic-api", cache: { hit: true, ageMs: 1200, ttlMs: 60000 }, console: { totalBalanceUsd: 851.79, monthSpendUsd: 868.21, grants: [{ label: "Prepaid grant", grantUsd: 1000, remainingUsd: 851.78, expiresAt: "2027-04-08" }] }, piLocalRefusal: { source: "pi-local-exhausted-refusal", status: "observed" } },
    { ...base, provider: "github-copilot", windows: [window("Premium requests", null, "count", 3, null, null, null)] },
    { ...base, provider: "opencode-go", status: "unavailable", reason: "timeout", capturedAt: null },
    { ...base, provider: "opencode", status: "unknown", reason: "unsupported", capturedAt: null },
  ],
  codexbarCredits: { source: "codexbar-codex-oauth", capturedAt: now, status: "fresh", reason: "ok", remainingCredits: 42, balanceIsWorkspace: null },
};
const result = compactResult(snapshot, now, true);
assert.equal(result.content[0].text, result.structuredContent.compact);
assert.deepEqual(result.details, snapshot);
assert.deepEqual(JSON.parse(compactResult(snapshot, now, false).content[0].text), snapshot);
for (const part of ["2027-01-15T08:00:00.000Z", "ChatGPT plan", "ChatGPT app", "elapsed 50%; usage vs linear pace -10 pp", "fresh fetch age 0ms", "cached age 1200ms", "limit unknown", "851.79", "868.21", "2027-04-08", "refusal observed", "  Credits (CodexBar OAuth, codex): 42 remaining; workspace unknown", "unavailable/timeout", "unknown/unsupported", "not spending authorization"]) assert(result.structuredContent.compact.includes(part), part);
assert(!result.structuredContent.compact.includes("CodexBar credits:"));
assert(!result.structuredContent.compact.includes("Codex reset:"));
const codexReset = { status: "announced", deadlineMs: now + 60_000, postId: "1234567890123456789", checkedAt: now, eligible: false };
const resetOutput = compactResult({ ...snapshot, codexReset }, now, true);
assert.match(resetOutput.structuredContent.compact, /Codex reset: announced; UTC deadline 2027-01-15T08:01:00\.000Z; .*pace tie-break: off; public sources: https:\/\/codex-resets\.com\/ and https:\/\/codex-reset\.com\//);
assert.deepEqual(resetOutput.structuredContent.codexReset, codexReset);
const weekly = result.structuredContent.compact.split("\n").find((line) => line.includes("Weekly:"));
assert.equal(weekly, "  Weekly: fresh; used 60%; duration 10080 min; reset 2027-01-15T07:59:59.000Z (reset passed)");
assert(!weekly.includes("pace") && !weekly.includes("stale"));
const ahead = structuredClone(snapshot);
ahead.providers[0].windows[0].usedPercent = 65;
assert(compactResult(ahead, now, true).structuredContent.compact.includes("elapsed 50%; usage vs linear pace +15 pp"));
const routed = (change, today = 0) => {
  const value = structuredClone(snapshot);
  value.providers[2] = { ...value.providers[2], piLocalRefusal: undefined, ...change };
  return compactResult(value, now, true, today).structuredContent.compact.includes("ROUTE Claude workers: anthropic-api/ first");
};
const balance = (totalBalanceUsd) => ({ console: { ...snapshot.providers[2].console, totalBalanceUsd } });
assert(routed({}) && routed(balance(20.01)), "prepaid first above the reserve");
assert(!routed(balance(20)) && !routed({ status: "unknown" }) && !routed({ piLocalRefusal: snapshot.providers[2].piLocalRefusal }), "no prepaid route at reserve, stale or refused");
assert(!routed({}, null) && !routed({}, 500), "no prepaid route with unknown or used-up daily budget");
const day = Date.parse("2026-12-23T14:00:00Z");
const grant = (remainingUsd, expiresAt) => ({ label: "Prepaid grant", grantUsd: 1000, remainingUsd, expiresAt });
const near = (actual, expected, message) => assert(Math.abs(actual - expected) < 1e-9, `${message}: ${actual}`);
near(dailyBudgetUsd([grant(548.88, "2027-04-08"), grant(338.12, "2027-01-21")], 0, day), 338.12 / 29, "soonest grant sets the pace");
near(dailyBudgetUsd([grant(10, "2027-01-21"), grant(1060, "2027-04-08")], 0, day), 1070 / 106, "a large later grant sets the pace");
near(dailyBudgetUsd([grant(60, "2026-12-24")], 40, day), 100, "spending today does not shrink today's budget");
near(dailyBudgetUsd([grant(50, null), grant(50, "2026-12-01"), grant(0, "2027-01-21")], 0, day), 0, "undated, expired and empty grants are ignored");
const dayDir = await mkdtemp(join(tmpdir(), "quota-day-test-"));
try {
  const file = join(dayDir, "day.json");
  near(await consoleSpentTodayUsd(file, 100, day), 0, "first reading starts the day");
  near(await consoleSpentTodayUsd(file, 93, day + 1000), 7, "balance drop is today's spend");
  near(await consoleSpentTodayUsd(file, 90, day + 86400000), 3, "next day starts from yesterday's last balance");
  near(await consoleSpentTodayUsd(file, 190, day + 86400000), 0, "a top-up is not negative spend");
  near(await consoleSpentTodayUsd(file, 150, day + 5 * 86400000), 0, "an old reading is not today's spend");
  const parallel = await Promise.all(Array.from({ length: 8 }, () => consoleSpentTodayUsd(file, 145, day + 5 * 86400000)));
  assert.deepEqual(parallel, Array(8).fill(5), "overlapping quota checks all succeed");
} finally { await rm(dayDir, { recursive: true }); }
// Reliability lines: stale history is explicit, dated and separate; login loss names the action; selections omit what was not collected.
const staleConsole = { totalBalanceUsd: 12.5, monthSpendUsd: 3, grants: [{ label: "Prepaid grant", grantUsd: 20, remainingUsd: 12.5, expiresAt: null }] };
const degraded = structuredClone(snapshot);
degraded.providers[2] = { ...degraded.providers[2], console: undefined, piLocalRefusal: undefined, status: "unavailable", reason: "query-failed", capturedAt: null, staleLastSuccess: { status: "stale", capturedAt: now - 90000, ageMs: 90000, console: staleConsole } };
degraded.codexbarCredits = { source: null, capturedAt: null, status: "unavailable", reason: "auth-expired", remainingCredits: null, balanceIsWorkspace: null, staleLastSuccess: { status: "stale", capturedAt: now - 5000, ageMs: 5000, remainingCredits: 7, balanceIsWorkspace: false } };
const degradedText = compactResult(degraded, now, true).structuredContent.compact;
for (const part of ["STALE last success (dated history; not current, not spendable): captured 2027-01-15T07:58:30.000Z, age 90000ms; Console balance USD 12.5", "Prepaid grant (stale)", "age 5000ms; 7 credits; workspace false", "Action: CodexBar's Codex OAuth credentials", "refresh=true"]) assert(degradedText.includes(part), part);
assert(degradedText.includes("  Credits (CodexBar OAuth, codex): unavailable/auth-expired; unknown remaining; workspace unknown"));
assert(!degradedText.includes("Action: CodexBar's Claude Console"), "action only for the collector that lost login");
const lostConsole = structuredClone(degraded);
lostConsole.providers[2].reason = "auth-expired";
assert(compactResult(lostConsole, now, true).structuredContent.compact.includes("Action: CodexBar's Claude Console web login"));
for (const reason of ["network-failed", "rate-limited"]) {
  const transient = structuredClone(degraded);
  transient.codexbarCredits.reason = reason;
  const text = compactResult(transient, now, true).structuredContent.compact;
  assert(text.includes(`unavailable/${reason}`) && !text.includes("Action: CodexBar's Codex OAuth"), "transient failures report their own reason and need no login action");
}
const creditsOnly = compactResult({ providers: [], codexbarCredits: snapshot.codexbarCredits }, now, true).structuredContent.compact;
assert(creditsOnly.includes("CodexBar credits: fresh/ok") && !creditsOnly.includes("Credits (CodexBar OAuth, codex)"));
const noCredits = compactResult({ providers: [snapshot.providers[0]] }, now, true).structuredContent.compact;
assert(!noCredits.includes("Credits") && !noCredits.includes("CodexBar credits"), "unselected credits are not reported as unknown");
console.log(`FIXTURE (synthetic, not live):\n${result.structuredContent.compact}`);

// Exercise the registered execute result, not a TUI renderer or only the formatter.
const host = resolve(process.argv[2]);
const { discoverAndLoadExtensions } = await import(pathToFileURL(join(host, "dist/core/extensions/loader.js")));
const root = await mkdtemp(join(tmpdir(), "quota-compact-test-"));
console.log(`TEMP owner=quota-compact-test path=${root}`);
const previousDir = process.env.PI_CODING_AGENT_DIR;
const previousPath = process.env.PATH;
const previousFetch = globalThis.fetch;
try {
  const agent = join(root, "agent");
  process.env.PI_CODING_AGENT_DIR = agent;
  process.env.PATH = join(root, "empty");
  globalThis.fetch = () => { throw new Error("network forbidden"); };
  await mkdir(join(root, "project"), { recursive: true });
  await mkdir(process.env.PATH, { recursive: true });
  const source = fileURLToPath(new URL(".", import.meta.url));
  await cp(source, join(agent, "extensions/quota-status"), { recursive: true });
  await cp(join(source, "..", "anthropic-api.ts"), join(agent, "extensions/anthropic-api.ts"));
  await mkdir(join(root, "node_modules/@earendil-works"), { recursive: true });
  await symlink(host, join(root, "node_modules/@earendil-works/pi-coding-agent"));
  const { summarize } = await import(pathToFileURL(join(agent, "extensions/anthropic-api.ts")));
  near(summarize([{ t: day - 86400000, usd: 5 }, { t: day, usd: 2 }].map((entry) => JSON.stringify(entry)).join("\n"), day).todayUsd, 2, "only the current UTC day counts");
  const loaded = await discoverAndLoadExtensions([], join(root, "project"), agent);
  assert.deepEqual(loaded.errors, []);
  loaded.runtime.appendEntry = () => {};
  const tool = loaded.extensions.find((extension) => extension.tools.has("quota_status")).tools.get("quota_status").definition;
  const abort = new AbortController(); abort.abort();
  const output = await tool.execute("fixture", { compact: true }, abort.signal, undefined, {});
  assert.equal(output.content[0].text, output.structuredContent.compact);
  assert.match(output.structuredContent.compact, /opencode: unknown\/unsupported/);
  assert.deepEqual(output.structuredContent.providers, output.details.providers);
  assert.equal(output.structuredContent.codexbarCredits.reason, "cancelled");
  const { Check } = await import(pathToFileURL(createRequire(join(host, "package.json")).resolve("typebox/value")));
  assert(Check(tool.outputSchema, output.structuredContent));
  assert(Check(tool.parameters, { compact: true, refresh: true }));
  const raw = await tool.execute("fixture", {}, abort.signal, undefined, {});
  assert.deepEqual(JSON.parse(raw.content[0].text), raw.structuredContent);
  assert(!("compact" in raw.structuredContent));
  // Console only completes successfully if Go starts while it is still pending.
  await writeFile(join(process.env.PATH, "codexbar"), `#!/bin/sh
case "$3" in
  claudeplatform)
    for i in 1 2 3 4 5 6 7 8 9 10; do
      if [ -f "$PATH/go-started" ]; then : > "$PATH/overlap"; break; fi
      /bin/sleep 0.1
    done ;;
  opencodego)
    : > "$PATH/go-started"
    echo '[{"provider":"opencodego","source":"web","usage":{"updatedAt":"2026-12-18T15:00:00Z","primary":{"windowMinutes":300,"usedPercent":12}}}]' ;;
esac
`, { mode: 0o755 });
  const concurrent = await tool.execute("overlap", { refresh: true }, undefined, undefined, { modelRegistry: {} });
  assert.equal(concurrent.structuredContent.codexbarGo?.windows[0].usedPercent, 12);
  await access(join(process.env.PATH, "overlap"));
  console.log("PASS: registered execute returns agent-visible compact text and structured snapshot");
} finally {
  globalThis.fetch = previousFetch;
  if (previousDir === undefined) delete process.env.PI_CODING_AGENT_DIR; else process.env.PI_CODING_AGENT_DIR = previousDir;
  process.env.PATH = previousPath;
  await rm(root, { recursive: true, force: true });
  await assert.rejects(access(root), { code: "ENOENT" });
  console.log(`CLEANED owner=quota-compact-test path=${root}`);
}
