#!/usr/bin/env bash
# Fixture test for check-pi-workflow-ledger.py using throwaway repos and fake homes.
set -euo pipefail
cd "$(dirname "$0")/.."
check="$PWD/scripts/check-pi-workflow-ledger.py"
# Owned temporary resource: removed on every exit.
work="$(mktemp -d)"
trap 'rm -r "$work"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t

n=0
new_repo() { # new_repo name -> repo dir with an initial non-Pi commit
  n=$((n + 1)); repo="$work/repo$n"; home="$work/home$n"
  mkdir -p "$repo/docs" "$home"
  git -C "$repo" init -q -b main
  echo x >"$repo/README"; git -C "$repo" add .; git -C "$repo" commit -q -m init
}
pi_commit() { # pi_commit message [trailer-slug]; echoes short sha
  mkdir -p "$repo/home/private_dot_pi/private_agent/private_docs"
  echo "$RANDOM" >"$repo/home/private_dot_pi/private_agent/private_docs/coordinator.md"
  git -C "$repo" add .
  if [ -n "${2:-}" ]; then git -C "$repo" commit -q -m "$1" -m "Pi-Workflow: $2"; else git -C "$repo" commit -q -m "$1"; fi
  git -C "$repo" rev-parse --short HEAD
}
ledger() { printf '# Ledger\n\n%b\n' "$1" >"$repo/docs/pi-workflow-changes.md"; }
expect() { # expect <exit> <pattern> <description> <mode>
  local code="$1" pat="$2" desc="$3"; shift 3
  local out rc=0
  out="$("$check" "$@" --repo "$repo" --home "$home" --no-chezmoi 2>&1)" || rc=$?
  if [ "$rc" != "$code" ] || ! grep -q -- "$pat" <<<"$out"; then
    echo "FAIL: $desc (exit $rc, wanted $code, pattern '$pat')"; echo "$out"; exit 1
  fi
  echo "ok: $desc"
}

new_repo; sha=$(pi_commit one slug-a)
ledger "## 2026-01-01T00:00:00+00:00 — slug-a\n\nLedger-Slugs: slug-a\nLedger-Commits: $sha\n"
expect 0 'check passed' 'clean ledger' git

new_repo; sha=$(pi_commit one slug-b)
ledger "## 2026-01-01T00:00:00+00:00 — slug-a\n\nLedger-Slugs: slug-a\nLedger-Commits: none\n"
expect 1 'trailer-no-entry: .* slug-b' 'trailer slug without an entry' git

# One commit carrying the trailer and its entry (no Ledger-Commits: a commit cannot name its own sha).
new_repo; sha=$(pi_commit one slug-a)
ledger "## 2026-01-01T00:00:00+00:00 — slug-a\n\nLedger-Slugs: slug-a\n"
expect 0 'check passed' 'single commit with trailer and entry' git

new_repo; sha=$(pi_commit one slug-a); bare=$(pi_commit two)
ledger "## 2026-01-01T00:00:00+00:00 — slug-a\n\nLedger-Slugs: slug-a\nLedger-Commits: $sha\n"
expect 1 "commit-no-trailer: $bare" 'Pi-path commit without a trailer' git

ledger "Ledger-Cutoff: $bare\n\n## 2026-01-01T00:00:00+00:00 — slug-a\n\nLedger-Slugs: slug-a\nLedger-Commits: $sha\n"
expect 0 'check passed' 'allowlisted historical exception (cutoff)' git

# Squash or rebase merges rewrite shas: Ledger-Commits is informational and unchecked.
new_repo; sha=$(pi_commit one slug-a)
ledger "## 2026-01-01T00:00:00+00:00 — slug-a\n\nLedger-Slugs: slug-a\nLedger-Commits: deadbee\n"
expect 0 'check passed' 'rewritten sha in Ledger-Commits is not checked' git

ledger "Ledger-Cutoff: deadbee\n\n## 2026-01-01T00:00:00+00:00 — slug-a\n\nLedger-Slugs: slug-a\n"
expect 1 'typo, or shallow clone (CI needs fetch-depth: 0)' 'unknown cutoff message' git

# Non-boundary state heading: not PENDING, not flagged in either mode.
new_repo; sha=$(pi_commit one slug-a)
ledger "## DISK-APPLIED, TIME-UNKNOWN — slug-a\n\nLedger-Slugs: slug-a\n"
expect 0 'check passed' 'non-boundary state heading (git)' git
expect 0 'check passed' 'non-boundary state heading is not PENDING (live)' live

# Live mode: PENDING entry with an apply-log record for its target.
new_repo; sha=$(pi_commit one slug-p)
ledger "## PENDING — slug-p\n\nLedger-Slugs: slug-p\nLedger-Commits: $sha\n"
expect 0 'no apply-log record or newer target write' 'PENDING entry with no evidence' live
mkdir -p "$home/.local/state/pi-workflow"
printf '{"ts":"2099-01-01T10:00:00+00:00","sourceHead":"%s","sourceDirty":false,"changed":[{"path":"~/.pi/agent/docs/coordinator.md","sha256":"00"}]}\n' "$sha" \
  >"$home/.local/state/pi-workflow/applies.jsonl"
expect 1 'PENDING but written at 2099-01-01T1.*source: apply log' 'PENDING entry whose target is in the apply log' live

# No apply log: file modification time, labelled as write evidence.
rm "$home/.local/state/pi-workflow/applies.jsonl"
mkdir -p "$home/.pi/agent/docs"; echo live >"$home/.pi/agent/docs/coordinator.md"
expect 1 'PENDING but written at .*source: file modification time (write evidence' 'PENDING entry with only mtime evidence' live

# Apply-log timestamps: naive is local time, unparsable is a finding, never a crash.
log="$home/.local/state/pi-workflow/applies.jsonl"; target=\~/.pi/agent/docs/coordinator.md
rec() { printf '{"ts":"%s","sourceHead":"%s","sourceDirty":false,"changed":[{"path":"%s","sha256":"00"}]}\n' "$1" "$sha" "$target" >"$log"; }
rm -r "$home/.pi"
rec "2099-01-01T10:00:00"
expect 1 'PENDING but written at 2099-01-01T10:00:00.*source: apply log' 'naive ts is treated as local time' live
rec "not-a-time"
expect 1 'apply-log-bad-record: .*line 1 is unusable' 'unparsable ts is a finding' live
# Exact format written by scripts/pi-workflow-apply-record.sh: local time, milliseconds, +HH:MM offset.
rec "2099-01-01T10:00:00.123+01:00"
expect 1 'PENDING but written at 2099-01-01T.*source: apply log' 'apply-record writer ts format' live
echo "Pi workflow ledger checks passed"
