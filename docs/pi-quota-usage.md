# Model-visible subscription quota in Pi

## The light tool

The managed [quota-status extension](../home/private_dot_pi/private_agent/private_extensions/quota-status/index.ts) adds **`quota_status({})`**. It reuses the user's already-working Pi subscription authentication and the already-installed `@narumitw/pi-usage` **0.66.0** auth/query helpers for native OpenAI, Copilot and Go. Narumitw has no Anthropic adapter, so the tool retains the small Claude collector/normalization logic from the original integration, using native Pi auth and no second package. It does not invoke the addon factory or install a second copy. No runtime installation or application was performed. [^1][^4][^8]

By default, each call queries **`openai`, `anthropic`, `github-copilot`, and `opencode-go`** independently and collects **`anthropic-api`** balances, grants and month spend through the optional installed CodexBar CLI and its signed-in Console browser session. Each provider has a 15-second full-operation deadline. **`opencode`** is explicitly unsupported: no credential lookup or request is made for it. Successful observations are cached in memory for up to 60 seconds, never across known resets or reset-credit expiry. After a failed CodexBar CLI exit, separate calls reuse the failure classification for 10 seconds. `refresh: true` bypasses this delay and cached observations. There is no automatic polling, quota-reset mutation or Admin-key route. The coordinator calls before dispatch batches and reuses a result within the batch; workers do not poll independently.

The result is identical in model-facing text, details and structured content:

- `providers`: six observations by default with fixed public `provider` and allowlisted `source` (null when unavailable or unsupported), `capturedAt` in Unix **milliseconds**, `status` (`fresh`, `unknown`, `unavailable`), fixed `reason`, and `windows`. `anthropic-api` has no quota windows: its optional `console` object contains `totalBalanceUsd`, `grants` and `monthSpendUsd`; `piLocalRefusal` is separate historical refusal evidence, never a balance.
- Each window has a safe `label`, `group` (`ChatGPT plan`, `ChatGPT app`, or `null`), `status`, native `unit`/`used`/`remaining`/`limit` when known, consumed `usedPercent`/`usedFraction`, duration `windowMinutes`, and reset `resetsAt` in Unix **seconds**. When the native Go helper omits durations, the bridge uses CodexBar’s nominal 5-hour, 7-day and 30-day lengths for rolling, weekly and monthly windows respectively. Pace is an estimate; usage and resets still come exclusively from native Go.
- Copilot preserves native credit/request counts, including known used, remaining and limit. Its percentage is derived only from a finite positive known limit; unlimited, missing or zero denominators do not imply free headroom. Credits are not dollars.
- Unknown/invalid values are `null`, not zero. Zero usage is valid; overages remain above 100%. Successful providers are retained when another fails.
- Only known public labels survive; trusted native plan/app scopes use fixed labels and groups. Other labels become **`Quota window`** with no inferred scope; raw model/account IDs, credentials, headers, fingerprints, notes, metrics and error bodies are omitted. A generic window cannot establish a particular model's or the whole account's exhaustion. [^5][^10]

Auth identity is rechecked before publishing. An account/credential change discards the observation. Pi may refresh OAuth while resolving auth; therefore read-only refers to quota operations, not a guarantee that the credential store remains untouched. Cancelling or timing out stops waiting and quota HTTP work; Pi's underlying auth refresh may finish later, but no late quota query or result is published. [^8]

## Codex reset signal

`quota_status({compact: true, resetSignals: true})` can include a redacted,
optional top-level `codexReset` observation: status, deadline, public post ID,
check time, announcement validity cutoff and `eligible`. It is not account quota or proof of a reset. Only a
fresh matching dated global announcement from both trackers can qualify the
short-lived equal-fit weekly pace tie-break; all subscription quota checks still
come from the normal fresh native snapshot. Details and source limitations are
in [Codex reset signals](pi-codex-reset-signals.md). No raw tracker text or
personal quota values are sent to either tracker. Observations, when available,
are appended locally with only the documented non-quota fields.

## Anthropic Console balances and grants

`anthropic-api` uses **`codexbar-console-web`**, not an Admin cost API or a Pi-local spend estimate. The optional dependency is the installed `codexbar` executable on `PATH` (qualified here with **0.78.0**), invoked without a shell using fixed arguments:

```sh
codexbar usage --provider claudeplatform --source web --json
```

CodexBar uses the user's signed-in Console browser session. The extension does not read browser cookies itself, provision credentials, use an Admin key, or fall back to another account or spend source. CodexBar tries API organizations in the browser session's listed order and uses the first with readable billing; this is not necessarily the organization selected in the Console UI or used by Pi's inference key. Independently verify the intended organization before using the numbers for spending decisions; the model-facing projection deliberately omits organization identity. This is an **undocumented/private endpoint** behind a third-party CLI, not a stable official grants API. Missing CLI returns `dependency-unavailable`; recognized login failures return `auth-expired`; malformed responses return `query-failed`, never invented zero balances.

The parser reads `usage.providerCost.balance`, sibling `usage.details` sections and their `rows`, plus selected grants in primary/secondary lane descriptions. Only validated numeric USD amounts and normalized grant expiry dates survive. Each grant has a fixed `Prepaid grant` label, `grantUsd`, `remainingUsd`, and `expiresAt` (UTC date or null if unknown). `monthSpendUsd` comes from `This month (UTC)` (null if CodexBar explicitly reports spend unavailable). Same-year expiry labels omit the year; normalization uses the capture time's UTC year, matching CodexBar formatting. Organization identifiers, arbitrary labels, raw responses, credentials and errors are omitted. Total balance and displayed grant balances are independent reported values: rounding may differ by a cent, so the tool does not sum grants into the total, allocate spend across grants or infer absent tranches/renewals. Retrieval time is not a guarantee of upstream freshness.

A user-authorized read-only CodexBar smoke test confirmed that this host can retrieve live Console balance, grants and UTC month spend without an Admin key. Those point-in-time values are not embedded in managed source. Monthly credits are applied before purchased credits and expire each billing cycle; an absent monthly grant does not prove its next renewal amount or date. The existing Pi-local ledger is consulted only for an explicit exhausted-credit refusal, returned as `piLocalRefusal`; it never supplies a fresh balance or percentage. A refusal may be historical and does not override later verified replenishment without reconciliation.

The coordinator sends Claude worker calls to the API first while the fresh balance is above the $20 reserve and today's spend is below the daily budget (the drop in Console balance since yesterday's last reading or today's first one, kept in `~/.pi/agent/anthropic-api-day.json`, or the Pi-local estimate if higher), as described in the routing reference; the compact view prints the recommendation. No separate monthly cap is required. Missing, stale or unverified Console evidence holds API work; subscription routes remain available. The collector performs read-only quota operations, not inference, top-ups or mutations.

The separate subscription collector maps a verified HTTP 401 to `auth-expired` (authentication rejected, not proof of the exact expiry cause). Other HTTP failures remain `query-failed`; generic failures do not establish exhaustion.

Sources: [CodexBar Claude platform collector and session requirements](https://github.com/steipete/CodexBar/blob/main/docs/claudeplatform.md), [collector source](https://github.com/steipete/CodexBar/blob/main/Sources/CodexBarCore/Resources/Plugins/claudeplatform.ts), and [official prepaid-credit semantics](https://platform.claude.com/docs/en/manage-claude/usage-cost-api). CodexBar's moving upstream contract must be requalified if its JSON or Console endpoint changes.

## ChatGPT credit counts through CodexBar

The tool also returns a separate top-level **`codexbarCredits`** observation, leaving the six provider quota observations unchanged. It runs the installed CodexBar **0.87.0** with a fixed, explicit OAuth source (never `auto`, web or a Codex CLI fallback):

```sh
codexbar usage --provider codex --source oauth --status --json
```

The collector uses the same bounded child-process pattern as the Console collector: no shell, 64 KiB output cap, full-operation deadline and cancellation. It starts alongside the other collectors, within the existing 15-second tool deadline. It does not read cookies or Pi/OpenAI credentials itself, purchase credits, redeem reset credits, or invoke inference. CodexBar handles OAuth; no browser login is required.

Only a single `codex` entry with `source: oauth`, `credits.balanceReadSucceeded: true`, a finite nonnegative numeric `credits.remaining`, and boolean `credits.balanceIsWorkspace` is accepted. `remainingCredits` preserves fractional **credit counts**, not API USD, percentages, reset-credit inventory or a capacity estimate. Neither `usage.providerCost` nor dashboard fallback values are used. Zero is valid. The projection includes its own `source: codexbar-codex-oauth`, retrieval `capturedAt` (Unix milliseconds), `status`, `reason`, and `balanceIsWorkspace`. Missing CLI, malformed/missing balance, errors, timeout and cancellation produce unavailable/null values, never invented zero. Account identifiers, credit events, purchase URLs, credentials and raw errors never enter the result. The schema makes the additive field optional for older snapshots; default calls always return an observation.

**Account and permission boundary:** this is the balance for **CodexBar's selected Codex OAuth account**, not an independently verified match to Pi's native OpenAI account/workspace. `balanceIsWorkspace: true` denotes a workspace pool, not a personal balance or member spending allowance. Independently verify account/workspace agreement before using either kind of balance for routing. It does not establish per-app permissions, app caps, spend authorization or an API-dollar budget. Native OpenAI inference auth, companion subscription telemetry and the coordinator's existing user-authorized ChatGPT credit rollover exception are unchanged. Missing credit telemetry is not proof of exhaustion.

OpenAI's [third-party app usage guide](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) describes opt-in credit use after included usage, while its [personal flexible-credit guide](https://help.openai.com/en/articles/12642688-using-credits-for-flexible-usage-in-chatgpt-personal-plans) describes credit balances in ChatGPT/Codex usage settings. These official pages were found through source-linked search; direct fetching returned HTTP 403 during this investigation, so this is **not independent proof that the observed CodexBar session is Pi's shared wallet**. [CodexBar's versioned source documentation](https://github.com/steipete/CodexBar/blob/v0.87.0/docs/codex.md) describes the OAuth source. Its private endpoint/JSON contract can change and requires requalification after changes.

A bounded, read-only host probe succeeded with `source: oauth`, numeric `credits.remaining`, `balanceReadSucceeded: true`, and `balanceIsWorkspace: false`, without printing identities. The web source required a separate login even when the app displayed credits. Live amounts are intentionally not embedded in managed source. The read-only query performs no inference or purchases.

The same response supplies CodexBar windows, expected usage and exhaustion forecasts at observation time, exact-confidence indication, service incident indicator, and separate reset-credit inventory and next expiry. Compare durations and reset times against native observations; do not combine them or assume the accounts match. Null fields mean unknown. When native Go is unavailable (except identity changes), `codexbarGo` reports a separate `opencodego --source web` observation, never a Zen wallet. Missing fallback data is null.

Focused credential-free checks:

```sh
node home/private_dot_pi/private_agent/private_extensions/quota-status/credits.test.mjs
```

## Keeping CodexBar connected

In CodexBar 0.87.0, enable **Settings → Notifications → Credential expiry** and allow CodexBar notifications in macOS. [Credential alerts](https://github.com/steipete/CodexBar/blob/v0.87.0/docs/credential-notifications.md) are off by default and depend on the app fetching the affected account. A CLI-only check does not trigger an app alert. Interactive Pi separately warns once when a quota check detects a lost login, then re-arms after recovery. Pi does not monitor connections in the background.

| If this fails | What to check | Verify just this connection in Pi |
| --- | --- | --- |
| Codex credits | In **Settings → Providers → Codex**, leave **Quota usage source** on Auto if it works. Pi explicitly requests OAuth regardless of that picker. Check the selected [Codex OAuth account](https://github.com/steipete/CodexBar/blob/v0.87.0/docs/codex.md) in CodexBar and reconnect it if prompted. The web dashboard can be logged out while OAuth still works. | `quota_status({providers: ["codexbarCredits"], refresh: true, compact: true})` |
| Anthropic API balance | Sign in to [Claude Console](https://platform.claude.com) in the browser CodexBar uses, then use **Settings → Providers → Claude Platform → Cookie source → Refresh**. A Claude subscription login is separate. | `quota_status({providers: ["anthropic-api"], refresh: true, compact: true})` |

For browser import, use an explicit refresh to surface any [Keychain prompt](https://github.com/steipete/CodexBar/blob/v0.87.0/docs/keychain-prompts.md). Prefer the normal browser integration over copying session cookies. [Console sessions](https://github.com/steipete/CodexBar/blob/v0.87.0/docs/claudeplatform.md) can still expire and require human sign-in.

Pi retries `network-failed` and `rate-limited` balance queries with exponential backoff (up to three attempts within the original deadline). It does not retry `auth-expired` failures. On a temporary outage, `staleLastSuccess` can show a timestamped historical balance for up to six hours in memory. The current result stays unavailable. History is not proof of account continuity or spending capacity and is discarded on detected login loss. Never treat a failed query as a zero balance.

## Enable it (commands not executed)

Preview and apply the native routing, fallback, extension, coordinator and unpinned roles without running setup scripts:

```sh
chezmoi diff --recursive ~/.pi/agent/settings.json ~/.pi/agent/model-fallback/config.json \
  ~/.pi/agent/extensions/quota-status ~/.pi/agent/docs ~/.pi/agent/agents
chezmoi apply --recursive --exclude scripts ~/.pi/agent/settings.json ~/.pi/agent/model-fallback/config.json \
  ~/.pi/agent/extensions/quota-status ~/.pi/agent/docs ~/.pi/agent/agents
# Restart Pi, then ask the coordinator to call quota_status.
```

The tool explicitly resolves the user's global Pi npm installation using Pi's
agent directory. It loads the shipped **`@narumitw/pi-usage/dist/index.ts`**
helpers, not a sibling extension's undeclared dependency or private UI cache.
The installed addon must be the qualified **0.66.0** release. The loader pins this exact version; every new release must be re-verified against the auth, identity and bucket contract before it is accepted. 0.66.0 matches only credentials in Pi's own auth store (no candidate reader), so credentials offered by other extensions fail closed as `auth-failed`. A missing,
unqualified or unusable helper returns `dependency-unavailable` for OpenAI,
Copilot and Go, not invented quota. Claude remains independent; Zen remains
explicitly unsupported. No `npm install` is needed in the quota-status folder, and no
`settings.json` package entry is needed for the local tool: Pi discovers its
extension folder. [^2][^3][^5][^9]

The user already installed the addon. On another machine, install the qualified
release once before loading this tool (command not executed here):

```sh
pi install npm:@narumitw/pi-usage@0.66.0
```

The same installation supplies the human `/usage` menu/footer. Its UI/cache are
not automatically model-visible, and the tool performs fresh independent
queries without consuming that cache. Pi resolves its SDK at runtime; the
repository has no dependency installation or development-link setup. See
[credential-free tests](../README.md#testing-pi-extensions) for verification.

## Native OpenAI quota authentication and provenance

The user retains Pi's legacy OAuth login **for quota reporting only**. Native
`openai` remains the inference provider. Narumitw **0.66.0** first validates the
native login, then uses the independently validated legacy credential for its
experimental ChatGPT usage endpoints. Both logins must use the same ChatGPT
account/workspace. The native token is never forwarded to those backend routes;
registration matching is not independent proof of shared identity. [Native usage contract](https://github.com/narumiruna/pi-extensions/tree/main/packages/pi-usage#chatgpt-companion-usage)

The bridge queries the native `openai` adapter and reports numerical windows
only for allowlisted subscription data, with explicit
**`openai-chatgpt-companion-experimental`** provenance. Plan and app scopes remain
separate. App allowance metrics are caps and are omitted, not interpreted as
consumed/remaining quota; absent percentage fields stay unknown. The addon UI
hides app percentages, while its typed helper retains validated backend values;
any app values reported here remain explicitly experimental, not live-qualified. Auth-only reports
have source **`openai-chatgpt-auth`**, no windows, and `unknown`/`no-quota-data`.
Missing, invalid or mismatched credentials never imply zero use or exhaustion.

The native and companion auth fingerprint is revalidated before each request
and before publication, within the full-operation deadline. A generic or app
window does not establish whole-plan exhaustion. No live same-account, quota,
app-cap or reset-window agreement is claimed. Logging out of the retained
credential removes numerical reporting, not native inference.

## Why Claude is absent from `/usage`

Installed Narumitw **0.66.0** has no Anthropic adapter. Its menu and footer
therefore do not display Claude usage, even when Pi's Claude OAuth login works.
The tool's local Claude collector serves **`quota_status`**, not the
third-party menu. It reuses native Pi-resolved OAuth, checks official origins,
revalidates the token identity, and reads the same undocumented usage endpoint.
No extra usage addon or copied OAuth credentials are added. The separate CodexBar Console collector described above is not the OAuth subscription collector.
After the user applied and reloaded the tool, live calls returned fresh Claude
observations. Dashboard/account agreement remains unverified; later managed
source updates still require applying the extension and reloading it.

## Coverage and limits

The tool reuses three installed Narumitw collectors and retains the local Claude collector. Native OpenAI uses the helper's experimental read-only ChatGPT usage routes; Anthropic uses the **undocumented** `api.anthropic.com/api/oauth/usage`; Copilot uses `api.github.com/copilot_internal/user` with the matching stored original GitHub OAuth credential; OpenCode Go uses its official gateway's `/usage` endpoint. Narumitw verifies matching runtime/stored credentials and official origins for its collectors. The local Claude collector uses only native Pi-resolved auth, validates official origins, and rechecks identity before publication. Zen is not queried. A working inference login does not guarantee that a quota endpoint accepts it; failures remain unavailable rather than prompting automatic credential copying or re-login. [^8]

**This tool has no `opencode` balance collector**, even though Haiku is registered there. The [official Go usage handler](https://github.com/anomalyco/opencode/blob/dev/packages/console/app/src/routes/zen/go/v1/usage.ts) returns subscription windows, not Zen wallet balance; [the requested balance API remains an open issue](https://github.com/anomalyco/opencode/issues/44189). Model availability, Go entitlement and Zen credits are separate. OpenRouter is outside this tool's requested coverage.

Report only the endpoint's actual buckets: the user's Team plan label does not prove workspace-wide scope or entitlement. Percent consumed is not a remaining-message count. Provider data may lag and usage can change after capture; a reset timestamp is not guaranteed renewed capacity. Quota lookup failures do not establish inference failure or allowance exhaustion.

## Verification

```sh
node scripts/test-pi-quota-status.mjs
node scripts/test-pi-quota-status.mjs --runtime \
  /opt/homebrew/Cellar/pi-coding-agent/1.3.0/libexec/lib/node_modules/@earendil-works/pi-coding-agent
```

Replace the example host path with your installed Pi package directory; the test prints its manifest version, which need not match the directory name.

The first command runs credential-free fixture checks. The opt-in runtime check uses a disposable directory to check Pi folder discovery/Jiti imports and schemas, and invokes shipped Narumitw helpers with fake credentials and mocked HTTP. It does not read real auth or contact inference/quota endpoints. Console fixtures cover the observed JSON nesting, decimal USD validation, grant expiry and unknown expiry, redaction, missing CLI, malformed output, cancellation, deadlines and no inferred grant balances. Console fixtures inject a command runner. The installed-runtime check uses a disposable PATH for both a missing-executable check and a fake CodexBar success/argv check; neither accesses the real Console session. Tests cover native companion/auth-only provenance, plan/app scopes, cap omission, request-boundary identity guards, no-lookup behavior for unsupported Zen, missing dependencies, mixed success/failure, unknown/zero/overage values, reset units, hostile labels/errors, identity changes, deadlines and cancellation. Separately,
after user deployment/reload, live calls returned fresh OpenAI, Claude, Copilot
and Go observations with Zen unsupported. These confirm endpoint responses,
not dashboard/account/app agreement, per-model debit or reset replenishment.

## Primary sources

[^1]: Installed `@narumitw/pi-usage@0.66.0` package manifest, [versioned registry metadata](https://registry.npmjs.org/@narumitw%2fpi-usage/0.66.0), and [published artifact](https://registry.npmjs.org/@narumitw/pi-usage/-/pi-usage-0.66.0.tgz). Source repository: [narumiruna/pi-extensions](https://github.com/narumiruna/pi-extensions/tree/main/packages/pi-usage); `main` is not the versioned authority.
[^2]: Installed Pi SDK (its manifest version can differ from the Homebrew directory name): `docs/extensions.md`, `dist/core/extensions/types.d.ts`, `dist/core/model-registry.d.ts`, `dist/core/auth-storage.d.ts`, and `dist/index.d.ts`. [Upstream extension reference](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md) is a moving reference, not the installed-version authority.
[^3]: Installed Pi `docs/packages.md`: host-provided dependencies and isolated package module roots; `docs/environment-variables.md`: `PI_PACKAGE_DIR` and `PI_CODING_AGENT_DIR` overrides. [Upstream packages reference](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/packages.md).
[^4]: Installed Narumitw **0.66.0** `src/usage.ts`: addon commands, lifecycle and UI/cache; entrypoint declaration in its package manifest.
[^5]: Installed Narumitw **0.66.0** `src/index.ts` and `src/core.ts`: named helper exports, fingerprinting, redaction and deadlines.
[^8]: Installed Narumitw **0.66.0** `src/query.ts`, `src/usage-helpers.ts` and `src/providers/{openai-chatgpt,openai-companion-usage,github-copilot,opencode-zen}.ts`: adapters, official origins, auth matching and collectors.
[^9]: Installed Narumitw **0.66.0** `dist/index.ts`, from the published artifact in [^1], loaded by the actual Pi Jiti test with fake credentials/HTTP.
[^10]: Local Claude normalization derives from the [original 0.53.1 helper source][Original-helper-source]; its retained MIT notice covers reused source. Installed Narumitw **0.66.0** `src/types.ts` and provider normalizers: report/bucket fields and native units.

## Existing options checked — 2026-10-08

**Historical candidate check; current integration uses the user-installed Narumitw 0.66.0 helpers.** Keep the model-facing bridge, not new collectors. Existing extensions do the fetching, but none of the releases checked below supplies the required fresh, account-matched, model-callable quota snapshot across Codex, Anthropic, Copilot and OpenCode Go/Zen. This is a bounded candidate check, not a claim that no such extension exists anywhere. Search results advertising “usage”, “chat report” or “warnings” were checked against actual entrypoints, tool/context registration and published npm artifacts.

| Candidate / published version | Actual model visibility and replacement gap |
| --- | --- |
| Previous helper fork **0.53.1** | At the check date, registry latest was 0.53.1 (published Oct 5): no release delta in that package. Existing source inspection found `/usage`/UI, not a registered quota tool or quota-context injection. The original helper integration used this release; it is now superseded by Narumitw reuse. Its addon alone does not replace the model tool. [^11] |
| `@pi-plugins/usage` **0.7.1** (Sep 14) | `/usage` calls `appendEntry`, with a custom entry renderer and widget. The README explicitly says its transcript report **is not sent to the model**; published bundle exports only the default extension. Supports Claude/Codex/GLM, not Copilot/Go/Zen. Its report includes account email/plan, so forwarding it wholesale would also violate our output boundary. [^12] |
| `@yasuhito/pi-usage` **0.1.1** (Sep 25) | `src/register.ts` gates operation on TUI mode and calls `ui.setStatus`; response/activity hooks update the display, not model context. Codex/Claude/OpenRouter only. Claude acquisition requires Linux/private `XDG_RUNTIME_DIR`, explicitly unavailable on this macOS host. Strong documented origin/schema protections do not fix these functional gaps. [^13] |
| `@specode/pi-subscription-usage` **1.3.1** (Sep 30) | Best existing **structured seam**: `subscription-usage/status/v1` events contain provider, capture time and numeric windows. However `src/usage.ts` emits to Pi's extension event bus; this is neither `registerTool` nor model context. It tracks the selected provider, with automatic refresh/cache; an event listener alone cannot guarantee a fresh all-provider tool call. Codex/OpenAI/Go/Grok/Kimi, not Anthropic/Copilot/Zen. Would still need a bridge, freshness/unknown semantics and broader collectors; full addon also includes confirmed reset-credit redemption, unlike our read-only tool. [^14] |
| `@kaishin/pi-usage` **2.3.0** (Oct 7; newly found) | Six UI/settings/status/warning entrypoints, **no quota tool/context snapshot**. `src/lib/quotas.ts` exports `fetchProviderQuotas({force, signal})` for Codex/Anthropic/Copilot/Go, but not Zen. A migration still needs our registration, safe projection and identity guarantees. Safety changes are material: cache keyed only by provider; auth adapter reads stored Pi auth separately from resolved auth; Codex account-ID fallback reads `.codex/auth.json`, Copilot fallback invokes `gh auth token`, Go searches external OpenCode config/auth. Do not reuse unfiltered results or silently mix these accounts. [^15] |
| `@mtrojnar/pi-usage` **0.2.0** (Sep 7; newly found) | `/usage` and UI, no quota tool. Copilot and generic subscription checks can **POST inference probes** (“Reply with exactly: ok”); Go skips its probe only when dashboard quota succeeds. Zen availability probes are not a balance/quota snapshot. Declared Pi peer range is `>=0.85.0 <1`, excluding native SDK **1.1.0**. Not a safe drop-in under the no-inference/no-spend requirement. [^16] |
| `pi-go-bars` **0.4.0** (newly found) | `setFooter` plus `/gobars`/setup commands, not a quota tool. Go API parsing helpers exist; optional Zen billing uses workspace/browser-cookie scraping, not Pi's inference login. Requires extra sensitive credentials and a model-facing wrapper; no Codex/Anthropic/Copilot coverage. [^17] |

**Integration cost:** replacing the bridge with any checked UI addon saves no model-interface work. Specode's event contract reduces formatting work only for a selected-provider cached observation; Kaishin's wider fetch helpers increase account-safety work. That check supports retaining the safe helper bridge to **Copilot and `opencode-go`**, with separate credential/identity and fixture checks; it does not justify rebuilding their collectors. Keep **`opencode`/Zen explicitly unsupported/unknown**, rather than treating Go entitlement, model availability or a browser billing scrape as equivalent quota.

Most candidates declare wildcard host peers, which permits SDK 1.1.0 installation but does **not** prove runtime compatibility; Kaishin/Yasuhito development manifests still target 0.85.1. No candidate runtime was loaded/tested during that historical research pass. No auth was read, packages installed/applied, external Codex/Claude CLI invoked, or quota/inference/reset requests made. Research downloaded only public registry/source artifacts.

[^11]: Historical [helper source][Original-helper-source] and public registry metadata were checked at the stated date, not repeatedly audited. This is provenance, not an active dependency.

[Original-helper-source]: https://github.com/janvitos/pi-usage/tree/v0.53.1
[^12]: [0.7.1 npm manifest](https://registry.npmjs.org/@pi-plugins%2fusage/0.7.1), [published bundle/README](https://registry.npmjs.org/@pi-plugins/usage/-/usage-0.7.1.tgz) (inspected), [repository entrypoint](https://github.com/k3dom/pi-plugins/blob/4cff3b03a0a97e56f724818aaeceee73bcb07c07/plugins/usage/src/index.ts).
[^13]: [0.1.1 npm manifest](https://registry.npmjs.org/@yasuhito%2fpi-usage/0.1.1), [published source](https://registry.npmjs.org/@yasuhito/pi-usage/-/pi-usage-0.1.1.tgz), [register hooks](https://github.com/yasuhito/pi-usage/blob/04d2c0510fd900f6b31b504d5352360002dd487a/src/register.ts), [platform/security limits](https://github.com/yasuhito/pi-usage/blob/04d2c0510fd900f6b31b504d5352360002dd487a/README.md).
[^14]: [1.3.1 npm manifest](https://registry.npmjs.org/@specode%2fpi-subscription-usage/1.3.1), [status contract](https://github.com/specode/pi-subscription-usage/blob/1015f9f419dfef9ac27c9845ec2318394928fa38/src/status.ts), [event publishing, refresh and command](https://github.com/specode/pi-subscription-usage/blob/1015f9f419dfef9ac27c9845ec2318394928fa38/src/usage.ts), [supported providers/security](https://github.com/specode/pi-subscription-usage/blob/1015f9f419dfef9ac27c9845ec2318394928fa38/README.md).
[^15]: [2.3.0 entrypoints/host peers](https://github.com/kaishin/pi-usage/blob/f9aedd945e281a925fbecc350f1f04952e6633ca/package.json), [helpers/cache](https://github.com/kaishin/pi-usage/blob/f9aedd945e281a925fbecc350f1f04952e6633ca/src/lib/quotas.ts), [auth adapter](https://github.com/kaishin/pi-usage/blob/f9aedd945e281a925fbecc350f1f04952e6633ca/src/lib/auth.ts), [credential fallbacks/fetchers](https://github.com/kaishin/pi-usage/blob/f9aedd945e281a925fbecc350f1f04952e6633ca/src/providers/fetch.ts), [Go config search](https://github.com/kaishin/pi-usage/blob/f9aedd945e281a925fbecc350f1f04952e6633ca/src/providers/opencode-go-config.ts). The core's `sendMessage` is a migration notice, not quota; quota warnings call `ui.notify`.
[^16]: [0.2.0 manifest](https://registry.npmjs.org/@mtrojnar%2fpi-usage/0.2.0), [UI entrypoint](https://github.com/mtrojnar/pi-usage/blob/bab49aed024f76b60877bc08f6854a8ffcb6d4b1/index.ts), [Copilot inference probe](https://github.com/mtrojnar/pi-usage/blob/bab49aed024f76b60877bc08f6854a8ffcb6d4b1/src/copilot.ts), [generic probe](https://github.com/mtrojnar/pi-usage/blob/bab49aed024f76b60877bc08f6854a8ffcb6d4b1/src/subscription-probe.ts), [Go probe fallback](https://github.com/mtrojnar/pi-usage/blob/bab49aed024f76b60877bc08f6854a8ffcb6d4b1/src/opencode-go.ts).
[^17]: [0.4.0 source manifest](https://github.com/donrami/pi-go-bars/blob/e089664e8579b801f0f465c7861c0b1f60fdf8ea/package.json), [footer/commands](https://github.com/donrami/pi-go-bars/blob/e089664e8579b801f0f465c7861c0b1f60fdf8ea/extensions/pi-go-bars/index.ts), [Go/Zen auth and exported utilities](https://github.com/donrami/pi-go-bars/blob/e089664e8579b801f0f465c7861c0b1f60fdf8ea/README.md).
