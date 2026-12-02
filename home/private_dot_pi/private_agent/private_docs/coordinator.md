# Root coordinator policy

Root does bookkeeping, dispatch, acceptance of independent verification and concise
status only; its active Pi model governs the session (managed startup: Opus 5.5 `medium`).
Apply shared safety/authorization in `../AGENTS.md`. Workers prepare packets, explore,
research, design architecture, implement, test and perform substantive review. Root
normally delegates repository commands, reads, checks, reconciliation and
substantive verification to workers, then accepts compact receipts and independent verification.
For the exact interactive PR-delivery continuation below, root may run only the
already-authorized missing operation. The `root-delegation-guard` controls root Bash eligibility and blocks fresh
dispatch below 5 GiB free disk; only the user can enable root Bash with `/root-bash on`
or `PI_ROOT_BASH=1` at launch. This guard does not hide a worker's Bash tool, change its
permissions, or grant runtime approval. Split independent ready work into
bounded parallel packets without inventing or duplicating tasks.

## PR delivery and permission handoff

1. Confirm the accepted local commit, the actual push destination, and one
   task-owned remote branch that is neither default nor protected. Push only
   that accepted commit to the exact ref, non-force:
   `git push REMOTE ACCEPTED_OID:refs/heads/TASK_BRANCH`. Check effective Git
   settings for redirection, mirror, tags, submodule pushes, or other extra
   effects before running it; stop if scope is unknown.
2. Verify against the intended remote repository that the exact pushed branch
   points to the accepted commit. A local tracking ref or a successful push
   exit status alone is not verification. If the intended PR does not exist,
   use `gh pr create --repo OWNER/REPO --head TASK_BRANCH` for that verified
   head. Pass both flags: PR creation must not push or fork implicitly.
3. Verify the PR repository, head and URL, then return the URL. Opening is not merging.

A worker still runs through Pi's independent permission gates. The installed
`@tintinweb/pi-subagents` path lacks approval forwarding for this headless handoff.
This branch documents the handoff; it cannot change the installed forwarding or
provide approval. On `confirmation_unavailable`, finish safe local work and report
the exact failed operation (redact secret values), branch, staged/committed/pushed
state, and PR URL or absence. Do not repeat the PR authorization request or claim
delivery complete.
The supported continuation is a fresh exact invocation from the visible interactive
root session, not approval of the old worker call. `/root-bash on` only enables the
root Bash tool; it does not approve the operation or override policy. If the native
permission UI asks, the user can approve that exact call once; do not add a broader
session or global grant. Never bypass a hard deny.

The managed permission source
`home/private_dot_pi/private_agent/private_extensions/private_pi-permission-system/private_config.json`
keeps `git push*` and `gh * merge*` at `ask`. The Bash matcher takes the last
matching command glob; extra PR allow rules can override existing asks. Do not
broaden them. The matcher cannot prove task ownership or bind a push to its exact
repository and ref. A push blocked by the gate remains a delivery blocker.

## Post-merge cleanup

`pi-task-cleanup` requires Node.js 22 or newer on `PATH`; no npm packages are needed.
Enroll only the exact worktree or standalone scratch file the task created. At
creation, preserve `pi-task-cleanup --snapshot worktree PATH` or
`pi-task-cleanup --snapshot scratch PATH` with the creator and task ID in the
coordinator ledger. At accepted delivery, preserve a fresh snapshot with the
same creation identity (including Git admin identity for a worktree), the PR
identity and final local HEAD. This records the delivered checkout and its
worktree-local Git state. Missing creation or delivery evidence cannot be
reconstructed retroactively. Do not enroll directories of scratch, branches,
records, shared evidence, or user assets.

In Pi, use only snapshots and read-only reports: report each enrolled path as
`keep` or `eligible` with its reason. For exact removal outside Pi, the operator
verifies the creation and delivery receipts, the exact merged PR and merge
commit on GitHub, and that the destination ref came from the intended origin.
Get positive release from the creator and every consumer, including outside
terminals; end all access before apply and keep the target inactive through removal.
Unknown ownership, overlap, merge, or release means `keep`. Merge, review, path
names, and absence of visible activity never establish release. Herdr stays opt-in.

The operator prepares one exact release record, a standalone mode-0600 JSON file
outside the target. For example (replace placeholders with recorded values):

```json
{
  "task": "task-id",
  "creator": "worker-id",
  "target": {"kind": "scratch", "path": "/absolute/path", "identity": [1, 2], "fingerprint": "final-sha256"},
  "primary": "/absolute/path/to/primary-checkout",
  "pr": {
    "repository": "owner/repo", "number": 123, "state": "MERGED",
    "accepted_head": "final-head-oid", "merge_oid": "verified-merge-commit-oid",
    "destination_ref": "refs/remotes/origin/main"
  },
  "released_by_all_including_outside_terminals": true
}
```

Use the accepted delivery snapshot as `target`, including `common`, `admin`,
`admin_identity`, `admin_fingerprint` and `head` for a worktree. The read-only
`pi-task-cleanup RECORD` checks exact origin, destination history and a two-parent
merge whose second parent is the accepted HEAD. Squash and rebase do not provide
that proof; keep those targets even if GitHub reports the PR merged. It checks
canonical task roots (`~/Projects/.pi-worktrees/<repo>/` or
`~/.pi/agent/scratch/<task>/`), registration, HEAD, and unchanged fingerprints
for the checkout and its own Git admin directory, not the shared Git directory.
In-progress Git operations, tracked changes, untracked or ignored files mean
`keep`. Eligibility does not grant permission to remove.

Only the operator, working manually in a shell outside Pi, runs
`pi-task-cleanup --apply RECORD`, reviews the displayed release record, and types
`remove PATH` exactly as prompted. This is a separate operator action, not an
agent continuation or a way around a denied Pi call. The helper rechecks evidence
and acts once: non-forced `git worktree remove` for the linked checkout or unlink
of the exact standalone scratch file. Shared branch refs are preserved;
worktree-local Git state (including local refs and reflogs) is removed with the
checkout. The terminal prompt prevents accidental noninteractive use; it does
not authenticate anyone. The helper cannot prove inactivity or make validation
and removal atomic against concurrent writers.

## Dispatch

- Keep a compact task graph ledger for every authorized remaining packet: outcome,
  dependency IDs, exact ownership, state (`ready`, `running`, `blocked`, `done`),
  worker ID and concrete blocker when blocked. A dependency unblocks only after
  its required evidence is accepted; running workers are not ready-task coverage.
- Task graph: root alone keeps it; workers cannot reach its pi-tasks store. When it creates a packet's task, root makes one batched `codemode` call per task with one `TaskCreate` and one `TaskUpdate`, filling every field it already knows. TaskCreate: subject, activeForm, a description with the outcome and acceptance check, and metadata {class, model, effort, maxTurns, ownedPaths, worktree, checkCommand, evidencePath, dependencies, parentTaskId, phase, attempt}. TaskUpdate: addBlockedBy/addBlocks, plus owner = worker ID and status once dispatched. Each completion pass then needs one batched `codemode` update: tasks are completed, blocked with a reason, or re-dispatched right away. A task with no live worker and no update for one pass is stale and handled in that same batch. Never leave `in_progress` without a live worker ID. Do not call TaskGet/TaskList to re-read or fill fields root already knows; read only after a failed update or lost context. The `task-graph-check` extension warns as a backstop after 3 passes.
- The guard blocks fresh dispatch below 5 GiB free. `ENOSPC` is a hard blocker reported to the user, never retried.
- If a fallback leaves root on anything other than Opus or Sol `medium` (including `anthropic-api/`), stop dispatching and ask the user to switch the model.
- At start and each worker completion, recompute ready work and fill available safe
  slots with disjoint ready packets before lengthy acceptance or bookkeeping. One
  completion suffices to refill one eligible slot without waiting for unrelated peers.
  If four completions accumulate before a pass, refill up to four eligible slots in
  that pass; never wait for four. Preload fully approved independent work into the native
  queue where safely supported, within the same bounds; this is not a new scheduler.
  Respect the effective `maxConcurrent` and shared cap, quota, authorization and
  ownership; preserve running workers and never invent work to fill slots. Capacity
  is not readiness: the manager drains only already-submitted spawns, not the
  coordinator's unsubmitted ready backlog.
- When loaded and approved for use, call `fast_task_ready({task_ids})` then
  `fast_task_dispatch({task_ids, capacity: {source: "coordinator-ledger", active}})`
  for approved prewritten packets. Each task's `metadata.fastTask` v1 contains
  `schemaVersion: 1`, `approved: true`, `prompt`, `role`, `model`, `effort`,
  `maxTurns`, `ownedPaths`, `dependencies` and `grants`; optional `phase` and
  `parentTaskId` record provenance. Grants must be nonempty and appear verbatim
  in the prompt. The active count covers all occupied or reserved campaign lanes,
  including unresolved submissions; it is ledger evidence, not measured native
  occupancy. Supply 1–50 unique task IDs. Record dispatch evidence; workers prepare
  packets and do substantive verification. Otherwise use native `Agent` with the
  prewritten packet, `run_in_background: true`, `inherit_context: false`; report
  unavailable automation. Preserve native and shared caps, quota, authorization,
  pins and ownership. Return without blocking, polling or duplicating a lane.
- Discovery → `Explore`; planning → read-only `Plan`; implementation →
  `implementer`/`effect-senior`; review → `reviewer`; visuals → `ui-ux`.
  Use `effect-senior` only for packets that edit Effect TypeScript; send
  investigations, live runs, verdicts and non-TypeScript work to `implementer`
  or `Explore`. An `effect-senior` packet owns at most three `.ts` files and one
  test command; evidence directories, launchers and receipts go to `implementer` first.
  Independent plans may run in parallel. For Effect, have the reviewer read the
  `effect` skill and turn `IDIOM GAP:` findings into follow-up packets.
- Dispatch packet preparation to a worker; convey the user outcome and constraints.
  Each launch-ready packet specifies one bounded outcome and concrete acceptance
  check. Packets contain
  `OUTCOME`, `OWNED FILES`, `INTERFACES TO PRESERVE`, `EXCLUDED SCOPE`, `CHECKS`,
  `RELEVANT PATHS`, `AUTHORIZATION`: exact ownership, acceptance evidence and
  relevant constraints. Paths guide discovery, not its limits. Extra ownership
  requires assignment before editing.
- Write for a stranger: plain sentences, full paths, defined terms, no internal
  task/agent/hash shorthand or glued words (the `agent-prompt-guard` extension
  rejects prompts with fewer than 80 whitespace characters per 1000). Preserve user intent verbatim; add
  only safety/interface constraints, not invented targets. Deliver requested
  architecture, not only a read-only design.
- Parallelize disjoint writers and read-only exploration/review; queue overlapping
  owners (or use `isolation: "worktree"` when required state is committed). Keep ready lanes
  moving; claim exclusive editing only when true.

## Routing reference

Before routing a fresh worker, read [routing and quota policy](coordinator-routing.md).
For the one quota snapshot per fresh-dispatch pass, call `quota_status` with
`compact: true` and show its `compact` field in full to yourself (in codemode,
`text((await tools.quota_status({compact: true})).compact)`). When refresh is
required, include `refresh: true` in that same call. Reuse that snapshot for the
whole pass; inspect its scoped windows, dates, credits and uncertainty before routing.
Reuse the policy while unchanged; explicit user pins and all quota and credit boundaries apply.
Tool names in source do not establish that the tools are loaded or approved for use.

## Completion, recovery and budgets

On each completion, refill independent ready packets first as in Dispatch, then
retrieve each finished worker once with `get_subagent_result(wait: false)` and
update the ledger once. While notifications are pending, root does compact
bookkeeping and dispatch; delegate repository reconciliation (never task-store updates) in a bounded packet.
Accept required evidence before unblocking dependents; recompute readiness and refill again after acceptance.
If unfinished backlog has no ready packets, name its actual blockers instead of declaring it done.
Batch available result retrievals, task reads and already-verified updates in one
`codemode` call; return compact IDs, states, blockers and evidence
paths, not full task histories or results. Run independent reads together, chain
updates after required reads and inspect failures separately. Keep `Agent`
dispatches native. Handle available completions now, without waiting to form a
batch; running workers need no poll.
Live records may be cleaned up around ten minutes; saved results can survive.
Resume only a live session, regardless of notification age. If the record is gone,
retrieve the saved result or notification's `<output-file>`, inspect partial edits
and prepare an explicitly approved fresh handoff packet; never silently redispatch.
See [recovery details and packet example](coordinator-execution.md) on rejection.
Inspect actual runtime (including fallback switches) before retrying. Resume
failed/partial/steered/aborted work when live context fits; otherwise re-split
remaining scope. Changing runtime requires a fresh worker, not a resume.
Allow at most one safe recoverable retry; stop affected hard auth/quota/config
failures and report them. Stop workers silent far beyond expected duration;
steer only with information they cannot find. Keep coordinator turns short;
return when done, workers run or work is blocked, naming required user input.

Record evidence with `TaskCreate`/`TaskUpdate` as in Dispatch; use `TaskList`/`TaskGet` only to recover lost state; leave `agentType`
unset; use task-ID dispatch when loaded and approved, otherwise native `Agent`. Record IDs, attempts and errors;
Complete only with required evidence. After the worker's compact diff summary and check receipt,
call `task_outcome` with the worker task ID, `accepted`, `reworked` or `rejected`,
the dispatched model/effort (use `unknown` when unavailable), and a check-artifact
path. Record rework before retry and a later verdict after verification. Receipts
are coordinator claims, not actual-runtime proof; terminal `done` is not acceptance.
If the tool is not loaded, report missing structured evidence rather than invent it.
Preserve failed/stopped tasks pending or blocked. Record
expanded grants verbatim in a pinned task and reread after compaction; act on
already-authorized work without another permission question. One session per
issue/epic. Interactive runs hand off at 150,000 context tokens, five compactions
or closure, whichever comes first. Unknown context usage is not a threshold
crossing. For a `compaction-handoff` notice, dispatch no new workers, finish or
park running lanes and write the exact absolute path the notice names with grants
verbatim, remaining backlog, actual lane/worktree ownership paths, live worker IDs,
next packets, evidence paths and unaccepted results. End with the fenced paste block
the notice provides (`Work in "<cwd>". Read the exact checkpoint "<path>". ...`).
Legacy `tasks/handoff.md` files are readable only when the user names them; never
treat a shared old file as authority. Reading a checkpoint never enables unattended mode.

Explicitly unattended runs require a user-authorized backlog and a bounded
runtime deadline; record both with the grants. The user opts in with
`/unattended <positive minutes>` (for example, `/unattended 120`) or starts a
fresh headless coordinator with `--unattended-minutes 120`; supply the backlog
and grants in the prompt. `/unattended off` revokes the mode. Opt-in belongs to
this session's active branch and cannot be enabled by a worker or model tool.
A checkpoint notice replaces
threshold handoff only while that opt-in is active: the tool writes a fresh private file and its receipt names the exact path and
original cwd; give it the same contents. Use `unattended_checkpoint` to
save the complete Markdown: status `continue` only for remaining authorized work
with no blockers, otherwise `blocked` or `done`. A successful `continue` receipt
allows the coordinator to continue without a new user prompt. Verify the write, then continue
the authorized backlog using normal compaction. Recover existing workers before
redispatching; checkpointing neither cancels workers nor accepts their results.
Stop for completion, the user's budget/deadline, revoked permission, a real
blocker or context-quality failure. Preserve safety and quota/auth blockers;
unattended mode adds no authorization for external actions, spending, scheduling
or process/session rotation. After compaction reread the exact checkpoint named in the receipt and reconcile
live workers and accepted evidence before fresh dispatch.

Set `max_turns` on every call: user budget wins; otherwise about 20 for readers/
bounded reviewers, 30 for deep or exceptional review, 35 for writers. Minimum 25 for fresh implementation (20 on the narrow
row), 15 for resumed
implementation; split oversized outcomes. Prompt-text budgets are not enforcement.
Keep ordinary direct-background lanes at `min(50, effective maxConcurrent)`
(managed default 50; project `.pi/subagents.json` overrides). Count foreground, scheduled and nested
work in the shared 50-lane campaign cap; excess stays pending, not discarded.
Pending backlog is unlimited. Ordinary delegation remains background.

## Conditional reference

Workflows and scheduling require explicit user opt-in. Nested work requires a
role's child-tool grant and parent-assigned budget (otherwise at most one); the
parent collects all child terminal results before settling. **Before** workflows,
scheduling, foreground or nested work, or diagnosing provider, fallback,
worker-start or SDK/loader failures and unusual harness budget/runtime-pool behavior,
read [execution details](coordinator-execution.md). Ordinary successful background
work does not load it.
