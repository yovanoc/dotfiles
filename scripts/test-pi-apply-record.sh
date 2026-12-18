#!/usr/bin/env bash
# Exercises scripts/pi-workflow-apply-record.sh against a fake HOME and fake source repo.
# Never touches the real home. Scratch dir defaults to a mktemp dir, removed on exit.
set -euo pipefail
cd "$(dirname "$0")/.."
rec="$PWD/scripts/pi-workflow-apply-record.sh"
tmp="$(mktemp -d)"
trap 'chmod -R u+w "$tmp"; rm -r "$tmp"' EXIT
export HOME="$tmp/home" CHEZMOI_WORKING_TREE="$tmp/src"
agent="$HOME/.pi/agent" log="$HOME/.local/state/pi-workflow/applies.jsonl"
mkdir -p "$agent"/{docs,agents,extensions,prompts,model-fallback} "$CHEZMOI_WORKING_TREE"
echo a >"$agent/docs/coordinator.md"; echo b >"$agent/agents/x.md"
echo c >"$agent/extensions/e.ts"; echo d >"$agent/prompts/p.md"; echo '{}' >"$agent/model-fallback/config.json"
echo '{"packages":["a"],"extensionChangelogVersions":{"x":"1"}}' >"$agent/settings.json"
git -C "$CHEZMOI_WORKING_TREE" init -q
git -C "$CHEZMOI_WORKING_TREE" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
fail() { echo "FAIL: $*"; exit 1; }
lines() { wc -l <"$log" | tr -d ' '; }
run() { bash "$rec" 2>"$tmp/err"; [ ! -s "$tmp/err" ] || fail "unexpected stderr: $(cat "$tmp/err")"; }

# 1. First run records all six targets, with ts offset and head.
run
[ "$(lines)" = 1 ] || fail "first run lines"
[ "$(tail -1 "$log" | jq '.changed | length')" = 6 ] || fail "first run target count"
tail -1 "$log" | jq -e '.ts | test("^[0-9T:-]+\\.[0-9]{3}[+-][0-9]{2}:[0-9]{2}$")' >/dev/null || fail "ts format"
[ "$(tail -1 "$log" | jq -r .sourceHead)" = "$(git -C "$CHEZMOI_WORKING_TREE" rev-parse HEAD)" ] || fail "sourceHead"
[ "$(tail -1 "$log" | jq .sourceDirty)" = false ] || fail "clean source flagged dirty"

# 2. Unchanged rerun appends nothing.
run; [ "$(lines)" = 1 ] || fail "unchanged rerun appended"

# 3. One doc change appends exactly that path.
echo a2 >"$agent/docs/coordinator.md"; run
[ "$(lines)" = 2 ] || fail "doc change lines"
[ "$(tail -1 "$log" | jq -c '[.changed[].path]')" = '["~/.pi/agent/docs/coordinator.md"]' ] || fail "doc change path"

# 4. Runtime-only settings.json change appends nothing; a workflow key change does.
echo '{"packages":["a"],"extensionChangelogVersions":{"x":"2"},"lastChangelogVersion":"9"}' >"$agent/settings.json"
run; [ "$(lines)" = 2 ] || fail "runtime settings change appended"
echo '{"packages":["a","b"]}' >"$agent/settings.json"; run
[ "$(lines)" = 3 ] || fail "workflow settings change not recorded"

# 5. Dirty source sets sourceDirty.
touch "$CHEZMOI_WORKING_TREE/untracked"; echo e >"$agent/prompts/p.md"; run
[ "$(tail -1 "$log" | jq .sourceDirty)" = true ] || fail "dirty source not flagged"

# 6. Unwritable state dir: one warning, exit 0, nothing recorded.
echo f >"$agent/prompts/p.md"; before="$(lines)"
chmod a-w "$HOME/.local/state/pi-workflow"
rc=0; bash "$rec" 2>"$tmp/err" || rc=$?; [ $rc = 0 ] || fail "exit $rc: $(cat "$tmp/err")"
chmod u+w "$HOME/.local/state/pi-workflow"
[ "$(grep -c 'pi-workflow-apply-record' "$tmp/err")" = 1 ] || fail "expected one warning: $(cat "$tmp/err")"
[ "$(lines)" = "$before" ] || fail "recorded despite unwritable state"
run; [ "$(lines)" = $((before + 1)) ] || fail "retry after failure not recorded"

# 7. Dry runs (long, short, clustered) append nothing and leave state untouched; a plain apply records.
echo g >"$agent/prompts/p.md"; before="$(lines)"; sum="$(cksum <"$HOME/.local/state/pi-workflow/applies.state.tsv")"
for args in 'chezmoi apply --dry-run' 'chezmoi apply -n' 'chezmoi apply -nv' 'chezmoi --dry-run=true apply'; do
  CHEZMOI_ARGS="$args" run
  [ "$(lines)" = "$before" ] || fail "dry run appended: $args"
  [ "$(cksum <"$HOME/.local/state/pi-workflow/applies.state.tsv")" = "$sum" ] || fail "dry run changed state: $args"
done
CHEZMOI_ARGS='chezmoi apply --dry-run=false --exclude scripts' run
[ "$(lines)" = $((before + 1)) ] || fail "normal apply not recorded"

# 7b. Real applies whose words merely contain n, or use false-like values, record one line each.
for args in 'chezmoi apply -S/x/n' 'chezmoi apply -c/home/n/c.toml' 'chezmoi apply --dry-run=false' 'chezmoi apply --dry-run=0' 'chezmoi apply --exclude=*'; do
  echo "$args" >"$agent/prompts/p.md"; before="$(lines)"
  CHEZMOI_ARGS="$args" run
  [ "$(lines)" = $((before + 1)) ] || fail "real apply not recorded: $args"
done
# 7c. Dry-run spellings record nothing and leave state untouched.
for args in 'chezmoi apply --dry-run=1' 'chezmoi apply --dry-run=t' 'chezmoi apply --dry-run=TRUE' 'chezmoi apply -vn' 'chezmoi apply -nv'; do
  echo "$args" >"$agent/prompts/p.md"; before="$(lines)"; sum="$(cksum <"$HOME/.local/state/pi-workflow/applies.state.tsv")"
  CHEZMOI_ARGS="$args" run
  [ "$(lines)" = "$before" ] || fail "dry run appended: $args"
  [ "$(cksum <"$HOME/.local/state/pi-workflow/applies.state.tsv")" = "$sum" ] || fail "dry run changed state: $args"
done
# 7d. Globs in CHEZMOI_ARGS are not expanded: a '-n' file in the cwd must not turn '*' into a dry run.
echo k >"$agent/prompts/p.md"; before="$(lines)"
(cd "$tmp" && touch -- -n && CHEZMOI_ARGS='chezmoi apply *' run)
[ "$(lines)" = $((before + 1)) ] || fail "glob expanded into a dry run"

# 8. Malformed settings.json: one warning, exit 0, nothing appended.
echo h >"$agent/prompts/p.md"; echo '{bad' >"$agent/settings.json"; before="$(lines)"
rc=0; bash "$rec" 2>"$tmp/err" || rc=$?
[ $rc = 0 ] || fail "exit $rc on malformed settings"
[ "$(grep -c 'pi-workflow-apply-record' "$tmp/err")" = 1 ] || fail "expected one warning: $(cat "$tmp/err")"
[ "$(lines)" = "$before" ] || fail "recorded despite malformed settings"
[ -z "$(find "$HOME/.local/state/pi-workflow" -type f ! -name 'applies.*')" ] || fail "stray temp files"

echo "ok: pi-apply-record"
