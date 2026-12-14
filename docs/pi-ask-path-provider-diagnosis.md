# Pi ask paths, root-model exposure and statusless blocks

One local audit covers 72 hours (2026-12-11 15:50 to 2026-12-14 15:50 UTC).
Findings and any changes mentioned are proposals: this document applies nothing, and
no policy, permission or model change has been made from it. Counts describe this window only, not a benchmark. Raw sessions, identifiers,
paths and payloads are omitted.

## Unattended path asks

Of 367 `confirmation_unavailable` events, 262 involved external paths and were
worker denials without an interactive UI: 232 `external_directory` and 30
`external_directory_write`, across 212 worker sessions. The sessions started in a project checkout for 255
events and the dotfiles checkout for 7; none started in an assigned worktree.
Each event records only one deciding path, not every path in the command.

| Deciding-path family | Events |
| --- | ---: |
| Global temporary directories | 172 |
| Toolchain and package caches | 33 |
| Path-shaped strings that are not paths | 16 |
| Other home or dotfiles paths | 11 |
| Parent instruction-file probes | 9 |
| Bare home or filesystem root | 8 |
| User config and credential directories | 5 |
| Standard input or output devices | 3 |
| Bare Pi home directory | 2 |
| Other OS temporary directory | 2 |
| Mistyped root file | 1 |
| Assigned worktrees | 0 |

All matched the write-side catch-all ask; the read-side catch-all allows reads.
Of the events, 231 had unproven bash direction, 29 were redirect writes, and 2
were non-bash. Unproven direction consults both sides; a directory wildcard does
not match the bare directory. A projects-root write allow covers assigned
worktrees, but zero observed asks does not establish why they did not occur.
Allowed accesses are not logged, so narrowing that grant cannot be evaluated
from these counts. Per-command intent was not classified.

Using the assigned [task scratch](pi-storage.md#task-scratch-and-evidence)
instead of global temporary directories may reduce asks, not necessarily
eliminate them. No permission change is proposed or applied here.

## Root model exposure

Of 55 roots, 17 had assistant activity (excluding the audit's own root).

| Root model | Root sessions | Assistant messages | Error stops | Additional aborted stops |
| --- | ---: | ---: | ---: | ---: |
| Sol | 13 | 7,884 | 147 | 1 |
| Opus | 9 | 2,517 | 18 | 1 |
| Astra (two versions) | 2 | 29 | 0 | 0 |

These are 165 errors plus two additional aborts. Sessions overlap: six used more
than one model, so the session counts do not sum to 17. Sol errors comprised 101
overloaded, 42 `Request blocked.`, 2 gateway errors and 2 timeouts; Opus errors
comprised 14 rate limits, 3 invalid requests and 1 auth refresh failure. These
counts do not measure model quality.

No matched comparison is justified: tasks and session types differed, model
selection involved user choice or fallback timing, mixed sessions shared context,
and Astra had only two sessions. A matched protocol would require approval: use
identical prompts and repository state for a fixed task set, randomize root model,
pre-register accepted completion, user interventions, dispatches, duplicate
effects, time and tokens, report provider errors separately, and compare paired
tasks. It was not run.

## Statusless `Request blocked.`

The 42 Sol errors form 27 episodes when merged within 120 seconds. All had
empty content, zero usage, a response identifier and no HTTP status. The message
was absent from the inspected installed components; its origin and where the
failure occurred remain uncertain. The Pi build for each error is unknown.

The installed retry check rejected the literal message; source inspection
indicates the fallback rules require a numeric status (the parser was not
executed). No episode recovered without a subsequent person or worker
notification. The next entries included user messages, worker notifications and
system messages; messages alone do not establish interventions. No tool call was
unresolved at these errors. Logs cannot establish the block's cause, a context
size relationship, quota exhaustion or an outage.

The existing [coordinator policy](../home/private_dot_pi/private_agent/private_docs/coordinator.md)
is to report the block once at the next opportunity, not automatically retry,
switch models or change quotas, keep workers and independent work moving, and
reconcile recorded effects before resuming with user direction. See also the
[fallback guide](model-fallback.md) and [routing guide](pi-subagents-model-routing.md).
