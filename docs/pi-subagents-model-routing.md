# Pi subagents and model routing

This guide describes managed policy for Pi SDK (preflight checked at 1.4.0 on 2026-10-27) and managed `pi-subagents`;
it does not claim runtime configuration was applied. The operational
model/effort routes, quota contract, and retry policy live only in the [root
routing reference](../home/private_dot_pi/private_agent/private_docs/coordinator-routing.md).
Benchmark evidence and transfer caveats are in the [routing research](model-routing-research.md).
The [fallback guide](model-fallback.md) describes reactive switching; the
[managed fallback JSON](../home/private_dot_pi/private_agent/private_model-fallback/config.json)
remains its authority.

## Provider model guidance

Re-read these official pages at each workflow retrospective before changing routes.
Prices, defaults and recommended uses change with model releases.

- Anthropic: [choosing a model](https://platform.claude.com/docs/en/about-claude/models/choosing-a-model),
  [models overview](https://platform.claude.com/docs/en/models/overview),
  [effort](https://platform.claude.com/docs/en/build-with-claude/effort),
  [pricing](https://platform.claude.com/docs/en/about-claude/pricing), and prompting guides for
  [Haiku 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5),
  [Sonnet 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6),
  [Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6) and
  [Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2).
  See also the [Opus migration guide](https://platform.claude.com/docs/en/models/opus-5-6/migration-guide),
  [Sonnet migration guide](https://platform.claude.com/docs/en/models/sonnet-5-6/migration-guide) and
  [5.6 announcement](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6).
  Both start at API `medium`, with recalibrated efforts; use explicit `high` for harder bounded work, not `max` by default.
  Both always think; `off` is unsupported. Replaying edited earlier system, tool or history content can return HTTP 400;
  prefer a new session after changes. Opus 5.6 API requires 30-day retention unless ZDR eligible; do not change privacy settings.
  Secondary (Anthropic blog; confirm model claims against the docs above):
  [which Claude model should you build with](https://claude.dev/blog/which-claude-model-should-you-build-with/) and
  [Getting the most out of Opus 5.6](https://claude.dev/blog/getting-the-most-out-of-opus-5-6/):
  specify bounded outcomes and checks while leaving the method open; Opus checks more by default.
  Harness design: [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/)
  and [Rethinking Claude Code best practices](https://claude.dev/blog/rethinking-claude-code-best-practices/)
  (Lydia Hallie, 2026-12-16; Claude Code guidance, vendor tests): argues for enforcing must-never rules in
  hooks/CI/deny rules and for outcome checks over prompt-shape checks.
- OpenAI: [model selection](https://developers.openai.com/api/docs/guides/model-selection),
  [Codex models](https://developers.openai.com/codex/models),
  [pricing](https://developers.openai.com/api/docs/pricing), and model pages for
  [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna),
  [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra),
  [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) and
  [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra), plus the
  [GPT-6.3 migration and prompting guide](https://developers.openai.com/api/docs/guides/latest-model).

## Model selection

The seven roles in **managed source** no longer pin `model` or `thinking`.
Unapplied runtime copies may still pin both; source edits alone do not unlock
coordinator choices. On a fresh
coordinator-created `Agent` call, explicit user/task model and effort choices
come first; otherwise use the coordinator's route and pass both fields. A
resume omits both to retain the worker's established runtime. The new unpinned
root startup default is `openai/gpt-6.2-sol` medium, with
`anthropic/claude-opus-5-6` medium as its equal-tier alternative; existing
sessions and explicit choices retain their runtime. Pi's active runtime model
controls the root session. The installed Pi catalog lists `openai/gpt-6.3-astra` (272K advertised context);
this confirms local registration only, not account eligibility or successful
inference. The official page lists fixed reasoning efforts `low`, `medium`,
`high`, `xhigh` and `max`, supports Fast but not Pro or Ultrafast. See its
[pricing page](https://developers.openai.com/api/docs/pricing) for current rates
and context thresholds; API prices are not subscription debit or spending
authorization. Keep the existing native routing and effort policy; do not add
custom model definitions or infer live entitlement from catalog presence.
Managed inference uses only native routes; OpenAI quota reporting uses the
retained login as documented in [quota access](pi-quota-usage.md).

A direct `@agent` mention bypasses coordinator routing. With roles unpinned it
inherits the parent model; if thinking is omitted, the selected model's default
may apply rather than the parent's live thinking level. An explicit model or
thinking pin in role frontmatter would take precedence over Agent call
parameters, including project-level definitions that shadow the managed roles.
Report conflicting project pins rather than claiming the requested route ran.
Keep the managed routing fields unpinned. `strictAgentFiles: true`
is a parsing guard, not a model-selection mechanism.

Workflows remain caller-first: use `SubagentWorkflow` only when explicitly
requested, and honor any user-selected model/effort before a default route.
Ordinary delegation uses native `Agent` calls. The coordinator owns ordered
task priorities, soft quota states, scope checks and reset handling; this is
prompt policy, not an automatic routing engine. The dated global Codex reset
announcement is only a gated equal-fit weekly pace tie-break; see [reset signal
limits and provenance](pi-codex-reset-signals.md). Do not duplicate that table here.
Root dispatches first (launching or refilling independent ready work before
nonessential local checks), accepts worker receipts and reports concise status;
it may do quick bounded packet preparation and checks directly after dispatch,
while slow or substantive work is delegated and substantive verification stays
with an independent worker. Root model and effort do not default worker choices.
In ordinary routing, prefer OpenAI on equal fit: Luna for bounded work, Terra
for scoped fixes, Sol for wider reasoning and difficult work. Fresh explicit Sol workers still require
`MODEL RATIONALE:`. Use Astra for open-ended design or high-stakes synthesis
and Fable for exceptional migrations or deep research, subject to their gates.
Before that order, check [coordinator routing](../home/private_dot_pi/private_agent/private_docs/coordinator-routing.md)
for subscription catch-up, prepaid priority on equally suited work, and rollover
rules. The five-hour window is a cap, not a target.

Handoff checkpoints are per-session files
whose exact path the notice names; legacy `tasks/handoff.md` is not authority.

## Haiku and OpenCode Go availability

The refreshed catalog includes `anthropic/claude-haiku-5-5`,
`opencode/claude-haiku-5-5` and `opencode-go/claude-haiku-5-5` with 1M context and
128k output. In the installed Pi 1.10.0 catalog the Anthropic entry maps `low`, `medium`,
`high`, `xhigh` and `max`, and managed `anthropic-api` maps the same levels; the
Go entry lists only `xhigh`/`max` overrides; Pi 1.10 `docs/models.md` says omitted
through-`high` mappings use defaults. The [Go model catalog](https://opencode.ai/inference/go/v1/models)
confirms tools and low/medium/high for Go Haiku 5.5 and GPT-6 Luna. Static support does
not prove live behavior. [Go documentation](https://opencode.ai/docs/go/) describes a
shared allowance for Go models and up to 30 days' retention for Haiku and Luna.
For fresh worker selection, see the [Go preference](../home/private_dot_pi/private_agent/private_docs/coordinator-routing.md#provider-selection).

## Visual work and privacy

The Go Kimi K3 `high` trial is on hold: the inspected Pi 1.4.0 catalog maps
`high` to unsupported and only advertises `max`. Do not silently select max.
Use the eligible alternatives in the coordinator until the requested effort is
qualified. Screenshot quality is not evidence of accessibility or correct
interactions; verify those before accepting a result. Registration alone does
not establish live behavior.

OpenCode Go documents Kimi K3 as zero-retention/no-training.
Gemini 4 Argon Contributor is absent from the bundled Go catalog and remains
unqualified; do not substitute another ID. It may train Google models and is not zero-retention:
use it only with explicit selection for non-confidential input, never automatic
fallback. Zen is excluded until the user chooses to fund it.
Sources: [Go privacy](https://opencode.ai/docs/en/go/#privacy),
[Kimi K3](https://www.kimi.com/en/blog/kimi-k3),
[Design Arena](https://www.designarena.ai/leaderboard).
Arena rankings conflict and do not establish harness-specific success; compare
accepted UI results, rework and turn limits next period.

## Terra selective routing

The user authorized task-fit `openai/gpt-6.1-terra` use through the existing native
ChatGPT login. This is selective worker routing, not a startup or automatic
fallback change. The coordinator is the single authority for ordered routes:
Terra defaults to `medium` and starts at `medium` for concise supplied-material writing, scoped code fixes
with regression checks and defined visual/computer tasks with verifiable saved
outcomes. Cheap extraction/mechanical routes and hard/security/cross-layer routes
stay separate. Role tool permissions still apply; model computer-use capability
does not install a browser or desktop tool.

Use Pi’s refreshed model catalog rather than a custom `models.json` definition:

```bash
pi update --models
pi --list-models 6.1
```

`enabledModels` includes Terra for selection/cycling.
Use the native catalog’s current context limits, pricing and effort support;
published API maximums can differ from the selected route’s limits. Refresh the
catalog before treating a missing bundled entry as a missing supported model.

Standard API input/cached-input/cache-write/output rates per million tokens are
$1/$0.05/$1.25/$5. The cache-write estimate is for 30-minute retention, not the
higher 12-hour rate. Above 272k input tokens, full-request input/cache rates double
and output rates increase 1.5×. These are API-equivalent estimates, **not ChatGPT credit-debit rates** or measured
savings. Compare accepted outputs, rework, review/repair time and actual account
usage rather than promising savings from API price ratios.

### Native availability and acceptance

Offline checks (no inference, credential reads or live target writes):

```bash
python3 scripts/test-pi-routing.py
./scripts/test-agent-prompt-guard.sh
```

The offline checks enforce routing policy and absence of managed OpenAI overrides;
they do not prove live model availability. After refreshing the catalog, restart
Pi, open `/model` and confirm `openai/gpt-6.1-terra` and `medium` are selectable
through the existing OpenAI ChatGPT login. No API key, alternate provider or new
funding is required or authorized. A missing model or actual auth/usage refusal
is an affected-route blocker to reconcile, not permission to try an API key.

Before relying on Terra, dispatch one bounded native check
with a harmless read-only fixture tool and supplied-material answer at `medium`,
recording the actual provider/model/effort, successful terminal completion, tool
result and checked answer. Registration and an available picker alone do not
prove that inference works. A bounded coordinator check on 2026-10-27 passed through the existing native
login at `medium`: Terra called the fixture read tool and returned a factual
supplied-material answer with terminal `stop`. Evidence for this local check is
`/tmp/pi-terra-routing-check/smoke-result.log` (temporary, not a durable benchmark).
This establishes current inference and basic tool behavior, not representative
code/UI quality or measured ChatGPT credit savings.

For real work, define acceptance first: writing needs factual/qualification,
audience, voice and length checks; code needs regression tests; computer tasks
need the saved record/page reopened and the report checked against it. Interactive
UI changes additionally need rendered desktop/mobile, keyboard and accessibility
checks. On verified misses, escalate to Sol on the same inputs and `medium` effort,
including repair time in the evidence. Do not duplicate runs solely to claim a
cost comparison. Retain stronger routes for hard work.

Sources: [model selection](https://developers.openai.com/api/docs/guides/model-selection),
[Terra model](https://developers.openai.com/api/docs/models/gpt-6.1-terra),
[pricing](https://developers.openai.com/api/docs/pricing),
[native model discovery](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference).

## Installed behavior worth preserving

- Role frontmatter continues to own tools, permissions, prompt mode, and other
  role constraints; model choice does not grant tools or change permissions.
  Built-in tool allowlists and extension-tool access are separate controls.
- The roles use `prompt_mode: replace`, so parent system/project instructions
  are not implicitly copied into the child prompt. Read applicable project
  instructions from disk when the assigned work depends on them; `inherit_context`
  is a separate call option.
- Native background dispatch, turn limits, concurrency, retries, and task
  accounting remain governed by the coordinator and installed extension
  behavior, not model pins in role files.

## Quota and failover boundary

The managed `quota_status` tool's provider coverage, source identity and
limitations are documented in [quota access](pi-quota-usage.md); root calls it
at most once per dispatch pass that launches fresh workers (`refresh` only after a
429 or passed reset); never for resumes, retrievals or acceptance. Treat missing, unavailable, unknown or
old observations as unknown, or use an explicit fresh user snapshot. UI `/usage`
output and footers alone are not model-visible evidence. A native OpenAI app
cap and a whole-plan limit are distinct; `subscription_sharing_usage_limit_exceeded`
may indicate either and does not prove whole-plan exhaustion. Native usage-limit
errors can arrive during streaming without a matching HTTP status, so configured
status-based fallback is not guaranteed to catch them. The fallback extension
reports configuration/cooldowns, not quota or reset allowance, and a generic
429 is not proof that the subscription pool is exhausted. The tool has returned
fresh live observations. The routing reference records the user's Anthropic
Console organization confirmation. Other dashboard or app account agreement,
per-model debit, streamed failover and effort equivalence remain unverified.
The coordinator owns any dispatch stop/retry decision. See the [fallback
guide](model-fallback.md) for matching, cooldown, and configuration details.

## Activating source policy

Applying only the quota extension does not update role pins, the coordinator,
native model registration/startup defaults or reactive fallback routes. Preview
and apply these managed targets when ready:

```bash
chezmoi diff --recursive \
  ~/.pi/agent/models.json ~/.pi/agent/settings.json ~/.pi/agent/model-fallback/config.json \
  ~/.pi/agent/agents ~/.pi/agent/docs \
  ~/.pi/agent/extensions/agent-prompt-guard.ts \
  ~/.pi/agent/extensions/task-outcome-receipt.ts
chezmoi apply --recursive --exclude scripts \
  ~/.pi/agent/models.json ~/.pi/agent/settings.json ~/.pi/agent/model-fallback/config.json \
  ~/.pi/agent/agents ~/.pi/agent/docs \
  ~/.pi/agent/extensions/agent-prompt-guard.ts \
  ~/.pi/agent/extensions/task-outcome-receipt.ts
```

Restart Pi to refresh role definitions and the policy. If an SDK update left a
missing provider bundle chunk in the running process, use a full exit/start;
`/reload` refreshes extensions but does not fix that stale module reference.
Let running workers finish before restarting. These targets activate the
already-managed native defaults/fallbacks, unpinned policy and preflight/receipt
extensions; role permissions and concurrency remain unchanged. Neither command is run automatically by
this guide.

## Measurement and evidence

These are source-level producer → audit pointers, not claims of live activation:

| Measure | Producer | Audit / limitation |
| --- | --- | --- |
| Coordinator response duration and tool calls | assistant message duration and toolCall content | `scripts/pi-session-audit.jq`: `coordinator_activity.response_duration_ms` and `tool_calls_per_assistant_message`; no proven turn boundary or context window. |
| Policy version observations | `task-outcome-activation` v1 hashes | `future_evidence.policy_receipts`; observed file bytes do not prove policy consumption or historical activation. |
| Quota cache | `quota-status-metrics` v1, original `capturedAt` and cache provenance | `future_evidence.quota_cache` is unavailable until the audit consumer integrates it; null hit is unknown, not a fresh fetch. |
| Outcomes | `task-outcome-receipt` | `retrospective.task_outcomes` contains coordinator claims, not runtime effort or reviewer independence. |
| Dispatch lifecycle and accepted-task cost | Source `fast-task-dispatch` attempt events; outcome receipts | Availability and joins depend on audit support and activation. Ready/submitted/started timings do not establish causal replacement or an always-full pool; aggregate occupancy is unverified. |

Offline fixture checks are in `scripts/test-pi-session-audit.sh`; audit sources and
producer extensions are the durable contract. No live latency improvement is claimed.
