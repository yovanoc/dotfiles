# pi-subagents from upstream PR #495 (ask forwarding)

**Status: source change, not applied.** `settings.json` now loads `pi-subagents` from
`git:github.com/kevinkirkup/pi-subagents@33063366e1bb48a5bc93250922e6943344b88940`
(the head of tintinweb/pi-subagents PR #495, base v0.27.0) instead of
`npm:@tintinweb/pi-subagents`.

## Why

PR #495 makes the parent emit `subagents:child:session-created`, `bound` and `disposed`
on `pi.events` (`src/child-lifecycle.ts`, called from `src/agent-runner.ts`). The
installed `@gotgenes/pi-permission-system` 52.1.0 listens for them and forwards a child's
`ask` prompt to the interactive parent. On 0.27.0 the same ask fails closed with
`confirmation_unavailable`.

## Why the fork, and the exact dependency risk

- Pi installs a git source with `git clone` then `git checkout <ref>`. The SHA is reachable
  in `tintinweb/pi-subagents` only through `refs/pull/495/head`, which a clone does not
  fetch: `git:github.com/tintinweb/pi-subagents@<sha>` fails ("unable to read tree").
  The SHA is the branch head of `kevinkirkup/pi-subagents`, so that source works.
- The pin is immutable content, but its availability depends on a third party's fork. If
  the fork branch is force-pushed or deleted, a **fresh** clone fails at checkout (visible
  and safe: Pi skips the package and warns). An existing checkout keeps working.
  Mitigation if that happens: roll back (below) or vendor the SHA.
- The PR has no maintainer review and may never be merged. Nothing updates this pin
  automatically (`pi update` on a SHA ref only re-fetches that SHA; verified: HEAD
  unchanged). To move to a release, change the entry deliberately.
- Install runs `npm install --omit=dev` in the checkout. The package declares no
  preinstall/install/postinstall/prepare script, and no production dependency
  (ajv, croner, nanoid and their deps) has an install script. `package.json` is
  byte-identical to v0.27.0.

## Tested scope

Official PR: <https://github.com/tintinweb/pi-subagents/pull/495>. Results are from local,
isolated runs and are not universal claims.

- Pi 1.10.0, isolated HOME/agent dir: `pi install` of the exact source checks out the SHA
  with a clean tree and no `npm/` copy of pi-subagents; `pi update` leaves it unchanged;
  `/agents` loads from `git/github.com/kevinkirkup/pi-subagents/src/index.ts`.
- Isolated install of the full managed package list (scripts disabled): 46 extension
  commands, no duplicates, only the git copy of pi-subagents, nothing else depends on it.
- Ask forwarding, same harness on v0.27.0 and the SHA: allow once, deny, rule hard-deny,
  parallel workers, successive asks, headless fail-closed.
- Native `bash` and native `write` (external directory) asks, Yes and No tested separately,
  v0.27.0 vs the SHA: v0.27.0 denies every ask with no dialog; the SHA forwards each ask to
  the parent, the answer lands on its own action (including parallel Yes/No pairs), "Yes"
  once does not grant a second call, and headless fails closed.
- Session scopes on a forwarded ask, tested on a custom tool and on native `bash`, `write`
  and `read`. After `Yes, for this session`, a second step offers "this subagent only" or
  "the whole session":
  - **This subagent only** is recorded on the child: no dialog for the same grant there;
    a sibling child, the parent and a new Pi process still ask.
  - **The whole session** is recorded on the parent (in memory, not the root Bash guard, not
    persisted): the parent and later siblings resolve it without a dialog, and pending
    sibling asks already queued for the same grant are auto-approved too.
  - **Escape on the scope chooser ALLOWS, at this-subagent-only scope.** Escape on the first
    dialog denies. The first is in the permission-system source, not its user docs.
  - **Bash grants are by command pattern, not exact arguments.** After granting
    `printf *`, another `printf ...` with different arguments ran without a dialog; a
    different command (`echo`) still asked. `git status *` did not cover `git log`.
    The forwarded first-step label (`Yes, for this session`) does not name the pattern; only
    the whole-session label does (the parent's own dialog names it).
  - **A redirect outside the working directory is a separate permission.** A granted
    `printf *` did not cover `printf ... > <outside>/x`; it raised its own
    `external_directory_write` ask.
  - **Combined commands (`a && b`) show an ambiguous label.** After a `printf *` grant, a
    chain dialog still named `printf *` as the asking command plus `also asks: echo ...`,
    and needed an answer; nothing ran when denied. Whether "for this session" on that
    dialog records both patterns was not tested.
  - **Path grants cover the whole directory.** One approval for `<dir>/a.txt` records
    `<dir>/*`: other files there, including new ones, are covered; other directories are
    not. Choosing the write-only width does not cover reads; "reads and writes" does.
  - **The whole-session path label overstates the write-only choice.** Its text reads
    `external_directory "<dir>/*"` (which looks like both directions) but the recorded grant
    is write-only and a later read still asked. The first dialog's label is the accurate one.
  - Grants never override a config deny and are not shared with a new Pi process. A grant on
    a custom tool can be broad (`"*"`, every input).
- Dialogs were answered through Pi's RPC UI request, not the TUI (no rendering, hotkeys or
  double-press); the model and the human were simulated; only the first-level
  `general-purpose` child was used.
- `scripts/test-fast-task-dispatch.sh` and `scripts/test-agent-prompt-guard.sh` pass with
  the SHA checkout as the `@tintinweb/pi-subagents` package root (overlay) on the Pi 1.5.0
  runtime, and `test-fast-task-dispatch.sh` also passes on the CI layout (0.23.1).
- Managed runtime: no hardcoded npm path to pi-subagents in `home/` or `scripts/`
  (extensions read `globalThis[Symbol.for("pi-subagents:manager")]` and `subagents:*`
  events; the only `~/.pi/agent/npm` references are pi-lens startup). No change needed.
- Not tested: real TUI rendering, a real model, nested/workflow children, resume,
  `disposed` cleanup, `No, provide reason` on native tools, concurrent pending asks for
  native `bash`/path grants, the `edit` tool, config-deny labels, auto-approve, and the
  changelog notice for the new source key (Pi records it silently on first sight, so the
  stale npm key is left as is).

## CI

`bootstrap.yml` is unchanged and runs no external fork code: it still installs
`@tintinweb/pi-subagents@0.23.1` from npm for the fast-dispatch test. The only CI-visible
guard is a local `jq` check at the top of `scripts/test-fast-task-dispatch.sh` that
`settings.json` declares exactly one `pi-subagents` source, equal to the pinned string.
The test does not fetch or execute the fork; it proves the declaration, not the checkout.

## Switching an existing installation (no duplicate loading)

Pi identifies npm packages by name and git packages by repository, so the npm and git
entries are different packages and would **both** load (duplicate `/agents` and tools).
Keep exactly one:

1. Review the diff, then `chezmoi apply` (replaces the entry in `settings.json`).
2. Start Pi (or `/reload`); it clones the SHA. `pi list` must show only the git source.
3. Optional cleanup of the now-unused npm copy:
   `npm uninstall @tintinweb/pi-subagents --prefix ~/.pi/agent/npm`. It is not loaded once
   the entry is gone, but it removes ambiguity.
4. Verify: `git -C ~/.pi/agent/git/github.com/kevinkirkup/pi-subagents rev-parse HEAD`
   prints the SHA and `/agents` exists once.

## Rollback

Restore `"npm:@tintinweb/pi-subagents"` in `settings.json` (git revert of this change),
`chezmoi apply`, `/reload`, then remove the checkout:
`rm -r ~/.pi/agent/git/github.com/kevinkirkup` (only if nothing else lives there) and
check `pi list` shows only the npm source. Ask forwarding returns to failing closed with
`confirmation_unavailable`; worker routing and permission config are unaffected.
