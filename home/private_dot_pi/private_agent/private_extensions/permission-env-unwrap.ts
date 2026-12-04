import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

// Authorizer link for pi-permission-system: an `env [opts] [NAME=VALUE...] cmd` unit floored to ask by
// `<indirection-bash-wrapper>` is allowed only when `cmd` alone is allowed for the same agent, and denied when
// `cmd` alone is denied (the floor otherwise turns `env rm -rf x` into an ask). Anything else stays an ask.
// Active only when listed in the permission config's `authorizerChain`.
export const LINK = "unwrap-env"
const WRAPPER_FLOOR = "<indirection-bash-wrapper>"
// Documented service locator (docs/cross-extension-api.md); the package is not resolvable from ~/.pi/agent/extensions.
const SERVICES = Symbol.for("@gotgenes/pi-permission-system:session-services")

// Structural subset of the public types in @gotgenes/pi-permission-system/dist/public.d.ts.
type Query = { checkPermission(surface: string, value?: string, agentName?: string): { state: string; reason?: string } }
type Details = {
  agentName: string | null
  accessIntent?: { surface: string; askingUnits?: readonly { command: string; floor?: string }[] }
}
type Verdict = { kind: "defer" } | { kind: "deny"; reason?: string } | { kind: "allow_units"; units: readonly string[] }
type Service = { registerAuthorizer(name: string, authorize: (details: Details, query: Query) => Promise<Verdict>): () => void }

type Word = { start: number; text: string; raw: string }

function* words(s: string): Generator<Word> {
  let i = 0
  for (;;) {
    while (s[i] === " " || s[i] === "\t") i++
    if (i >= s.length) return
    const start = i
    let text = ""
    while (i < s.length && s[i] !== " " && s[i] !== "\t") {
      const c = s[i]
      if (c === "'") {
        const end = s.indexOf("'", i + 1)
        if (end < 0) throw new Error("unterminated quote")
        text += s.slice(i + 1, end)
        i = end + 1
      } else if (c === '"') {
        for (i++; s[i] !== '"'; i++) {
          if (i >= s.length) throw new Error("unterminated quote")
          if (s[i] === "\\") i++
          text += s[i]
        }
        i++
      } else if (c === "\\") {
        text += s[i + 1] ?? ""
        i += 2
      } else if (";&|<>()\n".includes(c)) {
        throw new Error("operator")
      } else {
        text += c
        i++
      }
    }
    yield { start, text, raw: s.slice(start, i) }
  }
}

/** The command an `env` unit runs, or undefined when the prefix is not plainly understood. */
export function envInner(command: string): string | undefined {
  try {
    const it = words(command)
    if (it.next().value?.text !== "env") return
    let options = true
    for (let w = it.next(); !w.done; w = it.next()) {
      const { start, text, raw } = w.value
      // Expansion or globbing could change the word list env actually sees.
      if (/[$`*?[]/.test(raw)) return
      if (options && text.startsWith("-")) {
        if (text === "--" || text === "-") options = false
        else if (text === "-u") { if (!/^[A-Za-z_]\w*$/.test(it.next().value?.text ?? "")) return }
        else if (!/^(-[0iv]+|-u[A-Za-z_]\w*|--ignore-environment|--null|--unset=[A-Za-z_]\w*)$/.test(text)) return
        continue
      }
      options = false
      if (/^[A-Za-z_]\w*=/.test(text)) continue
      if (text.includes("=")) return // env would read it as an assignment, the shell parser may not
      return command.slice(start)
    }
  } catch {
    return
  }
}

export async function authorize(details: Details, query: Query): Promise<Verdict> {
  const intent = details.accessIntent
  if (intent?.surface !== "bash") return { kind: "defer" }
  const units: string[] = []
  for (const unit of intent.askingUnits ?? []) {
    const inner = unit.floor === WRAPPER_FLOOR ? envInner(unit.command) : undefined
    if (inner === undefined) continue
    const check = query.checkPermission("bash", inner, details.agentName ?? undefined)
    if (check.state === "deny") return { kind: "deny", reason: check.reason ?? `'${inner}' is denied; an env prefix does not change that.` }
    if (check.state === "allow") units.push(unit.command)
  }
  return units.length ? { kind: "allow_units", units } : { kind: "defer" }
}

export default function (pi: ExtensionAPI) {
  const registered = new WeakSet<Service>()
  // Fires at session_start and again at the first before_agent_start; register once per published service.
  pi.events.on("permissions:ready", data => {
    const sessionId = (data as { sessionId?: string | null } | undefined)?.sessionId
    const services = (globalThis as Record<symbol, unknown>)[SERVICES] as Map<string, Service> | undefined
    const service = sessionId ? services?.get(sessionId) : undefined
    if (!service || registered.has(service)) return
    try {
      service.registerAuthorizer(LINK, authorize)
      registered.add(service)
    } catch {
      // Already registered on this node by another load of this extension.
    }
  })
}
