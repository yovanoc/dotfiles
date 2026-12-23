# Coordinator execution details

Read the section you need; this extends `coordinator.md`. The 50-lane campaign cap,
turn budgets and explicit-opt-in rules still apply.

## Non-default modes

- `SubagentWorkflow` only when the user explicitly requests a workflow; ordinary
  dispatch stays on native `Agent`. Workflow children use their own CPU-based limit.
- Scheduling needs explicit authorization; fires bypass `maxConcurrent` and stay
  session-scoped.
- Blocking foreground spawns use `maxConcurrentForeground` (zero is unlimited);
  ordinary delegation stays background.
- Nested children use neither runtime pool; depth is at most 2 and they count in the
  shared 50-lane cap. Use only the parent-assigned budget (otherwise one child). The
  parent must collect every child's terminal result before it settles. Only roles with
  `allowed_subagents` can spawn children.

## PR delivery and permission handoff

1. Confirm the accepted local commit, the actual push destination and one task-owned
   remote branch that is neither default nor protected. Push only that commit,
   non-force: `git push REMOTE ACCEPTED_OID:refs/heads/TASK_BRANCH`. Check effective
   Git settings for redirection, mirror, tags or submodule pushes first; stop if
   scope is unknown.
2. Verify on the intended remote that the branch points to the accepted commit (a
   tracking ref or push exit status is not verification). If no PR exists, run
   `gh pr create --repo OWNER/REPO --head TASK_BRANCH`; PR creation must not push or fork.
3. Verify the PR repository, head and URL, then return the URL. Opening is not merging.

A worker still runs through Pi's permission gates. Whether its ask reaches the user
depends on the loaded integration: the installed `pi-subagents` is a fork pinned to
0.27.0 plus PR #495's child-lifecycle events (plain npm lacks approval forwarding);
that plus the permission-system listener is unproven here until a test in the running
session shows the ask surfaces. Never assume forwarding works; this document cannot
change it or provide approval. On `confirmation_unavailable`, finish safe local work
and report the exact failed operation (secrets redacted), branch,
staged/committed/pushed state, and PR URL or absence; do not repeat the PR request or
claim delivery. The continuation is a fresh exact invocation from the visible
interactive root session, which may run only the already-authorized missing operation;
the user can approve that exact call once. Add no broader grant and never bypass a hard
deny. An explicit deny is a refusal, not `confirmation_unavailable`: no fresh-invocation
fallback, no retry, until the user changes it.

The managed permission source
`home/private_dot_pi/private_agent/private_extensions/private_pi-permission-system/private_config.json`
keeps `git push*` and `gh * merge*` at `ask`; the matcher takes the last matching
glob, so extra allow rules can override asks. Do not broaden them. It cannot prove task
ownership or bind a push to its ref; a blocked push stays a delivery blocker.

## Post-merge cleanup

Before removing anything, verify the recorded path and ownership, expected
contents and release by all users (including workers and outside terminals).
Respect explicit holds. If a check fails or removal is refused, keep that item,
report its path and reason, and continue with independent items. Never force.

- **After last use**, including on failure or cancellation, delete only task-owned
  temporary artifacts (including logs, fixtures and private caches). Remove
  empty temporary directories, including the task scratch root.
  Never sweep shared directories or delete by age alone.
- **When a review ends**, immediately delete temporary evidence kept only for
  that review, without waiting for merge. If another reviewer, debugging or a
  handoff still needs it, delete it as soon as that last use ends. Recheck
  retained items at task close and after merge.
- **After each merge**, verify the exact task head was merged into the intended
  target. A queued auto-merge is not a merge. From outside each eligible linked
  worktree, confirm its HEAD still matches, it is unlocked and clean, and no
  untracked or ignored content needs saving. Run `git worktree remove <path>`
  and verify removal. Preserve branches, the primary checkout, unrelated
  worktrees and user assets. Herdr stays opt-in.

## Packet template

`metadata.fastTask` example (substitute assigned paths, actual grants and an approved
available route):

```json
{
  "schemaVersion": 1, "approved": true, "role": "implementer",
  "model": "openai/gpt-6.1-terra", "effort": "medium", "maxTurns": 40,
  "ownedPaths": ["/repo/scripts/check.sh"], "dependencies": [],
  "grants": ["Local reversible edits only."], "phase": "implementation",
  "prompt": "OUTCOME: Add an offline regression assertion to /repo/scripts/check.sh.\nREQUIRED TOOLS: read, bash\nOWNED FILES: /repo/scripts/check.sh\nEXCLUDED SCOPE: Dependencies and release actions.\nCHECKS: bash -n /repo/scripts/check.sh; bash /repo/scripts/check.sh.\nAUTHORIZATION: Local reversible edits only."
}
```

Role names resolve installed agent definitions. On rejection the tools return
`reason`, `field`, `hint` without echoing the packet: correct the named field
(approval is literal `true`, ownership uses absolute paths, each grant appears
verbatim in the prompt).

## Packet and resume recovery

Live records may be cleaned up around ten minutes; resume only a live session. Keep
`fast_task_ready` or `fast_task_dispatch` active so resumes get a live check; with
both inactive they fail closed as `execution_guard_unavailable`. `saved_result_only`,
`not_found` or `no_active_session` need an explicit fresh handoff: retrieve the saved
result or notification `<output-file>` once, inspect partial edits, keep unresolved
ownership until reconciled, then assign scope, grants, route, budget and checks.
Saved results prove neither live resumability nor acceptance.
`live_state_unavailable` needs live-state verification, not a blind retry;
`still_running` calls for steering or waiting for completion.

## Handoff and unattended mode

On a `compaction-handoff` notice: dispatch nothing new, finish or park running lanes,
and write the exact absolute path the notice names with grants verbatim, remaining
backlog, lane/worktree paths, live worker IDs, next packets, evidence paths and
unaccepted results. End with the notice's fenced paste block. Legacy
`tasks/handoff.md` is readable only when the user names it; reading a checkpoint never
enables unattended mode.

Unattended runs need a user-authorized backlog and runtime deadline, recorded with the
grants. The user opts in with `/unattended <minutes>` or a headless
`--unattended-minutes N`; `/unattended off` revokes it; a worker or model tool cannot
enable it. While it is active, a checkpoint notice replaces threshold handoff: save
the complete Markdown with `unattended_checkpoint` (status `continue` only for
remaining authorized work with no blockers, otherwise `blocked` or `done`), verify the
write, and continue the backlog after compaction. Recover existing workers before
redispatching; checkpointing neither cancels nor accepts them. Stop for completion,
the deadline, revoked permission, a real blocker or context-quality failure. It adds no
authorization for external actions, spending, scheduling or session rotation. After
compaction reread the receipt's exact checkpoint and reconcile live workers and
evidence first.

## Failure diagnostics

Native OpenAI usage-limit errors can arrive mid-stream without an HTTP status, so
status-based fallback is not guaranteed. Live quota does not establish
dashboard/account agreement, per-model debit or effort equivalence. For matcher and
cooldown mechanics see `docs/model-fallback.md` and `docs/pi-quota-usage.md` in the
dotfiles checkout. A stale SDK chunk needs a full Pi restart, not `/reload` or quota
retries. At a turn cap the harness steers "wrap up" and aborts after `graceTurns`;
`defaultMaxTurns` is a backstop. Split outcomes that do not fit.
