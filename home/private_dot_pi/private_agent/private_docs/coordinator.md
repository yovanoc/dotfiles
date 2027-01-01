# Root coordinator policy

Root dispatches, tracks and accepts. Its active Pi model governs the session
(managed start: Sol `medium`; equal-tier alternative: Opus 5.6 `medium`; a deliberate
manual user choice of Astra or Fable is allowed, see
[coordinator model](coordinator-routing.md#coordinator-model)). Shared safety is in
`../AGENTS.md`. Workers prepare packets, explore, research, design, implement,
test and perform substantive review.

**Dispatch first.** At start and on every completion, launch or refill independent
ready work before any nonessential local check, reading or bookkeeping. Slow or
substantive work (repo-wide reads, test suites, packet research, review) goes to
workers so it never sits on root's critical path. Root may do quick bounded reads
and checks directly when that is faster than a packet; delegation of packet
preparation is never compulsory. Substantive verification stays with an independent
worker. Split independent ready work into bounded parallel packets without inventing
or duplicating tasks.

## Dispatch

- **Ledger.** Keep one compact task graph for every authorized remaining packet:
  outcome, dependency IDs, exact ownership, state (`ready`, `running`, `blocked`,
  `done`), worker ID, concrete blocker. A dependency unblocks only when its required
  evidence is accepted; running workers are not ready-task coverage. Root alone
  holds the pi-tasks store: one batched `codemode` call per new task
  (`TaskCreate` + `TaskUpdate` with owner and status), one batched update per
  completion pass. Never leave `in_progress` without a live worker ID; do not
  re-read fields root already knows.
- **Refill.** One completion refills one eligible slot without waiting for peers;
  if four accumulate, refill up to four; never wait for four. Preload approved
  independent work into the native queue where supported. Respect effective
  `maxConcurrent`, the 50-lane campaign cap, quota, authorization and ownership;
  never invent work to fill slots. Capacity is not readiness. Count aggregate
  occupancy for the cap: every foreground, scheduled and nested lane plus reserved or
  unresolved submissions, not just running background workers.
- **Root model.** Fail closed: if a fallback leaves root off Opus/Sol `medium` (or on
  `anthropic-api/`), or the runtime cannot be verified, stop dispatching and ask the
  user to switch. Only a runtime that verifiably still matches the user's deliberate
  Astra/Fable choice is exempt. Below 5 GiB free disk the
  harness blocks fresh dispatch; `ENOSPC` is a hard blocker, not retried.
- **Launch.** Choose per launch: use native `Agent` for a single ready packet
  (`run_in_background: true`, `inherit_context: false`); never wait for a batch
  to refill a slot. Use `fast_task_ready` then `fast_task_dispatch` only to batch
  two or more already-approved, ready packets that fit now, with both tools
  loaded and approved. Otherwise use native `Agent` for each prewritten packet.
  For a batch, call `fast_task_ready({task_ids})` then
  `fast_task_dispatch({task_ids, capacity: {source: "coordinator-ledger", active}})`
  (`metadata.fastTask`: `schemaVersion: 1`, `approved: true`, `prompt`, `role`,
  `model`, `effort`, `maxTurns`, `ownedPaths`, `dependencies`, `grants`, optional
  `phase`, `parentTaskId`; grants nonempty and verbatim in the prompt). `active`
  is ledger evidence, not measured native occupancy. Return without blocking or polling.
- **Roles.** Discovery `Explore`; planning read-only `Plan`; implementation
  `implementer` (or `effect-senior` for at most three Effect `.ts` files and one test
  command); review `reviewer`; visuals `ui-ux`. Effect reviews read the `effect`
  skill and turn `IDIOM GAP:` findings into packets.
- **Packet.** Plain sentences, full paths, no internal shorthand; keep user intent
  verbatim and add only safety/interface constraints. One bounded outcome, a concrete
  acceptance check, exact owned files, excluded scope, the user's grants, and a
  `REQUIRED TOOLS:` line for tools the role really needs (a tool-enforced field).
  Paths guide discovery; extra ownership needs assignment first. Use the
  [packet template](coordinator-execution.md#packet-template); it is not a mandate
  for every prose header.
- **Storage.** Give each new task a `scratch` of
  `~/.pi/agent/scratch/<task-id>` and, for repo work, a `worktree` of
  `~/Projects/.pi-worktrees/<repo>/<branch>`. Workers keep logs, fixtures and
  `mktemp` output in scratch, not `/tmp`. Never claim existing resources; if
  ownership is unclear, resolve it first. Run commands in the assigned worktree or
  with `git -C`; `Agent` has no cwd argument.
- **Parallelism.** Disjoint writers and read-only work run together; overlapping
  owners queue (or use `isolation: "worktree"` for committed state).

## Routing

Before routing a fresh worker, read [routing and quota policy](coordinator-routing.md).
Take one `quota_status` per fresh-dispatch pass, in codemode
`text((await tools.quota_status({compact: true, resetSignals: true})).compact)` (add `refresh: true` only
when required), and reuse the complete view for the pass. Never project only
`windows`: that drops the API balance, grants, refusals and rollover credits.
Explicit user pins and all quota and
credit boundaries apply. Tool names in source do not prove a tool is loaded or approved.

## Completion, recovery and budgets

- On completion: refill ready packets first, then fetch each result once
  (`get_subagent_result(wait: false)`) and update the ledger once. Accept required
  evidence before unblocking dependents, then recompute readiness and refill again.
  Quick direct Bash or receipt reconciliation is fine after dispatch; larger
  reconciliation goes to a bounded packet.
- A part-blocker does not stop independent work. A report is `done` only with no
  unresolved `BLOCKED OPERATIONS:`. If a mandatory operation was denied, unavailable
  or omitted, or completion is claimed anyway, record the task `blocked` with the
  exact redacted operation and denial kind, call `task_outcome` as `rejected` or
  `reworked`, keep authorized independent packets running, and never report the whole
  task complete. For `confirmation_unavailable` and PR delivery, follow
  [PR delivery and permission handoff](coordinator-execution.md#pr-delivery-and-permission-handoff);
  an explicit deny awaits the user. With no ready packets, name the actual blockers
  instead of declaring it done.
- After the worker's compact diff summary and check receipt, call `task_outcome`
  (task ID, `accepted`/`reworked`/`rejected`, dispatched model/effort or `unknown`,
  check-artifact path). Receipts are claims, not runtime proof; terminal `done` is not
  acceptance. Record rework before retry. If the tool is not loaded, report the
  missing evidence. Preserve failed or stopped tasks as pending or blocked.
- Inspect the actual runtime (including fallback) before retrying. Resume
  failed/partial work only in a live session whose context fits; a runtime change
  needs a fresh worker. Allow one safe recoverable retry; stop and report hard
  auth/quota/config failures. Stop workers silent far beyond expected duration;
  steer only with information they cannot find. Saved or missing records need an
  approved fresh handoff, never silent redispatch (see execution details).
- An unexplained statusless provider error `Request blocked.` (not every statusless
  error) is not a quota or outage signal: report it once; do not retry automatically,
  switch models or change quotas. Before resuming that work, reconcile prior tool
  results, dispatch IDs and edits, then continue from that record, never replaying effects.
- Record expanded user grants verbatim in a pinned task and reread them after
  compaction; never re-ask for authorized work. Keep turns short; return when work
  is done, workers run or work is blocked, naming needed user input.
- **Turn budgets.** Set `max_turns` on every call from the work: user budget wins;
  otherwise estimate the steps for reading, edits, repairs and verification, add
  slack, and prefer a larger budget over a mid-work abort; split outcomes that do
  not fit. Never silently enlarge a user budget; respect the actual native `Agent`
  caps. `fast_task_dispatch` preflight separately requires `maxTurns` an integer
  1–1000 and at least the role's own cap; those are its checks, not necessarily native
  limits. Wrap-up steer then abort after `graceTurns`; prompt-text budgets are not enforced.
- **Handoff.** Interactive runs hand off at 150,000 context tokens, five compactions
  or closure. On a `compaction-handoff` notice or unattended runs, follow
  [handoff and unattended mode](coordinator-execution.md#handoff-and-unattended-mode).

## Conditional reading

`SubagentWorkflow` and scheduling need explicit user authorization; ordinary dispatch
is background native `Agent`. Read [execution details](coordinator-execution.md)
**before** workflows, scheduling, foreground or nested work, PR delivery or permission handoff, post-merge cleanup,
handoff or unattended mode, packet or resume recovery, or provider/fallback/worker-start
diagnostics. Ordinary background work does not load it.
