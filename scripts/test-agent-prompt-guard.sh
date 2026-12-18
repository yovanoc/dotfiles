#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
unset NODE_PATH

# CI exports PI_RUNTIME; locally try Homebrew, then the global npm root.
if [ -z "${PI_RUNTIME:-}" ]; then
  for root in "$(brew --prefix pi-coding-agent 2>/dev/null)/libexec/lib/node_modules" "$(npm root --global 2>/dev/null)"; do
    if [ -f "$root/@earendil-works/pi-coding-agent/dist/index.js" ]; then PI_RUNTIME="$root/@earendil-works/pi-coding-agent"; break; fi
  done
fi
if [ ! -f "${PI_RUNTIME:-}/dist/index.js" ]; then
  echo "SKIP: no Pi runtime found (set PI_RUNTIME to the @earendil-works/pi-coding-agent package directory)" >&2
  [ -z "${CI:-}" ] || exit 1 # CI installs the runtime, so a miss there is a failure
  exit 0
fi
export PI_RUNTIME

bun --no-install - <<'TS'
import assert from "node:assert/strict"
import { join } from "node:path"
import { readFileSync } from "node:fs"
const runtime = process.env.PI_RUNTIME!
const { createJiti } = await import(join(runtime, "node_modules/jiti/lib/jiti.mjs"))
const jiti = createJiti(join(process.cwd(), "scripts/test-agent-prompt-guard.sh"), {
  moduleCache: false, fsCache: false,
  alias: { "@earendil-works/pi-coding-agent": join(runtime, "dist/index.js"), "@earendil-works/pi-ai/models": join(runtime, "node_modules/@earendil-works/pi-ai/dist/models.js") },
})
const { default: guard, gluedPromptReason, agentRouteReason, requiredToolsReason, resolveRole, solRationaleReason, astraRationaleReason } = await jiti.import(join(process.cwd(), "home/private_dot_pi/private_agent/private_extensions/agent-prompt-guard.ts"))

const glued = "OUTCOME:Quota-optimizeexistingEffect4.0.2cleanupengineinyoutube-triagewithoutdata-lossguardregression,wirepureminimum-movehelper.OWNEDFILESEXCLUSIVE:src/cleanup.tsandtest/cleanup-engine.test.tsONLY.Optionalnewtest/cleanup-quota.test.tsforboundedofflineactualproduction-statemockperformance/regression;donoteditotherfiles."
const plain = "OUTCOME: Quota-optimize the existing Effect cleanup engine in /Users/me/youtube-triage without any data-loss guard regression. OWNED FILES: src/cleanup.ts and test/cleanup-engine.test.ts only. CHECKS: bun test test/cleanup-engine.test.ts passes.\n".repeat(2)
assert.equal(gluedPromptReason("short glued text"), undefined)
assert.equal(gluedPromptReason(plain), undefined)
assert.match(gluedPromptReason(glued) ?? "", /rejected/)

const ctx = { cwd: "/nonexistent-cwd" }
type Handler = (event: { toolName: string; input: unknown }, ctx: unknown) => { block?: boolean } | undefined
let handler: Handler | undefined
guard({ on: (_name: string, cb: Handler) => { handler = cb } } as never)
assert.equal(handler!({ toolName: "bash", input: { command: glued } }, ctx), undefined)
assert.equal(handler!({ toolName: "Agent", input: { prompt: plain } }, ctx), undefined)
assert.equal(handler!({ toolName: "Agent", input: { prompt: glued } }, ctx)?.block, true)

// Route preflight against a synthetic registry using the real SDK level helper.
const model = (id: string, map?: Record<string, string | null>, reasoning = true) => ({ provider: "p", id, reasoning, thinkingLevelMap: map })
const models = [model("kimi", { high: null }), model("plain"), model("adaptive", { xhigh: "max" }), model("nothink", undefined, false)]
const registry = { find: (p: string, id: string) => models.find((m) => m.provider === p && m.id === id), getAvailable: () => models }
const route = (input: object) => agentRouteReason(input, { modelRegistry: registry })
assert.match(route({ model: "p/kimi", thinking: "high" }) ?? "", /does not support thinking "high".*No substitute/)
assert.equal(route({ model: "p/kimi", thinking: "medium" }), undefined)
assert.equal(route({ model: "p/plain", thinking: "high" }), undefined) // absent map: default identity mapping applies
assert.match(route({ model: "p/plain", thinking: "max" }) ?? "", /does not support/) // max needs an explicit mapping
assert.match(route({ model: "p/plain", thinking: "xhigh" }) ?? "", /does not support/)
assert.equal(route({ model: "p/adaptive", thinking: "xhigh" }), undefined)
assert.match(route({ model: "p/nothink", thinking: "low" }) ?? "", /does not support/)
assert.equal(route({ model: "p/nothink", thinking: "off" }), undefined)
assert.match(route({ model: "p/fresh-unknown", thinking: "low" }) ?? "", /not registered/)
assert.match(route({ model: "p/plain", thinking: "bogus" }) ?? "", /thinking must be one of/)
assert.equal(route({ model: "p/fresh-unknown", resume: "abc123", thinking: "high" }), undefined)
assert.equal(route({ thinking: "max" }), undefined) // omitted model keeps the role default
assert.equal(route({ model: "sonnet", thinking: "max" }), undefined) // fuzzy name left to the extension
assert.equal(route({ model: "p/plain" }), undefined)
const unavailable = { find: registry.find, getAvailable: () => [] }
assert.match(agentRouteReason({ model: "p/plain" }, { modelRegistry: unavailable }) ?? "", /not registered/)
const routed = (input: object) => { let h: Handler; guard({ on: (_n: string, cb: Handler) => { h = cb } } as never); return h!({ toolName: "Agent", input: { prompt: plain, ...input } }, { cwd: "/x", modelRegistry: registry })?.block }
assert.equal(routed({ model: "p/kimi", thinking: "high" }), true)
assert.equal(routed({ model: "p/kimi", thinking: "low" }), undefined)

// Role resolution mirrors pi-subagents: global < .agents/agents < .pi/agents, frontmatter name over filename.
const home = process.env.PI_CODING_AGENT_DIR ?? join(process.env.HOME!, ".pi", "agent")
const dirs: Record<string, Record<string, string>> = {
  [join(home, "agents")]: { "g.md": "---\ntools: read\n---\n", "shadow.md": "---\ntools: read\n---\n" },
  "/x/.agents/agents": {
    "shadow.md": "---\ntools: read, bash\n---\n",
    "file-name.md": "---\nname: Declared\ntools: \"read, bash\"\ndisallowed_tools: [grep]\n---\n",
    "bad.md": "---\ntools: [unclosed\n---\n",
    "colon.md": "---\nname: a:b\ntools: read\n---\n",
  },
  "/x/.pi/agents": { "ro.md": "---\ntools: read, grep\ndisallowed_tools: grep\n---\n", "sh.md": "---\ntools: [read, bash]\n---\n", "open.md": "---\ndescription: d\n---\n", "star.md": "---\ntools: *\n---\n", "pin.md": "---\nmodel: p/kimi\nthinking: high\n---\n", "off.md": "---\nenabled: false\ntools: read\n---\n" },
}
const list = (dir: string) => Object.entries(dirs[dir] ?? {}).map(([file, text]) => ({ file, text }))
const resolve = (type: string) => resolveRole(type, "/x", list)
const need = (type: string, line: string, extra: object = {}) => requiredToolsReason({ prompt: `Do work.\nREQUIRED TOOLS: ${line}\nmore`, ...extra }, resolve(type))
assert.match(need("ro", "read, bash") ?? "", /cannot use required tools bash/)
assert.match(need("ro", "grep") ?? "", /cannot use required tools grep/)
assert.equal(need("ro", "read"), undefined)
const explore = resolveRole("Explore", "/x", () => [{ file: "Explore.md", text: readFileSync("home/private_dot_pi/private_agent/private_agents/Explore.md", "utf8") }])
const exploreNeed = (line: string) => requiredToolsReason({ prompt: `REQUIRED TOOLS: ${line}` }, explore)
assert.equal(exploreNeed("read, grep, find, ls"), undefined)
const punctuationReason = exploreNeed("read, grep, find, ls.")
console.log("Punctuated Explore preflight:", punctuationReason ?? "allowed")
assert.equal(punctuationReason, undefined)
assert.match(exploreNeed("bash") ?? "", /cannot use required tools bash/)
assert.match(exploreNeed("read, bash.") ?? "", /cannot use required tools bash\./)
assert.match(exploreNeed("bash, ls.") ?? "", /cannot use required tools bash/)
assert.match(exploreNeed("read., ls.") ?? "", /cannot use required tools read\./) // only the last item
assert.match(exploreNeed("ls..") ?? "", /cannot use required tools ls\.\./) // only a single final period
assert.match(need("ro", "grep.") ?? "", /cannot use required tools grep/) // stripped name is still denied
const exactRole = { enabled: true, tools: "read, functions.read, mcp:tools.ls, ls., blocked.", disallowed: "ls, blocked., read." }
const exactNeed = (line: string) => requiredToolsReason({ prompt: `REQUIRED TOOLS: ${line}` }, exactRole)
assert.equal(exactNeed("functions.read, mcp:tools.ls, ls."), undefined) // exact ls. wins over denied ls
assert.match(exactNeed("read.") ?? "", /cannot use required tools read\./) // denied exact name wins over allowed read
assert.match(exactNeed("blocked.") ?? "", /cannot use required tools blocked\./)
assert.match(exactNeed("functions.write") ?? "", /cannot use required tools functions.write/)
assert.equal(exactNeed("functions.read."), undefined)
assert.equal(exactNeed("mcp:tools.ls."), undefined)
assert.match(exactNeed("ls..") ?? "", /cannot use required tools ls\.\./) // do not strip to an exact trailing-period name
assert.equal(need("sh", "Read, bash"), undefined) // YAML array
assert.equal(need("open", "bash"), undefined) // unresolvable: policy/manual check retained
assert.equal(need("star", "bash"), undefined)
assert.equal(need("unknown-role", "bash"), undefined)
assert.equal(need("off", "bash"), undefined) // disabled role is refused by pi-subagents itself
assert.match(need("sh", "bash; rm -rf") ?? "", /comma-separated/)
assert.equal(requiredToolsReason({ prompt: "needs bash" }, resolve("ro")), undefined) // no natural-language parsing
assert.match(need("g", "bash") ?? "", /cannot use required tools bash/)
assert.equal(need("shadow", "bash"), undefined) // .agents/agents shadows global
assert.equal(need("Declared", "bash"), undefined) // quoted CSV, name differs from filename
assert.match(need("Declared", "grep") ?? "", /cannot use required tools grep/) // disallowed array
assert.equal(resolve("file-name"), undefined) // filename is not the type once name: is declared
assert.equal(resolve("bad"), undefined) // unparseable file skipped
assert.equal(resolve("a:b"), undefined)
assert.equal(need("ro", "bash", { resume: "abc" }), undefined) // resume ignores role type
assert.match(need("ro", "bash", { resume: "" }) ?? "", /cannot use/)

// Effective pin precedence: role frontmatter outranks call params.
const pinned = (input: object, type: string) => agentRouteReason(input, { modelRegistry: registry }, resolve(type))
assert.match(pinned({ model: "p/plain", thinking: "low" }, "pin") ?? "", /p\/kimi does not support thinking "high"/)
assert.match(pinned({ model: "p/fresh-unknown", thinking: "bogus" }, "pin") ?? "", /p\/kimi does not support/) // the pin is validated, not the ignored input
assert.equal(pinned({ model: "p/kimi", thinking: "medium" }, "ro"), undefined)
assert.match(pinned({ model: "p/kimi", thinking: "high" }, "ro") ?? "", /does not support/) // no pin: input validated
assert.equal(pinned({ model: "p/kimi", thinking: "high", resume: "abc" }, "pin"), undefined)

// Sol rationale: fresh explicit Sol needs a meaningful line; resumes, omitted and non-Sol models do not.
const sol = "openai/gpt-6.1-sol"
const why = "MODEL RATIONALE: no suitable eligible alternative handles these interacting invariants.\n"
assert.match(solRationaleReason({ model: sol, prompt: plain }) ?? "", /MODEL RATIONALE/)
assert.match(solRationaleReason({ model: sol, prompt: "MODEL RATIONALE: because\n" + plain }) ?? "", /MODEL RATIONALE/)
assert.match(solRationaleReason({ model: sol, prompt: "MODEL RATIONALE:\n" + plain }) ?? "", /MODEL RATIONALE/)
assert.equal(solRationaleReason({ model: sol, prompt: why + plain }), undefined)
assert.equal(solRationaleReason({ model: sol, prompt: plain, resume: "abc" }), undefined)
assert.equal(solRationaleReason({ prompt: plain }), undefined) // omitted: root runtime is no reason either way
assert.equal(solRationaleReason({ model: "anthropic/claude-sonnet-4.5", prompt: plain }), undefined)
assert.equal(solRationaleReason({ model: "p/console", prompt: plain }), undefined)
assert.match(solRationaleReason({ model: "p/plain", prompt: plain }, { enabled: true, model: sol }) ?? "", /MODEL RATIONALE/) // role pin wins
assert.equal(solRationaleReason({ model: sol, prompt: plain }, { enabled: true, model: "p/plain" }), undefined)
const solModels = [...models, { provider: "openai", id: "gpt-6.1-sol", reasoning: true }]
const solRegistry = { find: (p: string, id: string) => solModels.find((m) => m.provider === p && m.id === id), getAvailable: () => solModels }
const solCall = (input: object) => { let h: Handler; guard({ on: (_n: string, cb: Handler) => { h = cb } } as never); return h!({ toolName: "Agent", input: { prompt: plain, ...input } }, { cwd: "/x", modelRegistry: solRegistry })?.block }
assert.equal(solCall({ model: sol }), true)
assert.equal(solCall({ model: sol, prompt: why + plain }), undefined)
assert.equal(solCall({ model: sol, resume: "abc" }), undefined)
// Astra rationale: fresh explicit Astra needs a non-empty MODEL RATIONALE line; resumes, omitted and other models do not.
const astra = "openai/gpt-6.3-astra"
const astraWhy = "  MODEL RATIONALE: explicit user choice; ends when the packet is accepted.\n"
assert.match(astraRationaleReason({ model: astra, prompt: plain }) ?? "", /MODEL RATIONALE: <explicit user choice/)
assert.match(astraRationaleReason({ model: "OpenAI/GPT-6.3-ASTRA", prompt: plain }) ?? "", /MODEL RATIONALE/)
assert.match(astraRationaleReason({ model: astra, prompt: "MODEL RATIONALE:   \n" + plain }) ?? "", /MODEL RATIONALE/)
assert.equal(astraRationaleReason({ model: astra, prompt: astraWhy + plain }), undefined)
assert.equal(astraRationaleReason({ model: astra, prompt: plain, resume: "abc" }), undefined)
assert.equal(astraRationaleReason({ prompt: plain }), undefined)
assert.equal(astraRationaleReason({ model: "anthropic/claude-sonnet-4.5", prompt: plain }), undefined)
const astraModels = [...models, { provider: "openai", id: "gpt-6.3-astra", reasoning: true }]
const astraRegistry = { find: (p: string, id: string) => astraModels.find((m) => m.provider === p && m.id === id), getAvailable: () => astraModels }
const astraCall = (input: object) => { let h: Handler; guard({ on: (_n: string, cb: Handler) => { h = cb } } as never); return h!({ toolName: "Agent", input: { prompt: plain, ...input } }, { cwd: "/x", modelRegistry: astraRegistry })?.block }
assert.equal(astraCall({ model: astra }), true)
assert.equal(astraCall({ model: astra, prompt: astraWhy + plain }), undefined)
assert.equal(astraCall({ resume: "abc" }), undefined)
assert.equal(astraCall({ model: "p/plain" }), undefined)
console.log("Agent prompt guard checks passed")
TS
