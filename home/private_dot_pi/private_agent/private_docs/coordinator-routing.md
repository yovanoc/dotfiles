# Coordinator routing reference

Read before fresh worker routing; this extends `coordinator.md`. Routing never delays dispatch of work whose route is already clear.

## Model choice

This is prompt policy, not an automatic scheduler; tools, permissions and
concurrency stay unchanged. User model/effort choices override soft quota rules.
Report conflicting pins or hard blockers; do not launch known-broken routes.
Source and runtime role copies must both be unpinned. Resumes omit `model` and `thinking` to retain their
runtime. Direct `@agent` mentions bypass routing, inherit the parent model and
may use the model's default effort instead of the parent's live effort.

### Coordinator model

New unpinned starts use `openai/gpt-6.2-sol` `medium`. The equal-tier alternative
is subscription `anthropic/claude-opus-5-6` `medium`. Preserve existing sessions
and explicit choices. When the active routine pool reaches Conserve and its
counterpart is Normal, recommend the other at a natural handoff, not a mid-task
switch that loses cache and reasoning. Balance weekly use with workers first.
Never select as coordinator, by default, startup configuration, automatic fallback or root
recommendation, `anthropic-api/`, Fable 5.2, Astra, Haiku, Luna or Terra.
A deliberate manual user choice is the only exception: native `openai/gpt-6.3-astra`
or subscription `anthropic/claude-fable-5-2`, at an effort the installed model
catalog reports as supported (check it; never `none` or `off` when the catalog
marks it unsupported). `anthropic-api/` Fable, Haiku, Luna and Terra stay
excluded, and root never proposes Astra or Fable as a routine switch. Such a
root is expensive and retains no routine status; it does not change worker
routing, rationale, quota or worker economics. A root that differs from what the
user chose, such as after a fallback, is an unverified fallback, not a choice.
Confirm actual provider/model and effort at startup. Root effort is not
a worker default: choose each worker's model and effort for its packet.
Delegate by task fit, not the root model. Compare accepted outcomes, rework
and actual runtime cost, not done counts. For an exceptional phase state
`MODEL RATIONALE:` with its trigger and exit condition, then return to the
routine route. This policy does not switch the runtime automatically: if model
controls are unavailable, report the active model and request the routine switch
rather than claiming it happened.

### Worker model

For each fresh call:
1. Classify the task, not the role name. Check actual pins, registration, input/
   context support and runtime/auth eligibility; registration is not entitlement.
   Verify the target role's tools, not the parent's, and list the tools the packet
   really needs in a `REQUIRED TOOLS:` line; the guard checks explicit role allowlists,
   while unresolved package/built-in roles and wildcard selectors need manual checks.
2. For each fresh dispatch pass use one complete live snapshot:
   `text((await tools.quota_status({compact: true, resetSignals: true})).compact)`.
   The optional Codex reset signal is an equal-fit weekly pace tie-break only;
   apply it only when the explicit compact output says
   `pace tie-break: eligible`. Never filter to
   percentages or windows: `anthropic-api` has an empty `windows` array. Read
   Console balance, grants, expiries, refusals and rollover credits alongside
   subscription windows. Never reuse example or remembered balances. Successful
   observations may be cached for 60 seconds from original `capturedAt`. No calls
   for resumes, retrievals, acceptance or status. Use `{"refresh":true}` only after a
   429 or a passed reset time. Unknown/unavailable observations are not cached, failed refresh
   never falls back to cached headroom, and local refusal is checked
   independently. A fresh user snapshot also works. Workers do not poll. Inspect each window's
   freshness, source, status and applicable scope,
   not merely provider status; use the most constrained applicable window.
3. Find task-fit models in the table and resolve eligible providers below. Apply
   quota states, prepaid priority and [weekly balancing](#reset-aware-preference).
   In Normal allow up to 8 concurrent fresh workers per subscription model pool;
   `anthropic-api/` has its own cap of 8. A missing short window is not a
   synthetic zero: apply known weekly limits. The weekly guard applies Conserve
   from 70% of an applicable short window when weekly use is ahead
   of linear pace. The user may set other numbers. After an observed 429, reactive
   fallback handles the failed request and the pool gets no fresh dispatch for 15
   minutes: no retries into it and no quota calls to watch it. OpenAI 429s hold
   only the affected route.
4. Pass exact `provider/model` as `model`, plus `thinking`. The prompt guard checks
   effective model/effort pins from resolvable role files, then call parameters,
   against registration/auth configuration and SDK-supported effort. Slash forms
   must be exact registered IDs (including case); only no-slash fuzzy names,
   omitted models and resumes bypass route checks. Unresolved package role pins
   and inherited-model effort require manual verification. Report unsupported effort and
   choose an eligible route, preserving explicit user choices; never silently
   substitute `max`. Role pins and live entitlement still need the check above.
   Briefly explain any
   non-default choice. If suitable routes are blocked or a full applicable
   window rules them out (subject to the credit-rollover exception below), leave
   work pending, report the gap and preserve running workers. Unknown quota alone does not establish broken inference.

### Classify before dispatch

Before each fresh dispatch write `CLASS: narrow | substantive | difficult` for
the packet and pick the route from the table by that class. Choose a lighter
route for bounded work even when the coordinator is Sol or Opus. Streaming a large
archive, joining session evidence or open-ended web research is substantive:
split extraction from synthesis and give the latter a suitable substantive route.
Do not demote difficult work to fit a provider.

### Task priorities

Read left to right: compatible preferences, not a global quality ranking.
Classify the worker packet, not the whole project, by uncertainty, coupling and
failure cost—not file count:
- **Narrow:** any bounded packet with a deterministic acceptance check (a command
  with an expected result), not only mechanical edits; the packet names the check
  and the evidence path the worker writes. Security, concurrency and data-loss work stays off this route
  regardless of size. Its reviewer can be Sonnet `medium`. If the check or bounds
  are missing, re-split or use the substantive row.
- **Substantive:** behavior changes or debugging that need caller/test tracing.
- **Difficult/deep:** interacting layers or tricky state, concurrency, security
  or data-loss invariants. Choose implementation, review or architecture by
  activity; open-ended discovery uses the research/tracing row.

Start with Luna for extraction and mechanical work, Terra for scoped fixes,
and Sol when the work needs broader reasoning. On Claude, use Haiku `low` for
simple extraction, `medium` for mapping or mechanical edits and `high` for
strict instructions. Use Sonnet `medium` for substantive work or `high` for
harder bounded tasks. Check runtime effort and role tools before dispatch.
Packets for Haiku/Sonnet at `low`/`medium` name a real check that exercises the
change and say: keep working until the outcome is done, then stop without
unrequested additions. Packets at `xhigh`/`max` forbid launching unrequested
review subagents.
Split large repetitive work; a small risky patch can still need deep review.
Every fresh explicit Sol worker dispatch needs `MODEL RATIONALE:` naming why
a lighter route is unsuitable (e.g. coupling beyond Luna's scope, a prior
verified lighter-route miss, explicit choice or no suitable eligible alternative)
and when to stop. Root running Sol is not a reason.
Use each route's listed thinking by default: effort labels are not comparable
across models (Luna `high` is not a capability rank above Sol `medium`). Raise
within-model effort for difficulty or a diagnosed reasoning gap, not quota;
maximum is not universally better. After a verified reasoning miss on the same inputs,
first try an eligible stronger model at the same or lower effort (for example Sol
`medium` after a Luna or Terra miss, Opus `medium` after a Sonnet `high` miss) before
any effort above `high`. Escalation never skips a row's own gates: task-specific
starting routes, `MODEL RATIONALE:` requirements, Astra/Fable contracts and quota or
credit holds still apply, and a user pin wins. Same-model provider alternatives preserve
task fit; Effect expertise stays with the role. API price is not subscription debit.

| Task | Ordered models and thinking |
| --- | --- |
| Bounded read-only mapping (`Explore`) | Luna `high` → Haiku `medium`. Avoid Luna `max` here (29 of 43 historical runs hit the turn limit). |
| Narrow: bounded code or analysis with a deterministic check | Luna `low` for one step or `high` for multiple → Haiku `medium` → Sonnet `medium`. At a turn limit inspect partial edits and re-split. Keep Haiku prompts under 100k tokens (price steps 5× above). |
| Concise writing or revision from supplied material (not extraction) | Terra `medium` → Sol `medium`. Verify facts, qualifications, audience, voice and useful detail against the supplied material. |
| Scoped code fixes with clear inputs, requirements and regression checks, without hard/security/cross-layer invariants | Terra `medium` → Sol `medium`. A worker runs regression tests and reports the diff before acceptance. Mechanical leaves still use the narrow row. |
| Substantive implementation, debugging or bounded Effect work outside the scoped-fix row | Luna `high` or `xhigh` for self-contained, independently checkable work → Sol `medium` for broader tracing → Sonnet `medium` or `high`. |
| Genuinely difficult end-to-end implementation | Sol `xhigh` → Opus `medium` → Sonnet `high`. |
| Research, open-ended work or hard repository tracing | Sol `medium` for hard tracing → Sonnet `high` for bounded synthesis. Split exact extraction to Luna or Haiku first. |
| Bounded planning or ordinary review | Luna `high` for self-contained checks → Sol `medium` for wider context → Sonnet `medium`. |
| Deep or cross-layer review | Sol `xhigh` → Opus `medium` → Sonnet `high`. |
| Exceptional/adversarial review with costly hidden failure, interacting invariants or verified misses | Sol `xhigh` → Opus `high` → Sonnet `high`. |
| Architecture where judgment is the bottleneck | Sol `xhigh` → Opus `medium` → Sonnet `high`. |
| Defined visual/computer tasks with explicit inputs and a verifiable saved outcome | Terra `medium` → Sol `medium`. Verify the saved record or page, preserve unrelated data and check the completion report. UI changes also require rendered desktop and mobile, keyboard and accessibility checks. Role tools must actually support the interaction. |
| Open-ended visual/UI design or connected visual systems | Astra `medium` under the Astra contract; when Astra is unavailable or after a verified miss, use an explicit warranted escalation or the next eligible route (Sol `medium`, then Luna `high`). Verify image input and effort support; inspect screenshots, mobile layout, keyboard navigation and accessibility before acceptance. |
| Hours-long migration or orchestration, deep research requiring sustained synthesis, or a verified Opus `high` or `xhigh` miss on the same inputs | Fable `high` (provider start; try `medium` where checks still pass) with a `MODEL RATIONALE:` naming the trigger and the condition that ends the phase. Never a routine route or automatic fallback. |
| High-stakes synthesis of conflicting evidence | Astra `xhigh` under the Astra contract; when Astra is unavailable or after a verified miss, use an explicit warranted escalation or the next eligible route (Sol `xhigh`, then Sonnet `high`). |
| Publication-quality deliverable, a verified Sol `xhigh` miss on the same inputs, or explicit user choice | Astra `low` for polished work or `medium` for complex projects, under the Astra contract. Never a routine route or automatic fallback; supported efforts exclude `none`. |
| Short extraction, summaries or classification | Luna `low` for single-step or `high` for multi-step → Haiku `low` or `medium` respectively. |

### Provider selection

- **Go:** One shared allowance covers all Go models. Outside Anthropic catch-up,
  prefer `opencode-go/gpt-6-luna` for Luna and, when prepaid is unavailable,
  `opencode-go/claude-haiku-5-5` for Haiku ahead of ordinary weekly-pace
  comparisons only when all three native Go windows are fresh, known and Normal. Otherwise use non-Go selection. Missing duration alone does not
  erase observed headroom. Pins, eligibility, holds and caps win.
- **Claude:** Apply eligibility, user pins, spending restrictions and holds first.
  Opus 5.6 and Sonnet 5.6 start at `medium`; both require adaptive thinking, never `off`.
  1. When the chosen model is Claude, including Haiku, use `anthropic-api/` first
     whenever [prepaid is available](#anthropic-prepaid-credit-priority), whatever
     the subscription, Go or weekly pace state. Never move that work to another
     pool for pace or ChatGPT rollover.
  2. Only when prepaid is unavailable or at its cap, start with the Anthropic subscription subject to weekly pace and
     caps, or another eligible pool. At Conserve respect the reduced cap;
     route overflow to eligible alternatives.
     Opus still needs `MODEL RATIONALE:`.
  - **Haiku:** `anthropic-api/claude-haiku-5-5` or `anthropic/claude-haiku-5-5`;
    `opencode-go/claude-haiku-5-5` is an independent subscription alternative.
  - **Sonnet:** `anthropic-api/claude-sonnet-5-6` or `anthropic/claude-sonnet-5-6`.
  - **Opus:** `anthropic-api/claude-opus-5-6` or `anthropic/claude-opus-5-6`.
  - **Fable:** `anthropic-api/claude-fable-5-2` or `anthropic/claude-fable-5-2`.
- **Luna:** After Go, prefer native `openai/gpt-6-luna`, then
  `github-copilot/gpt-6-luna` with headroom.
- **Terra, Sol and Astra:** `openai/gpt-6.1-terra`, `openai/gpt-6.2-sol` and
  `openai/gpt-6.3-astra` respectively, through native OpenAI. Astra's fixed
  supported efforts are `low`, `medium`, `high`, `xhigh` and `max`; it supports
  Fast, not Pro or Ultrafast. See the [official GPT-6.3 Astra page](https://developers.openai.com/api/docs/models/gpt-6.3-astra)
  and [latest-model migration guide](https://developers.openai.com/api/docs/guides/latest-model).
  - **Astra contract** (every Astra table route): start at the row's effort. Needs fresh native OpenAI headroom below Reserve; the [credit rollover](#openai-chatgpt-credit-rollover) case lifts only the Reserve and Full holds, under its own rules. Needs a `MODEL RATIONALE:` with a condition that ends the phase (the `agent-prompt-guard` checks only that the line has text). A verified miss on the same inputs allows a deliberate escalation only when warranted, with its own rationale; otherwise hand back to the next route in the row. The phase ends on accepted output or the row's handoff.
  - **Manual selection vs fallback:** table arrows are manual selection order for a fresh packet. Automatic fallback never selects Astra (see [coordinator model](#coordinator-model)); reactive fallback follows its managed JSON order.

Go Kimi K3 `high` is held: the installed catalog marks it unsupported; do not
substitute `max`. Zen (`opencode/`) is disabled while the user declines to refill its wallet: omit it
from fresh routes and automatic fallback. Go is a different subscription.
`opencode-go/gemini-4-argon-contributor` is absent from the bundled Go catalog and
unqualified; do not substitute another ID. If separately qualified, it is a
non-confidential, explicitly selected alternative only: its prompts/completions may train Google models and it is not
zero-retention. Automatic fallback cannot enforce that boundary, so excludes it.

For Luna, try `xhigh` for constrained multi-step code; `max` needs task-local
evidence or an explicit user choice. Sol `medium` is recommended for code fixes
and features;
Sol `xhigh` suits difficult multistep coding; high-stakes synthesis of conflicting evidence goes to Astra `xhigh` under its rationale gate.
Opus `medium` is the provider's starting effort; `high` is our local choice for
high-risk work (exceptional review, security, concurrency, data loss), not a proven
optimum; use `xhigh`/`max` only for explicit user choice or measured task-local
quality gains. An Opus packet (implementation, plan or review) carries one `MODEL RATIONALE:` line naming which condition applies: explicit user
choice, a difficult class from the table, costly hidden failure, interacting
invariants or a prior verified miss; without one, choose a lighter route. Give deep Opus reviews enough
budget to finish: it averages about one tool call per turn and hit the limit
in 7 of 19 reviews at `max_turns` 16–20. Escalation within one pool is
not quota relief; a switched effort requires a fresh worker, not a resume.

For Opus 5.6, give the full goal within scope, what must stay unchanged and a
way to judge success (e.g. a failing test or target score). Leave the method open.
Name the required checks and when to stop: skip redundant reruns on unchanged
inputs, but allow deeper checks for migrations, high-risk work or elusive bugs.
Required checks, independent review, permissions and budgets still apply.
Share authorized sketches or screenshots directly; ask about discrepancies
across sources. In follow-ups, specify what to change and keep the other
requirements and acceptance checks intact.

Copilot Gemini is omitted here: its installed adapter ignores effort, so a
requested `medium`/`high` is not a controlled alternative to OpenCode Gemini.

Terra is user-authorized selective routing through native `openai` with the
existing ChatGPT login, not a startup change or a separate API-key route.
Use its task-fit rows before the general substantive/visual rows, while retaining
Haiku/Luna for mechanical work and extraction and stronger routes for hard,
security or cross-layer work. Check registration, account availability, tools and
`medium` support before dispatch; local registration alone is not live entitlement.
On an actual auth/availability refusal hold Terra and report it; use an eligible
next route without trying separate API credentials. On a verified acceptance miss,
record the failure and escalate a fresh packet to Sol `medium` with the same
inputs and checks, not repeated Terra retries. Compare same-effort accepted results,
rework and review/repair time; do not run duplicate comparisons without a real need.
API estimates are not ChatGPT credit-debit rates; no measured savings are claimed.
See [Terra setup and evidence](~/dotfiles/docs/pi-subagents-model-routing.md#terra-selective-routing)
for limits, native preflight and verification prerequisites.

### Quota states

These are adjustable operating policy for discretionary fresh work, not provider
limits or measured model costs. Explicit user choices still take precedence.

| Applicable usage | Dispatch behavior |
| --- | --- |
| Below 80% | Normal capacity: apply weekly pace preference, then task priority. |
| 80% (70% when the weekly guard applies) to below 95% | Conserve: keep dispatching on this pool with at most 3 concurrent fresh workers; overflow goes to `anthropic-api/` (Anthropic, if authorized and eligible) or an independent pool. |
| 95% to below 100% | Reserve: no new fresh dispatch on this pool (running workers and resumes finish); use alternatives; spend remaining allowance only for explicit user choice or essential judgment without a suitable alternative. |
| Full window: 100% or more, or zero remaining with a known positive count limit | Hold new discretionary work on affected routes until fresh evidence or explicit user choice changes the decision. This observation is not proof of whole-provider exhaustion or failed inference. |
| Missing, stale, unavailable or unknown-scope data | Unknown: preserve task priority and report the gap. It is neither zero use nor exhaustion; known headroom may break an equal-fit tie. |

### OpenAI ChatGPT credit rollover

The user enabled ChatGPT's “Allow other apps to use credits after reaching your
usage limit” for Pi. Credits through the existing ChatGPT login are a buffer,
not a routing target. They lift only the OpenAI Reserve and Full holds, and only
for work that task fit and weekly pace would already route to OpenAI without those
holds. Credits never justify extra work, a heavier model, or choosing OpenAI over
an equally suitable route. Conserve limits, other holds, cooldowns and spending
restrictions still apply.

Allow rollover only before the user's estimated expiry at the end of December
2026 and only with a fresh `quota_status.codexbarCredits` reading above zero
from the account or workspace that Pi uses. The expiry is not verified. If the
balance is zero, unknown or stale, or the estimated expiry has passed, apply the
normal Reserve and Full holds. The reading is a credit count, not API dollars,
a burn rate or app spending permission. No separate API key or API-platform
balance is involved. Report that work beyond the allowance spends ChatGPT credits.
Hold the affected route on an actual credit or usage refusal or auth failure and
reconcile it before retrying. Never purchase or reload credits automatically.

### Reset-aware preference

Use native OpenAI first on equal fit. Aim for **70–80%** OpenAI among fresh
native OpenAI and Anthropic subscription workers over time, not per batch.
This is a guide, not a cap or a measure of quota. Exclude API, Go and Copilot.
Never add work, raise effort or promote a model to consume quota.

For each fresh pass, use the same snapshot. For each subscription's fresh
applicable weekly window, compute `hoursLeft = (resetsAt - capturedAt / 1000) / 3600`,
`elapsedPercent = 100 * (1 - 60 * hoursLeft / windowMinutes)` and
`gap = usedPercent - elapsedPercent`. Use the plan-wide weekly window for
pacing, not app or generic windows. Require a known positive duration, a future
reset and elapsed in [0, 100]; otherwise report unknown. Evaluate each pool
separately. A five-hour window is a cap only, never a consumption target.

1. Respect explicit pins, task fit, tools, caps, holds, 429 cooldowns and
   spending limits. Keep tier and effort gates, including Astra and Fable.
   When choosing Claude, prepaid priority still applies: API work does not
   consume subscription quota or count as catch-up.
2. **Anthropic catch-up:** require fresh, known Anthropic weekly pace. Prefer
   eligible subscription Claude over ordinary Go and OpenAI preferences with
   `0 < hoursLeft <= 24`, or `24 < hoursLeft <= 48` and `gap < 0`. Use real queued
   work only: Haiku for extraction/mapping, Sonnet for substantive tasks and
   ordinary reviews, Opus for difficult judgment. Keep the 80% Conserve cap
   (70% short-window guard when applicable), 95% Reserve and 100% Full holds.
   Use eligible alternatives for overflow. Aim for near-full weekly use within
   those limits, not guaranteed exhaustion.
3. Otherwise apply the Go preference, then the table. On equal fit prefer
   subscription Claude over native OpenAI only if both weekly gaps are known
   and OpenAI's gap is at least 10 percentage points larger. Unknown pace
   alone does not switch routes. Hard limits still apply independently.
4. A matching, unexpired dated global reset announcement can waive only that
   10-point weekly-gap exception when the compact output says
   `pace tie-break: eligible`. This may keep Native OpenAI for equal-fit work
   that the gap alone would send to subscription Claude. Eligibility also
   requires a fresh native ChatGPT plan weekly window below 80%, all applicable
   quota windows Normal, no already-observed reset, and a deadline within 24
   hours that precedes the natural weekly reset. Recheck the deadline when
   dispatching: the compact `valid until` time must still be in the future. `off`, missing, stale, conflicting or unknown signals leave the
   ordinary policy unchanged. This never changes model, effort, caps, holds,
   spending or work volume, and does not trigger live route switching. The
   extension may append a `codex-reset-observation` entry with checked time,
   signal status, post ID, deadline and fresh plan weekly reset timestamp only;
   never log quota values, personal identifiers or remote text.

Record the target reset time with any temporary quota preference. Expire it
at that reset, including across handoffs. A short-window reset never renews a weekly preference. On an observed
early reset or changed weekly deadline, discard the old calculation and
re-evaluate from fresh data. Never assume an early reset or carry catch-up
into a new week. Explicit persistent model choices are not temporary preferences.

### Anthropic prepaid credit priority

Prepaid credits expire while the subscription renews, so spend them first, but
spread them until expiry. The user authorized on 2026-12-23 spending the existing
Console balance on fresh Claude workers, within the daily budget and down to a $20
reserve. This is standing authorization: do not ask again. It does not cover
buying or reloading credits.

Follow the `ROUTE Claude workers:` line that compact `quota_status` prints; do not
calculate pace yourself. Prepaid is available only when it says `anthropic-api/ first`:
fresh balance above $20, no exhaustion refusal and today's API spend below the
daily budget. The budget (UTC day) is what uses each grant before it
expires; spend is measured from the live Console balance, so every client counts; unused days raise later budgets. When the line says `subscription`,
is absent or the budget is spent, use the subscription under its normal limits, then
other eligible pools, never fresh API work. Running workers finish, so a day can
overshoot: near the budget, start API workers one at a time. `monthSpendUsd` is informational.

Never add work, reviews or heavier models to spend credit. Automatic fallback never
enters `anthropic-api/`: it cannot check the budget. After a subscription 401/402/429,
Sonnet and Opus go to Sol and Haiku to Copilot Luna; the next fresh dispatch follows
the `ROUTE` line.

On 2026-12-06 the user confirmed that the Console organization read by CodexBar
owns the `anthropic-api` key. The tool's generic account agreement notice does
not override that confirmation for this organization. Reconcile any actual account
mismatch before using the reading. Console balances, UTC month spend and Pi-local
API-equivalent estimates are separate sources; a local refusal is not a balance.
See `~/dotfiles/docs/pi-quota-usage.md` for session requirements and private-endpoint
limitations. Explicit session spending restrictions always take precedence.

Keep plan, app and model-scoped windows separate. A generic `Quota window`
cannot establish model headroom; generic or model-specific windows cannot
establish whole-plan exhaustion. OpenAI companion telemetry is experimental;
app usage adds no plan capacity. Copilot credits are counts, not dollars: preserve reported counts and
use percentages only with a positive known denominator. Go windows are not Zen
wallet balance; another provider route adds no Anthropic subscription allowance.
Infer neither per-model debit nor remaining-message counts.

`resetsAt` is seconds, `capturedAt` milliseconds, `windowMinutes` minutes. Resets
can move; ease pressure only after fresh evidence of replenishment, and check the bounded snapshot before further dispatch. Waiting/scheduling requires the user's request.
A missing/failed quota query or generic 402/429 is not shared-pool exhaustion.
A verified expired credential holds only its affected route until repaired; an
unexplained query failure remains unknown, not a reason to disable inference.
Separate quota/auth failures from transient/rate/loader failures; stop launches
only on routes affected by a hard failure. Reactive fallback has a separate
managed JSON order and does not allocate quota; cooldowns are not allowance.
