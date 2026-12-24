# Pi task storage

Use these locations for **new tasks only**. Existing worktrees, sessions, caches,
and other files are not part of this layout; this guide does not authorize moving,
cleaning up, or applying retention rules to them.

## Worktrees

The managed `new-worktree` helper creates a worktree for the current Git
repository and branch:

```sh
new-worktree <branch> [path]
```

With no `path`, the default is:

```text
$HOME/Projects/.pi-worktrees/<repo>/<branch>
```

For example, from a repository root:

```sh
new-worktree topic/example
# ~/Projects/.pi-worktrees/<repo-name>/topic/example
```

An explicit path is preserved. Relative explicit paths resolve from the
repository root; absolute paths are used as supplied:

```sh
new-worktree topic/example ../example-worktree
new-worktree topic/example /some/approved/location/example-worktree
```

`WORKTREE_ROOT` overrides only the default base (the helper still appends
`<repo>/<branch>`):

```sh
WORKTREE_ROOT="$HOME/Projects/task-trees" new-worktree topic/example
```

The helper validates the branch name, refuses a destination inside the source
repository or one that already exists, then checks out a local branch, fetches
and tracks a matching `origin` branch, or creates a new branch. The selected
root is a default for this helper, not a policy that other worktree producers
must use.

The proposed `~/Projects/.pi-worktrees` path is covered by the current permission
configuration's `~/Projects/*` external-write allow rule. That is configuration
evidence for this path, not a guarantee of authorization in every execution
context; check the active permission decision rather than assuming headless
approval.

The repository's subagent configuration has `worktreeIsolation: true`. This is
a configured subagent setting, not evidence that every worker/native agent uses
the helper or its root. **Herdr must-skip:** no verified evidence establishes
that Herdr shares this layout or is controlled by `new-worktree`; do not move,
clean, or otherwise manage Herdr workspaces under this policy.

The helper source is `home/private_dot_local/bin/executable_new-worktree` and is
managed to `~/.local/bin/new-worktree`. Editing the source does not install it;
`chezmoi apply` would activate the change, and must be run only with separate
authorization. Until then, the currently installed helper can retain its
previous default.

## Task scratch and evidence

Keep stable, task-owned scratch under:

```text
~/.pi/agent/scratch/<task-id>/
```

For example:

```sh
TASK_ID=pi-storage-example
mkdir -p "$HOME/.pi/agent/scratch/$TASK_ID"
```

Put only small, task-specific temporary notes or inputs there. Keep heavy builds,
caches, dependency trees, runtime installs, and generated bulk output out of
sessions, evidence, and handoffs; leave them in their normal external/cache
locations. Keep evidence concise: record the exact command, outcome, relevant
short log excerpt or diff, and paths needed to reproduce it. Do not copy entire
build trees or transcripts into evidence.

For a future resource, clean up only when its ownership is authoritative for
your task, its lifecycle permits cleanup, and no active session/worker/Herdr
owner needs it. Never infer ownership from age, naming, or size. Do not delete
pre-existing or shared resources; ask the owner when ownership is unclear. There
is no deletion or retention automation in this policy.

## Session archiving

`pi-archive` compresses old Pi session logs with `zstd`, losslessly and in place
(`X.jsonl` becomes `X.jsonl.zst`). It runs only when you run it.

```sh
pi-archive                             # preview: count and size, changes nothing
pi-archive --apply                     # compress the qualifying files
pi-archive restore FILE.jsonl.zst...   # bring sessions back
```

A file qualifies when it is a `<project>/<name>.jsonl` directly under the
sessions directory (`~/.pi/agent/sessions`, or `--sessions-dir DIR`), was last
modified more than 30 days ago, is not the newest session of its project (so
`pi --continue` keeps working), and has no archive yet. Evidence, handoffs,
scratch and other subdirectories are not touched.

**Run `--apply` only while no Pi instance has a session older than 30 days
loaded.** Pi does not keep session files open, so this cannot be detected. If Pi
appends to an archived session, it recreates `X.jsonl` with only the new entries
next to `X.jsonl.zst`. To repair, with that session closed:

```sh
zstd -dc X.jsonl.zst > joined; cat X.jsonl >> joined
jq -c . joined > /dev/null             # check it parses, and look at it
mv joined X.jsonl && rm X.jsonl.zst
```

Archived sessions are **hidden from Pi's `/resume` picker** until
`pi-archive restore` is run. A restored file keeps its old modification time, so
the next `--apply` archives it again unless it was used in between.
`scripts/pi-session-audit.sh` reads archives directly; other tools can use
`zstd -dc FILE`.

## Read-only size ledger (zsh)

This reports the size of each immediate task/repository directory under the two
suggested roots. It only reads and prints; it does not prune or change anything.
Run it periodically if a size overview is useful:

```zsh
for path in "$HOME"/Projects/.pi-worktrees/*(N) "$HOME"/.pi/agent/scratch/*(N); do
  du -sh "$path"
done
```
