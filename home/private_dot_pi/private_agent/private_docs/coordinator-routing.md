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

Routine dispatching, status and bookkeeping use `anthropic/claude-opus-5-6`
`medium` on the Anthropic subscription; its equal-tier switch counterpart is
`openai/gpt-6.2-sol` `medium`. New unpinned starts use Opus; existing sessions
and explicit choices retain their runtime. When the active coordinator pool's
most constrained window reaches Conserve (80%) and the other pool has headroom,
recommend the user switch to `openai/gpt-6.2-sol` `medium` at the next natural
break (after a handoff checkpoint), since a switch drops cache and reasoning. Never select as coordinator, by default, startup configuration, automatic fallback or root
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
Delegate bounded work to Haiku, Sonnet, Luna or task-fit Terra rather than
inheriting the coordinator model for every worker. Compare accepted outcomes, rework and actual runtime cost, not done counts.
Choose Opus deliberately for difficult implementation, deep or high-risk review
and hard architecture decisions. Reserve Astra for rare, exceptionally polished
work, open-ended visual design or high-stakes conflicting-evidence synthesis;
the Astra contract under Provider selection sets its gates. State a
`MODEL RATIONALE:` (explicit user choice, costly hidden failure, interacting
invariants or a prior verified miss) and the condition that ends the expensive
phase; return to the routine model when that condition is met. Preserve explicit
user model pins. This policy does not switch the runtime automatically: if model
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
   `text((await tools.quota_status({compact: true})).compact)`. Never filter to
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
   quota states, prepaid credit priority and the relative weekly pace preference before
   routine task ordering. Below 80% in the most constrained short window, allow
   up to 8 concurrent fresh workers per subscription model pool; `anthropic-api/` has its own cap of 8. The weekly guard
   applies Conserve limits from 70% of the short window when weekly use is ahead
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
For a self-contained, independently checkable substantive task or ordinary review
that already fits Luna, choose `opencode-go/gpt-6-luna` `high` before Sonnet when
Go's fresh, known weekly gap (`usedPercent - elapsedPercent`) is at most -10 percentage
points and all three native Go windows are fresh, known and Normal. Pins, task fit,
role tools, effort support, holds and caps win; Terra rows and difficult/judgment
tiers stay unchanged.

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

Lighter-first: Haiku `low` takes simple extraction, `medium` bounded mapping
or mechanical edits and `high` longer or strict-instruction leaves before Sonnet.
Pi 1.10 maps omitted thinking-level entries through `high`; Go lists `low`, `medium`
and `high` for Haiku and Luna. Verify runtime effort and role tools before dispatch.
Luna `low` takes well-scoped edits or extraction and `high`/
`xhigh` constrained multi-step work. Terra `medium` takes its task-fit rows;
Luna `high`/`xhigh` also takes self-contained bounded substantive packets when
its tools and checks fit; Sonnet `medium` takes substantive work and synthesis,
with `high` for harder bounded packets. Opus stays available for deep review
and architecture. Real verification before acceptance stays mandatory for every route.
Packets for Haiku/Sonnet at `low`/`medium` name a real check that exercises the
change and say: keep working until the outcome is done, then stop without
unrequested additions. Packets at `xhigh`/`max` forbid launching unrequested
review subagents.
Split large repetitive work; a small risky patch can still need deep review.
Sol is an exception for genuinely difficult coupling, a prior verified lighter-route
miss, explicit user choice or no suitable eligible alternative, not a routine
fallback because root uses Sol. Every fresh explicit Sol worker dispatch, including a
table row's Sol route, carries `MODEL RATIONALE:` naming the applicable condition and the condition ending the
expensive phase; return to a suitable lighter route when that condition is met.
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
| Bounded read-only mapping (`Explore`) | Haiku `medium` → Luna `high`. Luna `max` is locally discouraged here (29 of 43 historical Explore runs hit the turn limit), not a provider rule. |
| Narrow: bounded code or analysis with a deterministic check (see Narrow above) | Haiku `medium` → Luna `low` for single-step or `high` for multi-step → Sonnet `medium`. At a turn limit inspect partial edits and re-split. Keep Haiku prompts under 100k tokens (price steps 5× above). |
| Concise writing or revision from supplied material (not extraction) | Terra `medium` → Sol `medium`. Verify facts, qualifications, audience, voice and useful detail against the supplied material. |
| Scoped code fixes with clear inputs, requirements and regression checks, without hard/security/cross-layer invariants | Terra `medium` → Sol `medium`. A worker runs regression tests and reports the diff before acceptance. Mechanical leaves still use the narrow row. |
| Substantive implementation, debugging or bounded Effect work outside the scoped-fix row | Sonnet `medium` → Luna `high` or `xhigh` for self-contained bounded packets with suitable tools and checks → Sol `medium`. Use Sonnet `high` for harder but bounded work. A small risky packet still belongs here or on the difficult row, not Haiku. |
| Genuinely difficult end-to-end implementation | Opus `medium` → Sol `xhigh` → Sonnet `high`. |
| Research, open-ended work or hard repository tracing | Sonnet `high` for bounded synthesis → Sol `medium` for hard tracing. Split exact extraction to Haiku or Luna first. |
| Bounded planning or ordinary review | Sonnet `medium` → Luna `high` for self-contained checks → Sol `medium`. |
| Deep or cross-layer review | Opus `medium` → Sol `xhigh` → Sonnet `high`. |
| Exceptional/adversarial review with costly hidden failure, interacting invariants or verified misses | Opus `high` → Sol `xhigh` → Sonnet `high`. |
| Architecture where judgment is the bottleneck | Opus `medium` → Sol `xhigh` → Sonnet `high`. |
| Defined visual/computer tasks with explicit inputs and a verifiable saved outcome | Terra `medium` → Sol `medium`. Verify the saved record or page, preserve unrelated data and check the completion report. UI changes also require rendered desktop and mobile, keyboard and accessibility checks. Role tools must actually support the interaction. |
| Open-ended visual/UI design or connected visual systems | Astra `medium` under the Astra contract; when Astra is unavailable or after a verified miss, use an explicit warranted escalation or the next eligible route (Sol `medium`, then Luna `high`). Verify image input and effort support; inspect screenshots, mobile layout, keyboard navigation and accessibility before acceptance. |
| Rare top-tier Claude work: hours-long orchestration or migration, deep research, or a verified Opus `high` or `xhigh` miss on the same inputs | Fable `high` (provider start; try `medium` where checks still pass) with a `MODEL RATIONALE:` naming the trigger and the condition that ends the phase. Never a routine route or automatic fallback. |
| High-stakes synthesis of conflicting evidence | Astra `xhigh` under the Astra contract; when Astra is unavailable or after a verified miss, use an explicit warranted escalation or the next eligible route (Sol `xhigh`, then Sonnet `high`). |
| Rare top-tier work: a verified Sol `xhigh` miss on the same inputs, an exacting externally visible deliverable, or explicit user choice | Astra `low` for polished work or `medium` for complex projects, under the Astra contract. Never a routine route or automatic fallback; supported efforts exclude `none`. |
| Short extraction, summaries or classification | Haiku `low` for single-step or `medium` for multi-step → Luna `low` or `high` respectively. |

### Provider selection

- **Go:** One shared allowance covers all Go models. After pins, eligibility, holds
  and caps, prefer `opencode-go/gpt-6-luna` for Luna-fit work, and
  `opencode-go/claude-haiku-5-5` for Haiku-fit work when prepaid is unavailable,
  ahead of weekly-pace comparisons only when all three native Go windows are fresh, known and Normal.
  Otherwise retain the existing non-Go selection. Missing duration alone does not
  erase observed headroom. Verify registration, effort and role tools before dispatch.
- **Claude:** Apply eligibility, user pins, spending restrictions and holds first.
  Opus 5.6 and Sonnet 5.6 start at `medium`; both require adaptive thinking, never `off`.
  1. When the chosen model is Claude, including Haiku, use `anthropic-api/` first
     whenever [prepaid is available](#anthropic-prepaid-credit-priority), whatever
     the subscription, Go or weekly pace state. Never move that work to another
     pool for pace or ChatGPT rollover.
  2. Only when prepaid is unavailable or at its cap, start with the Anthropic subscription subject to weekly pace and
     caps, or another eligible pool. At Conserve prefer eligible Sol over
     subscription Opus for difficult work, not over available prepaid Opus.
     Opus still needs `MODEL RATIONALE:`.
  - **Haiku:** `anthropic-api/claude-haiku-5-5` or `anthropic/claude-haiku-5-5`;
    `opencode-go/claude-haiku-5-5` is an independent subscription alternative.
  - **Sonnet:** `anthropic-api/claude-sonnet-5-6` or `anthropic/claude-sonnet-5-6`.
  - **Opus:** `anthropic-api/claude-opus-5-6` or `anthropic/claude-opus-5-6`.
  - **Fable:** `anthropic-api/claude-fable-5-2` or `anthropic/claude-fable-5-2`.
- **Luna:** After the Go preference above, apply weekly pace among the non-Go
  alternatives; otherwise prefer Copilot when it has headroom, with native
  OpenAI as the independent alternative (`github-copilot/gpt-6-luna` or
  `openai/gpt-6-luna`).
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
invariants or a prior verified miss; without one, choose a lighter route. Bigger or harder reviews belong on Opus with
the budget to finish: it averages about one tool call per turn and hit the limit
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

Hard holds, 429 cooldowns, explicit user pins and spending restrictions come first.
Apply the normal quota states to OpenAI, with only the Reserve and Full exception
above. Apply the Go and prepaid preferences above before weekly comparisons. For routine
task-fit subscription routes, use the same snapshot to calculate each independent
pool's weekly pace gap: used percentage minus elapsed percentage. To get elapsed
percentage, divide `windowMinutes - (resetsAt - capturedAt / 1000) / 60` by
`windowMinutes` and multiply by 100. Use only fresh, applicable weekly windows
with a known positive duration and future reset. Native Go durations may be nominal
CodexBar equivalents; use the reported reset, never mix native and web accounts.
If elapsed is outside the window, the
pace is unknown. Compare Anthropic, native OpenAI, Copilot and Go separately;
changing models within a pool is not relief.

Prefer an eligible task-fit pool with a known weekly gap at least 10 percentage
points smaller than the first eligible task-fit pool's known gap. If several
alternatives qualify, use the smallest gap. This works even when both pools are
ahead or both are behind. If the first pool's pace is unknown or no alternative
qualifies, do not switch for pace. Follow the model and provider order, preferring
observed subscription headroom over unknown on equal fit.
Report any missing observations.
Never trade required tools, task fit or difficult-work tier for pace. Short-window
caps, quota holds and cooldowns still apply. Behind pace and near reset, use
Anthropic subscription headroom for real queued tasks where it fits or improves
judgment, subject to the same comparison and limits.

Aim for useful near-full subscription use by reset, within the Reserve hold, with a
reserve in every pool, including OpenAI. Exactly 100% use cannot be guaranteed.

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
