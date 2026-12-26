# Pi workflow change ledger

Timed treatments and their measured baselines for `/workflow-retro`. Git cannot
replace this file: commits record source edits, not when a change reached `~/.pi`
(often days apart, sometimes uncommitted). Unbounded audit runs cannot reconstruct
a previous period, so each period's numbers must be stored here when measured. Commits that
change workflow end with a `Pi-Workflow: <slug>` trailer matching an entry.

Entry format: `## <applied ISO timestamp with offset> — <slug>` (the exact
`--since` value for the next audit), then what changed, why (evidence path), the
metric expected to move, the commit hash once committed, and a `Measured:` block
appended by each retro covering the period that ends at the next entry.

Every entry has a line `Ledger-Slugs:` listing the `Pi-Workflow:` trailer slugs it
covers and, once committed, `Ledger-Commits:` listing the commits that carry them
(`none` when there is no commit). `Ledger-Commits:` is informational: squash or rebase
merges rewrite shas, so find commits by slug (`git log --grep '^Pi-Workflow: <slug>'`).

State rules:

- Only a heading that starts with an ISO timestamp with offset is a measurement
  boundary. `PENDING` and state headings such as `DISK-APPLIED, TIME-UNKNOWN`,
  `DISK-APPLIED, NOT YET ACTIVATED` and `HISTORICAL-UNTIMED` are not: the retro starts
  no period at them.
- `PENDING` means the source is not yet on disk under `~/.pi`. Nothing else: not
  "applied but not reloaded", not "not yet measured".
- Applying turns `PENDING` into a heading with the apply timestamp. Confirm the apply
  with `chezmoi diff` (empty for the entry's targets), take the time from the
  modification time of those targets under `~/.pi`, skipping any that a later entry or
  Pi itself rewrites (such as `settings.json`), and write `Applied: modification time`
  under the heading. With no usable target, use a user-confirmed time labelled probable.
- A reload or restart is unobserved unless the entry shows evidence of it. A disk
  apply is not activation.
- A commit that changes Pi workflow targets carries the `Pi-Workflow:` trailer and
  updates its entry (`Ledger-Commits:`, state) in the same commit.

Known limits: a later apply or an edit outside chezmoi moves a target's modification
time, so a boundary can land late; deleted targets leave no time. Nothing checks
trailers or headings automatically.

## 2026-10-12T16:39:08+02:00 — sonnet-startup-unattended

Ledger-Slugs: sonnet-startup-unattended
Ledger-Commits: none

- Applied: coordinator startup Sonnet `medium`, `/unattended` checkpoint-and-continue,
  five-condition narrow-edit gate. Scoped apply of settings, coordinator.md and
  compaction-handoff.ts (timestamp = last target file mtime of that apply).
- Why: audit of 2026-10-11/12; coordinator share of cost was 64% and overnight work stalled at the handoff.
- Measure: coordinator cost per request, unattended continuations, accepted outcomes.
- Measured (fixed window 2026-10-12T13:35Z–2026-10-14T19:33Z):
  coordinator cost/request −45.6%, worker −16.5%; workers still 68% Sol,
  0.2% Haiku, 0 Luna. Quality parity not measured.
- Measured (`pi-session-audit.sh --since 2026-10-12T16:39:08+02:00 --until
  2026-10-14T22:37:37+02:00`, 603 files): terminal notifications done 404,
  turn_limit 75 (15.6%), error 1. Worker requests 11,306: Sol 69.5%, Sonnet 29.6%
  (of which 655 on separately billed `anthropic-api`), Opus 0.8%, Haiku 0.2%.
  Worker cost $229.72, coordinator $200.33 (Pi-local usage cost, not billing).

## 2026-10-14T22:37:37+02:00 — lighter-first-isolated-handoffs

Ledger-Slugs: lighter-first-isolated-handoffs, retro-metrics-copilot-sol
Ledger-Commits: eddbf81

Applied to `~/.pi` (timestamp = last target written); active only in Pi processes started or `/reload`ed after it.

- Routing: Haiku/Luna first for mapping, extraction and narrow leaves; Sonnet `medium`
  first for everyday implementation; Opus first for difficult implementation and deep
  review. Reset-aware quota pacing added. `anthropic-api` routes are opt-in only.
- Handoffs: per-session immutable files under the session directory replace the shared
  `tasks/handoff.md`.
- quota-status: helper qualified and pinned to `@narumitw/pi-usage` 0.66.0 in both
  the loader and the `settings.json` install spec.
- Why: `/tmp/pi-usage-compare/report.md`, `/tmp/pi-routing-next/*.md`.
- Measure: worker mix (Haiku+Luna share up, Sol share down), turn-limit/rework rate
  for light routes, Anthropic weekly use at reset (aim 95–98%), handoff collisions = 0.
- Measured (baseline 2026-10-14T22:37:37+02:00 → 22:42:28, about 5 minutes):
  0 agent dispatches, 0 worker sessions, 6 coordinator bash calls (all with
  timeouts), 1 turn_limit notification. Not enough data; no comparison.
  Quota at 20:42Z: Anthropic weekly 69% (linear pace ≈79%), OpenAI 25% (on pace),
  Copilot 407/1500 credits (window length unknown), OpenCode Go 2%.
- Amended 2026-10-14T22:50:24+02:00 (`retro-metrics-copilot-sol`; not a new
  measurement period, keep `--since 2026-10-14T22:37:37+02:00`): removed the
  unregistered `github-copilot/gpt-6.1-sol` fallback step from 7 coordinator routes;
  `pi-session-audit.sh` gained `--until` and per-model request/token/cost metrics
  split by worker and coordinator. Why: retro of 2026-10-14
  (`/tmp/retro-models.txt`, `/tmp/retro-current.json`). Next retro: after a few
  days of normal use, close this period with `--until`.

## 2026-10-14T23:04:57+02:00 — anthropic-api-credit-pacing

Ledger-Slugs: anthropic-api-credit-pacing
Ledger-Commits: 660cc00

Applied to `~/.pi` (coordinator.md and model-fallback/config.json); active after `/reload` or restart.

- Routing: expiring prepaid `anthropic-api` credits ($360 by 2026-10-21, $1,000 by
  2027-04-08; console $129.04 spent on 2026-10-14) are no longer opt-in. They take
  Anthropic overflow at Conserve (beyond 3 concurrent fresh workers), relief at 95%+, and routine Anthropic packets while
  the Pi-local count is behind 57.56 + $35/day (to 2026-10-21), then + $6/day.
- Fallback: subscription Opus/Sonnet/Haiku 402/429 switch to the same model on
  `anthropic-api`; `anthropic-api` 402/429 falls back to Sol.
- Why: the user asked not to lose credits (console screenshot, 2026-10-14).
- Measure: console spend ≥ $360 by 2026-10-21; Pi-local `Prepaid credits` on pace;
  no unexpected exhaustion; worker share on `anthropic-api` (audit per-model metrics).

- Measured (`pi-session-audit.sh --since 2026-10-14T23:04:57+02:00`, run
  2026-10-20 about 10:15+02:00, no end bound; 2,845 files): 134 coordinator,
  2,701 worker sessions; terminal notifications 2,281: done 1,948 (85.4%),
  turn_limit 309 (13.5%), error 24 (1.1%). Worker assistant requests 49,003,
  Pi-local cost $1,697.51 ($0.03464/request); coordinator 29,822,
  $1,369.47 ($0.04592/request). Worker mix: Opus 32.7%, Sonnet 32.3%,
  Sol 26.8%, Haiku 4.0%, Luna 3.1%, Gemini 1.0%; anthropic-api 14,151
  requests, $619.61. Coordinator Sol 27,144/29,822 (91.0%): user deliberately
  selected Sol to use frequent subscription resets, not an unexplained routing
  failure. Fresh/resumed dispatches 2,571/887 of 3,458.
  Not measured: accepted outcomes, rework, quality or per-model turn-limit rates.
  Previous entry stores only a five-minute baseline, so no comparable prior
  period; the 10-12→10-14 baseline is a historical reference, not a control.
  Earlier Console screenshot transcription is superseded: its grant dates were
  misread. The user confirmed the monthly $360 was consumed; the later live
  Console read reported only the remaining long-lived grant. No historical
  grant constants are used for routing or balance calculations.
  This does not prove which previous grants paid the monthly spend. Pi-local
  cumulative ledger $509.97 starts Oct 10 and is not a comparable billing window
  or balance. Its discrepancy with session estimates needs reconciliation;
  neither identifies real account charges or exact missing-request percentage.
  Quota snapshot 10:18+02:00: Anthropic weekly 92%, five-hour 15%; OpenAI 5%;
  Copilot 650/1500; Go monthly 12%; Zen inference 402 (no wallet top-up planned).
  Supplemental whole-file event counts from this retro are withdrawn as period
  metrics: they filtered file mtime but included events before --since. In
  particular, 551 compactions/297 checkpoints and the apparent handoff violations
  are not evidence for this period. Use the enhanced time-filtered audit next.
  Evidence: `/tmp/pi-retro-2026-10-20/current.json`, session-retro transcript and
  user-provided Console screenshot; temporary files are not durable archives.

- Measured (`pi-session-audit.sh --since 2026-10-14T23:04:57+02:00 --json`;
  scan 2026-10-27T06:24:47Z–06:28:44Z, no explicit end bound):
  6,615 candidates; 6,466 session files; 139 non-session files;
  10 candidates unexplained by these categories; 54 malformed/skipped
  lines; 0 unreadable files. Sessions with activity: 402 coordinators,
  6,064 workers.
  Terminal notifications 4,269: done 3,546 (83.1%), turn_limit 679
  (15.9%), error 44 (1.0%). These are notifications, not accepted outcomes.
  Worker assistant requests 115,578, Pi-local estimated cost $3,245.40
  ($0.02808/request); coordinator requests 65,503, $2,337.67
  ($0.03569/request). Not billing or subscription debit.
  Worker request mix: Sol 49,652 (42.96%), Sonnet 32,777 (28.36%),
  Opus 20,986 (18.16%), Haiku 5,113 (4.42%), Luna 6,502 (5.63%);
  Haiku+Luna 11,615 (10.05%). Coordinator Sol 61,836/65,503 (94.40%);
  deliberate user choices cannot be classified as routing failures.
  Direct Agent dispatches 6,262: fresh 4,683, resumed 1,579.
  Assistant stop-error events 569: 566 unclassified, 3 api_key_expired.
  These differ from terminal error notifications.
  Time-filtered compactions 691. Coordinator checkpoint attempts 283
  across 64 files: continue 209, blocked 62, done 12. Worker checkpoint
  attempts 3 across 3 files. Handoff entries: unattended custom 3,319;
  compaction custom 276, custom_message 277. Attempts and notices do not
  prove successful continuation or saved checkpoints.
  Retrieval misses 29/2,849 results, all unique.
  Accepted outcomes, rework, per-model turn-limit rates and handoff
  continuity are unavailable. Previous stored baseline covers only
  about five minutes and is not a useful control. October 20 values
  are an overlapping interim observation, not a previous period.
  At the October 27 observation, treatment timing was unresolved and
  credit-anchor-provider-health was PENDING. The source/runtime match observed
  then proves neither historical application nor current state. It is now
  HISTORICAL-UNTIMED below; no user input is pending. The user confirmed keeping
  this entry's timestamp as the audit start.
  Original evidence: `/tmp/pi-retro-20261027.Gppe91/current.json`.
  Temporary evidence is not a durable archive; the verified aggregate
  baseline is preserved here. Different workloads, model releases,
  user choices and fallbacks confound causal comparisons.

## HISTORICAL-UNTIMED — credit-anchor-provider-health

Ledger-Slugs: credit-anchor-provider-health
Ledger-Commits: b150ed1

Application time is unknown; no user input is pending. Commit `b150ed1`
(2026-10-21) carries the trailer. The October 27 retrospective recorded a
source/runtime match at that time; later changes superseded those files. Neither
establishes the full treatment's apply time. Do not use the commit date as an
application or measurement boundary.

- Coordinator: Sol medium, respecting user subscription choices. Workers:
  Go Haiku and Copilot Luna for bounded leaves, Sonnet for substantive work;
  Sol before Opus for difficult implementation and under Anthropic pressure.
- UI/UX: Go Kimi K3 trial first, then Copilot Luna/native Sol. Zen is unfunded
  and excluded. Contributor routes require explicit non-confidential selection,
  never automatic fallback. No automatic fallback into budgeted anthropic-api.
- API credits: remove the daily burn formula; monthly grants recur. Read official
  balances, grants, expiry and UTC month spend through the optional CodexBar
  Console-session route, with no Admin key or static balance anchor. Keep
  Pi-local refusal evidence separate; verify the Console organization. Hold API relief on
  uncertain budget evidence, at 90% of the monthly cap or below the reserve line.
- Handoff and audit: enforce interactive handoff thresholds while preserving
  authorized unattended checkpointing; add time-filtered event metadata and
  provider health categories, with offline privacy/regression fixtures.
- Why: retro of 2026-10-20 and user corrections to grant recurrence and deliberate
  Sol selection. Earlier whole-file event-count inferences were withdrawn above.
- Measure: accepted results/rework where explicit evidence exists; lighter-worker
  mix and Copilot share; worker cost/request; auth-lost launches; time-filtered
  compaction/checkpoint counts; no monthly-cap lockout; cost/source reconciliation.
- Commit: `b150ed1` (`Pi-Workflow: credit-anchor-provider-health`).

## 2026-10-27T09:24:57+01:00 — outcome-evidence-route-preflight

Ledger-Slugs: outcome-evidence-route-preflight
Ledger-Commits: ae7562c

Applied to `~/.pi` with explicit user approval (timestamp = last target written):
`docs/coordinator.md`, `extensions/agent-prompt-guard.ts` and
`extensions/task-outcome-receipt.ts`; all three targets verified against source.
Active only in Pi processes started or `/reload`ed after this write. No reload,
model change or Terra trial was performed; unrelated runtime drift was preserved.
Audit scripts remain repository-only and run from this task branch until merged.

- Record coordinator-reported model/effort, verification-artifact paths and
  accepted/reworked/rejected receipts (latest verdict per task, rework history).
  Join terminal tasks to requested routes and unique single-model worker sessions
  separately; actual runtime effort remains unknown, not receipt-proven.
- Extend privacy-safe error classification and reconcile scan coverage.
- Preflight explicit registered/auth-configured routes and SDK-supported effort.
  Check REQUIRED TOOLS against resolvable explicit target-role allowlists, with
  manual verification for unresolved package/built-in roles and wildcard selectors; hold the
  unsupported Kimi K3 high route rather than silently selecting max.
- Distinguish checkpoint attempts, successful receipts and useful continuations.
- Gate a future GPT-6.1 Terra medium trial on catalog/account availability and
  verified task results; preserve coordinator defaults and spending restrictions.
- Why: the October 27 baseline above records 679/4,269 turn-limit notifications,
  unavailable acceptance/rework metrics, 566/569 unclassified stop errors,
  and tool/effort qualification gaps.
- Measure: receipt coverage; acceptance/rework and cost per accepted task;
  classified-error coverage; zero unexplained scan candidates; unsupported
  dispatches; verified continuation rate; Terra trial results if separately run.
- Commit: this entry is committed with `Pi-Workflow: outcome-evidence-route-preflight`.
- Measured (interim, `--since 2026-10-27T09:24:57+01:00`, unbounded
  non-atomic scan): 3,823 candidates; 3,718 session files (142 coordinator,
  3,576 worker), 104 headerless, 0 unreadable, 21 malformed/skipped lines;
  partition gap 1 remains unresolved. Worker 72,004 requests, $1,560.92,
  $0.02168/request (−22.80% vs prior); coordinator 39,786, $2,795.67,
  $0.07027/request (+96.89%). Costs are Pi-local estimates, not billing.
  Coordinator Astra 6,490 requests (16.31%), $1,564.99 (55.98% of cost):
  explicit user choices, not routing failures. Worker mix: Sol 62.01%, Sonnet
  21.92%, Opus 5.00%, Haiku 5.37%, Luna 3.56%, Terra 2.08%, Astra 46
  requests; Haiku+Luna 8.92% vs 10.05% prior.
  Notifications 3,066: done 2,568, turn_limit 496, error 1, stopped 1;
  normalized turn_limit does not prove turn-budget exhaustion. Of 3,297
  terminal tasks, 1,054 (31.97%) have receipts; 1,358 valid receipts cover
  1,158 tasks, latest verdicts accepted 901, reworked 251, rejected 6;
  104 receipted tasks have no terminal. Task-linked accepted cost is unavailable.
  Unattended attempts 195, successes 188; 539 continuation entries are not
  linked to those successes. Retrieval misses 40/2,107.
  Evidence: `/tmp/pi-retro-current-HosCwb.json` (temporary, not an archive).
  The prior scan ended about 1h56m before this applied boundary; this scan may
  include the retrospective itself. Workload, model and user-choice differences
  also confound comparisons; no causal effect is established.

- Measured (verified retrospective, `--since 2026-10-27T09:24:57+01:00`,
  unbounded non-atomic scan, aggregate written 2026-11-04T18:40:10Z): 6,234
  candidates, 6,129 session files, 104 non-session JSONL, 38 malformed/skipped
  lines, zero unreadable. One unexpected summary shape leaves the partition
  diagnostic false with residual 1. Workers: 114,937 requests, $2,092.68
  local estimate ($0.01821/request); coordinators: 52,032, $3,394.94
  ($0.06525/request). These estimates are not billing or model debit.
  Terminal notifications: 3,997 done, 780 turn_limit, 5 error, 1 stopped;
  a turn_limit label does not prove budget exhaustion. Of 5,663 observed terminal
  tasks, 1,788 had receipts and 3,875 did not; 647 receipted tasks lacked
  terminal evidence. 2,801 valid receipts cover 2,435 tasks: latest verdicts
  1,901 accepted, 515 reworked, 19 rejected. Receipts are coordinator claims,
  not runtime proof. Control-plane metadata: 1,623 assistant messages, 40.606
  logged hours, 3,307 nested TaskGet, 3,318 TaskUpdate, 353 quota calls,
  91 nested and 12 direct checkpoint attempts; attempts are not successes.
  Evidence: `/tmp/pi-retro-numbers-verified-20261104.json` and
  `/tmp/pi-audit-aggregate-20261104193624.json` (temporary). Mixed exposure
  follows subsequent disk writes; no versioned load receipt, exact activation or
  finite activation upper bound was established. Current file matches do not
  prove historical roots read policy. Comparisons are confounded, not causal.

## DISK-APPLIED, NOT YET ACTIVATED — receipt-coverage-audit-integrity

Ledger-Slugs: receipt-coverage-audit-integrity
Ledger-Commits: 636fa15

Disk-applied 2026-11-01T10:55:08Z (11:55:08+0100) via targeted chezmoi apply of
three files only (`coordinator.md`, `agent-prompt-guard.ts`,
`task-outcome-receipt.ts`); targeted status/verify clean and source→target cmp
matched. Loaded-extension activation requires a later Pi reload/restart and the
root reading the new coordinator doc; none is claimed, and no behavioral
improvement is observed. Setup scripts (including unrelated install-packages
drift) were not applied. Proposed: delegation-first root; bounded, task-fit lighter workers;
explicit fresh Sol rationale; improved audit diagnostics and receipt visibility;
and offline routing/quota CI checks. Startup, runtime and model defaults remain
unchanged; no API spend or unattended grant is authorized. Source changes
`d5bea18` / `a9b8b8e` include Terra changes with undocumented application timing;
they establish no runtime boundary. The credit-anchor apply time above remains
unknown.

- Receipt warning repair uses durable `subagents:record` worker IDs, not
  TaskUpdate IDs, for top-level terminal workers only; nested/workflow workers
  do not warn. It depends on the runtime record schema. Independent review
  verified the producer and receipt suite (`/tmp/pi-retro-repair-review.md`,
  temporary). The repair author reported LSP with no errors and style
  warnings/hints; final independent review ran tsc, which was not clean: one
  TS2307 on an unchanged import (`@earendil-works/pi-ai/models`). LSP was
  unavailable; no clean compile or universal static coverage is claimed.
- Audit is PARTIAL: the partition diagnostic and inversion fixture were checked,
  but no real scan validated it and the real partition gap 1 remains unresolved.
- Queue diagnosis (`/tmp/pi-queue-diagnosis.md`, temporary) is source/config-only:
  persisted cap 50, no project overrides; the plugin drains submitted spawns and
  notifies on completion with brief coalescing, not a wait-all barrier. A
  coordinator's unsubmitted backlog is not auto-dispatched. Live cap, historical
  readiness and model wait-all causation are unknown; efficacy is unproven.
  Reviewed source now requires an explicit ready/running/blocked/done graph,
  refill on each completion without waiting for unrelated peers, and another
  readiness pass after accepting dependency evidence. This policy is not
  activated or behaviorally proven.
- CI adds offline routing/quota checks and pins Node 24 for TypeScript stripping;
  local quota checks ran on Node 26 only, not Node 24.
- Final offline review (`/tmp/pi-retro-final-review.md`, temporary): routing,
  audit, quota, prompt-guard, receipt and bash-timeout suites passed, as did shell
  syntax checks. Source-only chezmoi preview showed expected unapplied drift;
  verify exited 1. No apply or setup script execution occurred.

## DISK-APPLIED, NOT YET ACTIVATED — receipt-advisory-noise

Ledger-Slugs: receipt-advisory-noise
Ledger-Commits: 540902e

Extension disk-applied 2026-11-02T19:57:54+0100; the initial targeted apply
stopped on a settings formatting conflict after writing the extension. At
2026-11-02T19:59:30+0100, identical live settings JSON was reconciled by
importing its exact bytes to source: only Pi 1.5 changelog metadata differs
semantically from the previous source. Both targets passed scoped verify and
byte comparison. No reload or runtime activation is proven.

The UI replaces per-worker warning popups with a persistent active-branch
missing-receipt count in the footer. No IDs are shown, no model context
enforcement or blocking is added, and completion never autoaccepts work.
Of the four screenshot workers, two were accepted later and two had no receipt
at observation; the screenshot alone does not prove a receipt failure.
Offline receipt, prompt-guard and routing checks are recorded in
`/tmp/pi-receipt-noise-prepublish.md`; independent review accepted the change
(`/tmp/pi-receipt-noise-review.md`).

## 2026-11-04T20:40:54.521288+00:00 — fast-dispatch coordination

Ledger-Slugs: dispatch-ready-task-packets
Ledger-Commits: e084e43

**DISK-APPLIED; loaded-version activation unobserved.**

User authorization: “you can apply all of this, i follow your recommendations,
i just want the coordinator to never do any work by itself and just do bookeeping
+ dispatch at maximum speed.” Applied policy: coordinator does bookkeeping,
dispatch, independent-evidence acceptance and concise status; workers prepare
packets and do substantive work. Conditional routing references reduce always-loaded
policy. Preserve all existing caps, grants, routing, quota and acceptance safeguards.
Quota source implements bounded snapshots; the adapter provides task-ID dispatch
and lifecycle events. Rolling refill starts with one completion; process all
accumulated eligible slots in one pass without waiting for peers, for arbitrary
eligible N (four is only a test example). Lifecycle timings do not establish causal
replacement or continuous occupancy. Measure future accepted outcomes, rework,
control-plane overhead and activation with versioned receipts; no improvement is
claimed from disk application.

- Actual scoped disk apply: **2026-11-04T20:40:54.319848+00:00–2026-11-04T20:40:54.521288+00:00**,
  exit 0; explicit source `/Users/yovanoc/dotfiles-worktrees/pi-fast-task-dispatch/home`,
  destination `/Users/yovanoc`, scripts excluded, exactly the 12 reviewed runtime
  targets in `/tmp/pi-fast-apply-plan.md`. Scoped postverify exited 0 and all 12
  runtime SHA-256 values matched approved source hashes. SourceDir configuration,
  excluded `coordinator-execution.md`, and primary checkout remained unchanged.
- Private application/hash evidence: `/tmp/pi-fast-apply-checks.md`. Retained
  0700 backup, owner fast-apply worker:
  `/Users/yovanoc/.pi/agent/backups/pi-fast-apply-20261104-0maaxnq5`;
  includes prior contents/modes, absent-target list and rollback instructions.
- **Existing sessions NOT reloaded. Actual loaded-version/policy-consumption
  evidence unavailable/not observed.** No control-plane intervention, live inference,
  constant-occupancy proof, Linux CI or Node 24 verification is claimed.


### Closing CURRENT snapshot — verified pre-DISK-APPLY mixed-exposure baseline

- Audit start bound: `2026-10-27T09:24:57+01:00`; **no end bound**.
  Actual scan: **2026-11-04T20:22:26Z–20:28:46Z** (380 seconds).
  This is a non-atomic snapshot of a changing population, not a clean causal
  pre-treatment control: implementation work and user-instructed coordinator
  behavior already occurred during this exposure window. Earlier opening numbers
  and historical activation unknowns above remain unchanged; this is a different
  observed window, not evidence of improvement.
- Scan: 6,377 candidates = 6,272 session files + 104 headerless/non-session
  JSONL + 1 unexpected summary shape + 0 unreadable. Partition residual 0;
  candidate, classification and error reconciliations pass. There are 42
  malformed/skipped lines (one population, not two additive counts).
- Request costs (sum of per-model role aggregates): workers **117,093 requests,
  $2,121.47**, **$0.01812/request**; coordinators **52,922 requests,
  $3,422.57**, **$0.06467/request**. Pi-local API-equivalent estimates only:
  not billing, credits, subscription/model debit or causal savings.
- Coordinator response duration: 52,918/52,922 valid assistant samples,
  4 missing/invalid; p50 **18,353ms**, p90 **103,025ms**. Tool calls:
  55,271/52,922 assistant messages (**1.0444/message**), p50/p90 **1/1**;
  not calls per turn (turn boundaries unavailable). Compaction pre-token proxy:
  829/829 valid events, p50 **257,179**, p90 **261,013** tokens;
  model context-window capacity/utilization is unavailable.
- Outcomes: 2,904 valid receipts, 0 invalid, cover 2,517 tasks; latest verdicts
  **1,963 accepted / 535 reworked / 19 rejected**. Rework history: 727/2,517
  tasks; 783 rework events. These are coordinator claims, not runtime proof.
  Terminal-task receipt coverage: **1,826/5,804 (31.46%)**, leaving 3,978
  without receipts; 691 receipted tasks lack terminal evidence. Notifications
  separately total 4,856: done 4,057, turn_limit 793, error 5, stopped 1;
  notifications are not accepted outcomes or proven turn-budget exhaustion.
- Board/attempt IDs: **0 explicit board tasks / 0 attempts**; all 2,517 receipt
  worker groups lack board/attempt dispatch IDs. Worker-session joins:
  **1,796/2,517 (71.35%)** single-model; 457 missing, 52 ambiguous,
  5 mixed/unknown-model, 207 reused-worker. Conservative accepted-board
  observed cost is **unavailable (null)**: 0 eligible accepted boards and
  0 cost samples, not zero cost. No whole-session cost/accepted-outcome ratio.
- New dispatch lifecycle attempts, native timing samples, phase-duration claims
  and versioned policy receipts: **0 observed**; actual model/effort provenance
  from that lifecycle is unavailable. Missing observations do not prove zero
  activity or activation. Refill causality, occupancy and first-token timing
  remain unavailable. Quota custom cache/fetch samples: 0. Existing typed quota
  results: **549 results / 3,843 rows**, producer statuses fresh 3,123,
  unavailable 170, unknown 550; cache bounds/reuse unknown for all 3,843 rows.
  Status is not independent provider freshness or account/budget authorization;
  custom and typed populations cannot be causally paired.
- Independent factual/arithmetic review accepted this mixed-exposure, non-atomic
  closing baseline; all figures and prior history above are preserved. Private
  aggregate `/tmp/pi-fast-closing-baseline.json` SHA-256:
  `614370f9084d00bb8af07dd850ca5e28be305713ade081df84fd196185ce05c5`.
  No apply or reload occurred during this capture. The later disk-application
  boundary is **2026-11-04T20:40:54.521288+00:00**, recorded above, not backdated
  to scan end. **Loaded-version/policy-consumption evidence unavailable/not
  observed; existing sessions NOT reloaded.** Disk writes do not prove activation.

- Commit linkage: `e084e43` carries `Pi-Workflow: dispatch-ready-task-packets`;
  that trailer identifies this fast-dispatch coordination entry.

- Measured (current mixed-exposure snapshot, `--since
  2026-11-04T20:40:54.521288+00:00`, no end bound; scan
  2026-11-05T15:20:21Z–15:20:57Z): 364 session files, 363 with activity
  (8 main, 355 workers), 1 without. Workers: **6,842 requests, $116.48525823**
  ($0.017025/request); coordinators: **2,667 requests, $113.5186148**
  ($0.042564/request). Costs are Pi-local estimates, not billing or debit.
  Coordinator response p50/p90 35,171/126,411ms (2,667 samples); 2,699 tool
  calls/2,667 assistant messages. Pre-compaction proxy p50/p90 257,488/261,644
  (52 coordinator events; 53 all-session events).
  Terminal tasks: 352 (316 done, 35 turn_limit, 1 error). Notifications are a
  different population: 230 raw, 229 normalized; the discrepancy is unexplained.
  269 valid receipts cover 191 tasks; latest 145 accepted, 43 reworked, 3
  rejected; 67/191 have rework history. Terminal receipt coverage is 65/352;
  126 receipted tasks lack terminal evidence. Receipts are coordinator claims,
  not runtime proof. Dispatches: 565 (393 fresh, 172 resumed); zero lifecycle
  attempts observed. Of 17 direct unattended checkpoint attempts, 16 succeeded
  (11 continue, 3 blocked, 2 done), 1 errored; 6/11 continue successes link
  temporally to continuation entries, not proven useful or accepted.
  Scan has no fixed end and is non-atomic; this shorter, differently scoped
  population is not comparable as a controlled prior-period rerun. Existing
  sessions were not reloaded; activation and throughput improvement unproven.
  Details and caveats: [retrospective](pi-workflow-retro-2026-11-05.md).

## APPLIED 2026-11-05 — control-plane-dispatch-recovery

Ledger-Slugs: control-plane-dispatch-recovery
Ledger-Commits: 048c01a, 1de288a

Approved treatment: keep the root on bookkeeping and dispatch while notifications
are pending, delegate reconciliation; retrieve completed workers promptly and
use fresh handoff packets when the live worker record or session is unavailable;
notification age alone does not preclude a live resume. Measure notification-to-dispatch separately from retrieval-to-dispatch,
resume misses and reasoning-token share in the audit; qualify readiness and
reload/activation evidence before attributing effects. Preserve existing safety,
routing and acceptance rules. See [retrospective](pi-workflow-retro-2026-11-05.md).
Scoped disk apply ran 2026-11-05T16:39:19.418484+00:00 through
2026-11-05T16:39:19.506582+00:00; the last target write was
2026-11-05T16:39:19.492119745+00:00 (mtime_ns 1793896759492119745).
The four targets under `~/.pi/agent/` were `docs/coordinator.md`,
`docs/coordinator-execution.md`, `extensions/agent-prompt-guard.ts`, and
`extensions/fast-task-dispatch.ts`. Scoped chezmoi verify and byte comparison
passed. Independent runtime review accepted dispatch, preflight, prompt guard,
routing and mapped strict TypeScript checks; accepted offline readiness evidence
covers audit, timeout, compaction, outcome and mocked quota checks. This commit
carries the `Pi-Workflow: control-plane-dispatch-recovery` trailer.

Disk apply does not activate existing sessions or prove latency improvement.
Keep one of `fast_task_ready` or `fast_task_dispatch` active for resumes; after
workers settle, use `/reload` in each affected session to activate its current
disk source. No cross-session reload is claimed.

- Measured (`--since 2026-11-05T16:39:19.492119+00:00`, no end bound; scan
  2026-11-16T19:36:17Z–19:45:04Z, about 11.1 days): 6,795 candidates, 6,791
  sessions (179 main, 6,612 workers), 4 headerless, 0 unreadable, 21 malformed;
  partition residual 0. Workers **127,201 requests, $2,432.62**
  ($0.019124/request); coordinators **42,438, $1,909.97** ($0.045006/request).
  Pi-local estimates, not billing or subscription debit. Worker mix: Sol 52.98%
  (67,391; $1,318.17), Sonnet 5.5 25.99%, Terra 7.31%, OpenAI Luna 6.98%, Opus
  4.18%, Haiku (Anthropic + Go) 2.31%, Copilot Luna 0.09%; Haiku+Luna 11,928
  (9.38%). Coordinator mix: Sol 87.54% (37,149; $1,288.55), Luna 4.94%, Opus
  4.27%, Fable 5.2 2.75%. Terminal tasks 6,603: done 5,636, turn_limit 894
  (raw steered 875, aborted 19), error 39, stopped 34. 6,368 valid receipts
  cover 5,414 tasks: latest 4,416 accepted / 970 reworked / 28 rejected; rework
  history 1,442; terminal receipt coverage 4,115/6,603. Dispatches 8,504
  (6,762 fresh, 1,742 resumed); resume misses 14/1,742; lifecycle attempts 315
  (122 blocked). Notification to next `Agent` call p50/p90 138,673/698,847ms
  (proxy). Coordinator response p50/p90 15,515/108,367ms; coordinator
  compaction p50/p90 257,491/261,348 tokens (449 events); coordinator bash calls
  3,987. Unattended checkpoints 786 attempts, 769 ok; handoff checkpoints 81
  attempts, 72 ok. Stop errors 451 (rate_limit 239; Sonnet 157 of them);
  requested Sonnet ran as Sol 119 times. anthropic-api spend is not separated
  by the audit; Console showed $0 UTC-month spend at 2026-11-16T19:35Z.
  Evidence: `/tmp/pi-retro-20261116-audit.json` (temporary). The previous
  stored block covers about 20 hours and lacks model mix; comparisons are
  confounded by workload, the Fable 5.2 release and fallbacks, not causal.

## 2026-11-16T20:27:40.336136621+00:00 — lighter-workers-api-pacing

Ledger-Slugs: lighter-workers-api-pacing
Ledger-Commits: b8c7e1e, 166297a, c188e02

Applied by targeted chezmoi apply of six targets plus a merged settings.json write that kept live runtime keys, 2026-11-16T20:27:40Z–20:27:44Z, last target write settings.json mtime_ns 1794860860336136621; merged commits b8c7e1e and 166297a (PR #3); backup /Users/yovanoc/.pi/agent/backups/pi-retro-apply-20261116T202630Z; existing sessions not reloaded, so activation is unobserved.

- Coordinator startup `anthropic/claude-opus-5-5` `medium`; Sol `medium` is the
  equal-tier switch at Conserve, at a natural break; never API, Fable or Astra.
- `anthropic-api/` paced to spend observed grants before expiry (monthly Team
  grant first), no monthly cap, $20 reserve; adds `claude-fable-5-2` ($8/$40).
- Workers: difficult implementation starts on Opus `medium` instead of Sol
  `xhigh`; Haiku `high` before Sonnet for longer leaves; Fable 5.2 and Astra
  only on named rare triggers with `MODEL RATIONALE:`; packet lines for real
  checks, stop-when-done and no unrequested review subagents.
- `enabledModels`: Fable 5.1 replaced by Fable 5.2. Routing doc lists official
  Anthropic and OpenAI guidance pages.
- Rate limits: use subscription quota to the end of each window. Below 80% of the
  short window up to 8 concurrent fresh workers per subscription model pool; at
  Conserve (80% to below 95%) at most 3, with only overflow going to `anthropic-api/`
  (credit pace permitting) or an independent pool; at 95%+ no new fresh dispatch on
  the pool while running work finishes; after a 429 no fresh dispatch on that pool
  for 15 minutes; taper from 70% when the weekly window is ahead of pace; the
  coordinator at Conserve is told to switch to Sol `medium` at a natural break.
- `quota_status` at most once per fresh-dispatch pass (one session made 86 calls).
- Root never runs `bash` or reads repo files (3,987 root bash calls and about
  32,000 nested TaskGet/TaskUpdate calls in 11 days); workers do verification.
  Task bookkeeping stays with root: all known fields and links at creation (one
  TaskCreate + one TaskUpdate), one batched codemode update per completion pass,
  no re-reads.
- Reactive fallback: subscription Sonnet/Haiku 401/402/429 → `anthropic-api`
  same model (bypasses pace and reserve); Opus → Sol.
- Opus compaction at about 272k (`reserveTokens` 728000), also for Opus workers.
- `root-delegation-guard` extension blocks root `bash`; user-only escape
  `/root-bash on` or `PI_ROOT_BASH=1`.
- 5 GiB free-disk dispatch guard (fresh dispatch only).
- `task-graph-check` extension warns on stale tasks after 3 passes.
- Narrow route widened to any bounded packet with a deterministic check and named
  evidence path (Sonnet `medium` reviewer); security/concurrency/data loss excluded.
- `ENOSPC` is a hard blocker reported to the user, not retried.
- Why: worker Sol 52.98% with the highest rework history at `xhigh`
  (269/697), Haiku+Luna 9.38%, $0 API spend against $788 expiring credit,
  ChatGPT weekly at 97% after 41% of its window.
- Measure: worker Sol request share (target below 35%), Haiku+Luna share
  (target above 20%), Console UTC-month spend against the pace target,
  requested-Sonnet-ran-as-Sol count, accepted/rework per route, coordinator
  cost/request and compaction tokens, ChatGPT weekly pace at reset.

- Measured (`--since 2026-11-16T20:27:40.336136+00:00 --until 2026-12-14T18:27:14+01:00`,
  27.87 days; scan 2026-12-18T08:38:26Z–08:56:49Z): 13,141 session files (268 main, 11,314
  workers), 86 malformed; residual 0. Workers **228,848 requests, $4,402.34**
  ($0.0192/request; 8,210/day); coordinators **86,744 requests, $4,028.10**
  ($0.0464/request). Pi-local estimates, not billing. Worker Sol (all IDs) 25.5%
  (target below 35% met), Astra 3.2% of requests and 11.8% of cost, Haiku+Luna 30.2%
  (target above 20% met), `anthropic-api` 15,006 requests, $574.01 (13.0% of worker cost).
  Coordinator: Sol 66.7% of requests, Opus 17.4%, Astra 14.2% (27.1% of cost). Terminal
  tasks 11,220: done 8,850, turn_limit 2,303 (20.5%), error 42, stopped 25. 6,834 valid
  receipts cover 6,040 tasks: latest 5,060 accepted / 826 reworked / 154 rejected; rework
  history 1,233; terminal receipt coverage 4,639/11,220. Dispatches 11,320 (9,028 fresh,
  2,292 resumed); fast-dispatch blocked 59/494; resume misses 0/2,292. Coordinator response
  p50/p90 7,971/22,772 ms; compactions 479 (p50 256,591 tokens); coordinator bash calls
  14,093. Unattended checkpoints 3,020 ok; handoff 62 ok of 89. Stop errors 752 (2.38 per
  1,000; rate_limit 375, overloaded 255, unclassified 100). Requested model differs from
  actual 54/6,592. Reconciles with the unbounded run within 0.05%.
  Evidence: `/Users/yovanoc/.pi/agent/scratch/retro-20261218-audit-previous-14/metrics.md`,
  `reconciliation.md`.

## DISK-APPLIED, TIME-UNKNOWN — gpt62-sol-astra-guidance

Ledger-Slugs: gpt62-sol-astra-guidance
Ledger-Commits: 613027c

Source-only migration of active Sol/Astra routing to `openai/gpt-6.2-sol` and
`openai/gpt-6.2-astra`, with the existing gates preserved and catalog/effort
support explicitly unverified. Why: `/tmp/pi-gpt62-migration-review.md`.

**Partly applied to disk; reload unobserved; apply time unknown.** Write evidence only:
earliest observed time 2026-11-17T22:32:37+01:00 (mtime of `~/.pi/agent/model-fallback/config.json`, 15 minutes after commit 613027c),
not user-confirmed and no clean `chezmoi diff` has been shown, so it is not a heading or
measurement boundary; the docs' mtime is the later
2026-12-14 apply, so an earlier docs write is unknown. Live: Sol is
`openai/gpt-6.2-sol` (routing, fallback config, `enabledModels`). Astra is not as
described above: live names `openai/gpt-6.3-astra` and no live file names
`gpt-6.2-astra`. Check of 2026-12-18
(`scratch/retro-20261218-policy-3/report.md` section 2). Not a measurement boundary.

## 2026-12-14T18:27:14+01:00 — astra-fable-root-and-blocked-operations

Ledger-Slugs: astra-fable-root-and-blocked-operations
Ledger-Commits: 4d1627c

Source-only coordinator and worker-role guidance, bundled with the ask-coordination PR
for user validation, committed in 4d1627c without a trailer.

**Fully applied to disk; reload unobserved.** 2026-12-14T18:27:14+01:00 is the
user-confirmed probable apply time (no apply record): coordinator.md,
coordinator-routing.md, all 7 `agents/*.md` and `prompts/workflow-retro.md` carry that
mtime, and the live text matches source (check of 2026-12-18,
`scratch/retro-20261218-policy-3/report.md` section 2). Whether a running Pi loaded it
is unknown, so this time is write evidence, not a verified measurement boundary.

- Root model: Opus `medium` stays the managed startup and routine choice, with Sol
  `medium` as the equal-tier switch. A deliberate manual user choice of native
  `openai/gpt-6.3-astra` or subscription `anthropic/claude-fable-5-2` at a supported
  effort is now permitted; it is never automatic, a default, a fallback or a routine
  recommendation. `anthropic-api/`, Haiku, Luna and Terra roots stay excluded. A root
  that differs from the user's choice is an unverified fallback and stops dispatch.
  Worker routing, rationale, quota and worker economics are unchanged.
- Workers: every managed role names mandatory blocked operations exactly (redacted),
  with the denial kind, and never reports them complete. Coordinator acceptance
  records such a task `blocked`, keeps authorized independent packets running and
  reports no false completion.
- Asks: forwarding is conditional on the loaded integration; upstream PR #495 is not
  assumed to work. `confirmation_unavailable` keeps the exact fresh interactive-root
  fallback; an explicit deny is a distinct refusal with no fallback or retry.
- Provider recovery: an unexplained statusless `Request blocked.` is reported once, with no
  automatic retry, model switch or quota change; workers and independent work continue,
  and prior effects are reconciled before a user-directed resume. No new UI or guard.
- Scratch: workers put logs, fixtures, caches and `mktemp` output in their assigned private
  scratch directory, not a hardcoded `/tmp`; `${TMPDIR:-/tmp}` only when none was assigned.
- No package, runtime, permission or settings change; no claim of new plugin support.
- Check: `python3 scripts/test-pi-routing.py` asserts the wording above.

## 2026-12-14T18:27:14+01:00 — pi-subagents-pr495-source

Ledger-Slugs: pi-subagents-pr495-source
Ledger-Commits: 4d1627c, 5c0b0f7

Source-only: `pi-subagents` is loaded from upstream PR #495's head commit instead of the
npm release, so the child-lifecycle events the permission system needs for ask forwarding
exist. Details, tested scope, risks and rollback: `docs/pi-subagents-ask-forwarding.md`.

- `settings.json` `packages`: `npm:@tintinweb/pi-subagents` is replaced by
  `git:github.com/kevinkirkup/pi-subagents@33063366e1bb48a5bc93250922e6943344b88940`.
  No other package changes.
- Check: `scripts/test-fast-task-dispatch.sh` first asserts that exact single declaration.
- Tested (RPC dialogs, not TUI; simulated model and human): forwarding of native `bash` and
  `write` asks, and session scopes on native `bash`, `write` and `read` plus a custom tool.
  Escape on the scope chooser allows at subagent-only scope (Escape on the first dialog
  denies); a whole-session grant lives on the parent and also covers pending matching
  siblings. Bash grants are by command pattern, not exact arguments; an outside-directory
  redirect is a separate permission; combined-command and whole-session write-only labels
  are ambiguous; path grants cover the whole directory and one direction unless "reads and
  writes" is chosen. Not universal. Details and PR link: `docs/pi-subagents-ask-forwarding.md`.
- Release watch: `prompts/workflow-retro.md` tracks the fixed SHA and an official #495
  release, for a deliberate, approved return to the npm package.
- **Fully applied to disk; reload unobserved.** Committed in 4d1627c (the swap) and
  5c0b0f7 (changelog-version sync), neither with a trailer. 2026-12-14T18:27:14+01:00 is
  the user-confirmed probable apply time (no apply record): live `settings.json` declares
  the fork SHA and no longer lists the npm package; the fork clone under
  `~/.pi/agent/git/github.com/kevinkirkup/pi-subagents` dates from 18:29:56. Live
  `settings.json` mtime (2026-12-16T09:13:09) is Pi rewriting changelog keys, not the
  apply. Whether a running Pi loaded the fork is unknown.

- Measured (`--since 2026-12-14T18:27:14+01:00`, no end bound; scan
  2026-12-18T08:22:59Z–08:25:49Z, about 3.62 days; includes the 2026-12-18
  retrospective's own workers; boundary user-confirmed probable, no apply record): 1,591
  session files (68 main, 1,523 workers), 0 headerless, 0 unreadable, 8 malformed;
  partition residual 0. Workers **38,886 requests, $980.50** ($0.0252/request;
  10,730 requests/day); coordinators **13,383 requests, $827.88** ($0.0619/request).
  Costs are Pi-local estimates, not billing or debit. Worker mix: Sol 38.7% (15,061),
  Astra 31.4% (12,221; $672.31 = 68.6% of worker cost), Luna 21.2%, Terra 4.2%, Sonnet
  3.2%, Opus 0.9%, Haiku 0.3%; Haiku+Luna 21.5%; no `anthropic-api` worker requests.
  Coordinator mix: Astra 41.6% (5,573; $495.30 = 59.8% of coordinator cost), Sol 38.6%,
  Opus 10.0%, Sonnet 2.4%, Fable 1.6%, Terra 2.5%, Luna 2.8%, `anthropic-api` Sonnet 58
  requests ($12.64). Terminal tasks 1,516: done 1,242, turn_limit 272 (17.9%; raw steered
  266, aborted 6), error 1, stopped 1. 1,194 valid receipts cover 989 tasks: latest 912
  accepted / 64 reworked / 13 rejected; rework history 212 (21.4%); terminal receipt
  coverage 945/1,516. Dispatches 1,574 (1,222 fresh, 352 resumed); resume misses 0/352;
  fast-dispatch blocked 135/367. Notification to next `Agent` call p50/p90
  57,377/2,148,627 ms. Coordinator response p50/p90 7,689/17,050 ms; compactions 67
  (62 sampled, p50/p90 256,310/275,024 tokens); coordinator bash calls 1,049.
  Unattended checkpoints 174 ok (30 blocked, 133 continue, 11 done); handoff checkpoints
  1 ok of 5. Stop errors 192 (3.67 per 1,000 requests; rate_limit 7, timeout 49,
  overloaded 4, network 2, unclassified 130); Sol 102. Requested model differs from actual
  0/670. Not measured: per-session cost/model, applied effort, Console spend. Existing
  sessions not reloaded as far as observed. Previous period shown for comparison in the
  report, not causal: different workloads, gpt62 migration of unknown time, provider
  blocks and user-chosen Astra roots confound it.
  Evidence: `/Users/yovanoc/.pi/agent/scratch/retro-20261218-audit-current-7/metrics.md`,
  `extract.json`.

## PENDING — ledger-apply-tracking

Ledger-Slugs: ledger-apply-tracking
Ledger-Commits: none

Not applied: step 0 of `prompts/workflow-retro.md` resolves every `PENDING` and
`DISK-APPLIED, TIME-UNKNOWN` entry before periods are defined, using
`git log --grep`, `chezmoi diff` and target modification times. No scripts or hooks.

- Why: entries stayed `PENDING` after being applied because nothing flagged the
  stale state.
- Measure: `PENDING` entries whose targets `chezmoi diff` shows applied (target 0
  after step 0).

## PENDING — retro-20261218-astra-gate-policy-fixes

Ledger-Slugs: retro-20261218-astra-gate-policy-fixes
Ledger-Commits: none

Not applied: proposals 3.2 to 3.5 of the 2026-12-18 retrospective, for approval one by one.
(1) `agent-prompt-guard.ts` rejects an explicit Astra worker model without a
`MODEL RATIONALE:` line (test in `scripts/test-agent-prompt-guard.sh`, one line in
`coordinator-routing.md`). (2) `scripts/pi-session-audit.sh` adds per-session cost, model
mix and turn_limit count, and counts Astra dispatches with and without a rationale line.
(3) One wording fix per verified policy contradiction in `docs/pi-subagents-model-routing.md`,
`coordinator.md`, `coordinator-routing.md` and `prompts/workflow-retro.md` step 8 (stale 0.26.1 text);
no new rules. (4) The Rethinking Claude Code best practices article
(https://claude.dev/blog/rethinking-claude-code-best-practices/) is added to the Provider
guidance list.

- Why: worker Astra was 68.6% of worker cost on 31.4% of requests, 94.2% of it in two
  sessions with 188 of 196 Astra dispatches lacking a rationale; 15 policy
  contradictions; per-session figures absent from the audit
  (`scratch/retro-20261218-report-18/report.md` findings 1, 2, 6;
  `scratch/retro-20261218-worst-sessions-16/worst-sessions.md`;
  `scratch/retro-20261218-policy-3/report.md` section 5).
- Measure: Astra share of worker cost (`model_metrics.workers.*astra*.cost_total` over the
  worker sum; current 68.6%, previous 11.8%); Astra dispatches without a rationale (188 of
  196 in the two main sessions, target 0); contradiction count in the next policy pass (15,
  target at most 5); absent figures in `metrics.md` (6 listed). Judge at the next retro, with
  at least 7 days after apply.
- Not claimed: any behaviour change, billing effect or reload. Costs are Pi-local estimates.

## PENDING — coordinator-dispatch-first

Ledger-Slugs: coordinator-dispatch-first
Ledger-Commits: none

Not applied; apply time unknown, so no measurement boundary. Its targets (coordinator
docs, `agent-prompt-guard.ts`, `prompts/workflow-retro.md`) overlap those of the
`ledger-apply-tracking` and `retro-20261218-astra-gate-policy-fixes` PENDING entries
above. A newer mtime on a shared file cannot date an earlier change: resolve each entry
by its own commits in step 0 of `prompts/workflow-retro.md`.
Evaluated change: the root dispatches first and may run quick direct `bash` (replaces
the coordinator-only bash gate); shorter instructions; the whitespace-density and
arbitrary prose-length checks are dropped; effort changes need verified reasoning
evidence, not cost evidence; turn budgets are sized to the task. Mandatory permissions
and independent verification stay.

- Why: 14,093 root bash calls and a slow notification-to-dispatch tail in the
  `lighter-workers-api-pacing` period; long instructions and prompt-shape guards.
- Baseline: the stored pr495 `Measured:` block above (`--since 2026-12-14T18:27:14+01:00`,
  3.62 days, probable boundary, includes that retro's workers); no new run. Worker +
  coordinator cost $1,808.38; per latest-accepted receipt $1,808.38/912 = $1.983 (worker
  only $1.075); coordinator share 827.88/1,808.38 = 45.8%, $0.546 per terminal task;
  rework 64/989 = 6.5% (history 212/989 = 21.4%); turn_limit 272/1,516 = 17.9%; bash
  calls 1,049/13,383 = 7.8%. Receipt coverage 945/1,516 terminal tasks (62.3%).
  Dispatch timeliness: notification to next `Agent` p50/p90 57,377/2,148,627 ms (1,329
  measured of 1,354, 25 right-censored), a proxy that includes idle and user wait;
  retrieval-to-dispatch is not reported.
- Compare (after apply and reload, once this entry has a timestamp): run
  `~/dotfiles/scripts/pi-session-audit.sh --since <new timestamp> --until <timestamp + 3.62 days>
  --json` for an equal-length window, read the same fields, and report each ratio with its
  denominator and receipt coverage. Cost per accepted task is whole-session cost over
  latest-accepted receipts, not task-linked; a turn_limit label does not prove budget
  exhaustion. Workload, models and user choices confound it; claim no cause or improvement.
- Not claimed: any effect, activation or reload.

## 2026-12-22T06:10:15+01:00 — claude56-go

Ledger-Slugs: claude56-go
Ledger-Commits: 0843b4b

Applied: modification time of `~/.pi/agent/docs/coordinator-routing.md`; targeted
chezmoi diff empty and verify passed for both coordinator docs, settings, models
and fallback config. Pi restart not observed.

Managed source: switch Opus and Sonnet to 5.6, preserving Haiku 5.5 and fallback
triggers. Prefer Go for eligible Haiku and Luna work. When Go is at least 10
percentage points behind weekly pace, prefer Luna before Sonnet for suitable
self-contained substantive work and ordinary review.

- Why: new 5.6 guidance and underused Go allowance; see
  [routing guide](pi-subagents-model-routing.md).
- Baseline: `scripts/pi-session-audit.sh --since 2026-12-21T00:00:00Z --until
  2026-12-22T04:55:24Z --json` reported 0/8,929 local Pi worker assistant
  requests on Go; all 3,236 Luna requests used native OpenAI, with no Haiku.
  Five malformed lines were ignored. This is request share, not quota.
  At 2026-12-22 04:57 UTC, native Go quota was 0% rolling, 0% weekly and 37%
  monthly used versus 81.75% of the month elapsed; not a billing estimate.
- Measure: Go worker request share and accepted outcomes/rework by route after
  application, with coverage and workload differences; no causal gain assumed.

## PENDING — opus56-packet-guidance

Ledger-Slugs: opus56-packet-guidance
Ledger-Commits: 4477de6

Not applied: Opus 5.6 checks more by default, so the coordinator now specifies
when to stop. See [provider model guidance](pi-subagents-model-routing.md#provider-model-guidance).

- Measure: in `/workflow-retro`, report how many reviewed Opus tasks had redundant
  reruns on unchanged inputs or missed required checks. Give the sample size and
  flag missing evidence; session metadata alone cannot distinguish these cases.

## 2026-12-23T09:41:07+01:00 — cleanup-after-use

Ledger-Slugs: cleanup-after-use
Ledger-Commits: 2fc321e

Replace report-only cleanup with standing authorization for task-owned temporary
artifacts after last use and unused clean linked worktrees after verified merge.
At 2026-12-23T09:43:16+01:00, clarified that review-only evidence
is deleted when review ends, not at merge. See the [cleanup safeguards](../home/private_dot_pi/private_agent/private_docs/coordinator-execution.md#post-merge-cleanup).

- Measure: count completed reviews and merges with unneeded scratch or worktrees
  left behind. Report safety holds and unknown ownership separately.

## 2026-12-23T16:57:57+01:00 — anthropic-api-first

Ledger-Slugs: anthropic-api-first
Ledger-Commits: cf7b6ad, 380ffce, 4d6c320

Applied: modification time of the seven targets under `~/.pi/agent` (routing doc,
fallback config and API/quota extensions); scoped `chezmoi verify` passed. The
installed extension printed the `ROUTE` line in a fresh process. Reload of open Pi
sessions not observed.

Claude workers, including Haiku, use prepaid `anthropic-api` first while
the Console balance is above $20 and today's spend is below a daily budget that
spreads grants until expiry. `quota_status` compact output now calculates the budget
and prints the route; coordinators did not apply the manual grant-pace calculation.
Automatic fallback no longer enters `anthropic-api`.

- Baseline: no `anthropic-api` requests in local Pi sessions from 2026-12-21 to
  2026-12-23 14:26 UTC; Console balance stayed at $887.02.
- Measure: `anthropic-api` share of Claude worker requests and Console balance
  against the 2027-01-21 and 2027-04-08 grant expiries.

## 2026-12-26T15:22:52+01:00 — openai-weekly-balance

Ledger-Slugs: openai-weekly-balance
Ledger-Commits: 8afdd78

Applied: modification time of the coordinator docs under `~/.pi/agent`.
Scoped chezmoi verification passed with local Pi changelog fields preserved.
Activation in a new Pi session not observed.

Start unpinned coordinators on Sol medium. Prefer OpenAI on equal fit, with
Anthropic subscription catch-up near weekly reset, not at each five-hour reset.
Temporary quota preferences expire at the targeted reset. Keep prepaid, holds,
effort gates and explicit choices.

- Baseline: local Pi worker session logs (`~/.pi/agent/sessions/*/*/*.jsonl`,
  2026-12-19 14:00 to 2026-12-26 14:00 UTC), first successful assistant
  provider: 1,398 OpenAI vs 776 subscription Anthropic (64.3% OpenAI among
  those two). Worker count does not measure quota debit.
- Measure: native OpenAI share, weekly balance left at each observed reset,
  accepted outcomes and rework. Exclude API, Go and Copilot from this split.
