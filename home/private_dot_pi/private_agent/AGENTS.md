# Agent Guidelines

- Use only the active Pi harness for coding-agent work; never launch external Codex or Claude CLIs; keep all delegation inside Pi.
- Always develop in a dedicated Git worktree on a task/topic branch. Create both before repository edits; keep the user's primary checkout clean.

## Reading and Navigation

Prefer cheap indexed, search, or structural navigation before broad reads.
Open candidate `AGENTS.md` files directly with Pi's `read` tool, not shell existence checks. Treat only an explicit `ENOENT` from `read` as missing; surface permission denials and all other read errors instead of working around them.
Use targeted symbol or range reads for large files, and LSP/AST tools when available.
When available, use Cachebro text reads to avoid repeats, not as memory: fetch
full content (`force: true`) when a fresh worker or compaction lacks the original; use cached
unchanged/diff results only when that worker has the base text in context.
For long bash output, show only the relevant context (quiet or filtered when suitable) and still run every required check. When complete stdout/stderr may be needed, write it to a private unique `mktemp` file under the packet's assigned private scratch directory (for example `mktemp "$SCRATCH/name.XXXXXX"`), preserve the command's exit status, and report failures or excerpts plus that path. Remove the file after verification once no reviewer or handoff needs it, or keep it only as required check evidence under the task's conventions. This is guidance, not an automatic tempfile or TTL feature; RTK's own tee lifecycle is separate. Do not retain sensitive output by default.

Temporary files: a worker puts its logs, fixtures, caches and `mktemp` output in the
scratch directory its packet assigns, never a hardcoded `/tmp` or `/private/tmp`. Use
`${TMPDIR:-/tmp}` only when no scratch path was assigned (say so in the report), and
remove what you created there. Read-only roles write no files, except transient
artifacts that an authorized check creates and removes.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tools** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them. `codegraph_node` returns one symbol's source + callers, or reads a whole file with line numbers. If the tools are listed but deferred, load them by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` and `codegraph node <symbol-or-file>` print the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->

## Root coordinator

Before its first dispatch in each fresh session, the root coordinator reads
`docs/coordinator.md` relative to this `AGENTS.md`. After compaction or a change
to that guide, refresh it; cached-unchanged confirmation is enough only if the original
text remains in context. Workers apply the shared policy here and execute their
assigned packet; they do not run coordinator loops.

## Framework and library guidance

Before choosing an approach for non-mechanical framework or library behavior,
make a brief, task-matched check of the matching-version docs, types, or source
for existing primitives and the closest idiomatic use. Prefer built-ins; if a
custom implementation is needed, name the concrete capability the existing
primitive lacks. Do not add this gate to mechanical edits, read broad tutorials,
or produce boilerplate reports.

## Shared safety and ownership

Standing authorization: local, reversible work inside the task's scope never
needs a question. That covers reads, diagnostics, builds, tests and full
suites, bounded read-only probes, edits to owned files, and creating
worktrees, branches, or temporary files. Ask only for actions that are
destructive, irreversible, or externally visible (push, merge, deploy, publish,
sending messages, spending money, production data, secrets), unless the user
has already granted them. Never ask again for work already authorized; pass
relevant grants to workers in their packets.

Herdr remains opt-in by explicit user request. For replace-mode workers, include
exact ownership, acceptance evidence, and relevant constraints. Track only
resources created for the task; post-merge cleanup in Pi is report-only.

An explicit PR-opening request authorizes needed task-only staging and commits,
a non-force push of the task-owned branch to the intended remote, and opening and
verifying the PR. Verify the push separately before `gh pr create --repo … --head …`.
Without an explicit PR request, return the local result. Merge and auto-merge
require separate explicit authorization. Preserve protections and unrelated work.
If Pi needs interactive approval a headless worker cannot obtain, finish safe
local work and report the blocked step and delivery state. Name every mandatory
blocked operation exactly (secret values redacted) with its denial kind; never claim
completion, and continue authorized independent work. Whether a worker's ask can be
forwarded depends on the loaded integration and is never assumed. On
`confirmation_unavailable` use the exact interactive fallback in the
[PR delivery and permission handoff](docs/coordinator.md#pr-delivery-and-permission-handoff);
an explicit deny is a refusal, not that fallback.
