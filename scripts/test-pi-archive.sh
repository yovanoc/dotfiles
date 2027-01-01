#!/usr/bin/env bash
set -euo pipefail

SCRIPT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)/home/private_dot_local/bin/executable_pi-archive"
command -v zstd >/dev/null || { echo 'test requires zstd' >&2; exit 1; }
tmp_root=$(mktemp -d "${TMPDIR:-/tmp}/pi-archive-test.XXXXXX")
printf 'test-pi-archive owns temporary directory %s\n' "$tmp_root" >&2
cleanup() {
  local status=$?
  trap - EXIT
  rm -rf -- "$tmp_root"
  if [[ -e $tmp_root ]]; then
    echo "temporary test data remains: $tmp_root" >&2
    exit 1
  fi
  exit "$status"
}
trap cleanup EXIT

fail() {
  echo "test-pi-archive: $1" >&2
  exit 1
}

root="$tmp_root/sessions"
project="$root/--fixture project é--"
run() { bash "$SCRIPT" --sessions-dir "$root" "$@"; }
age() { touch -t 202001010000 "$@"; }
# Name, type, mode, size, modification time and content; optionally omit one mtime.
snapshot() {
  local ignore_mtime=${2:-}
  (cd "$1" && find . -print0 | sort -z | while IFS= read -r -d '' f; do
    # shellcheck disable=SC2012 # ls is the portable way to get type, mode and time.
    if [[ $f == "$ignore_mtime" ]]; then
      ls -ld -- "$f" | awk '{print $1, $5}'
    else
      ls -ld -- "$f" | awk '{print $1, $5, $6, $7, $8}'
    fi
    echo "$f"
    [[ ! -f $f || -L $f ]] || cksum <"$f"
  done)
}
mtime() { stat -c %.9Y "$1" 2>/dev/null || stat -f %Fm "$1"; }
mode() { stat -c %a "$1" 2>/dev/null || stat -f %Lp "$1"; }

mkdir -p "$project/evidence"
printf '{"type":"session","id":"old"}\n{"n":2}\n' >"$project/old.jsonl"
chmod 600 "$project/old.jsonl"
age "$project/old.jsonl"
for name in evidence/nested has-archive outside; do
  echo "$name" >"$project/$name.jsonl"
  age "$project/$name.jsonl"
done
echo existing >"$project/has-archive.jsonl.zst"
echo stray >"$root/top-level.jsonl"
age "$root/top-level.jsonl"
mv "$project/outside.jsonl" "$tmp_root/outside.jsonl"
ln -s "$tmp_root/outside.jsonl" "$project/link.jsonl"
mkdir "$tmp_root/elsewhere"
echo elsewhere >"$tmp_root/elsewhere/a.jsonl"
age "$tmp_root/elsewhere/a.jsonl"
ln -s "$tmp_root/elsewhere" "$root/linked-project"
echo recent >"$project/recent.jsonl"
touch -t "$(date -v-2d +%Y%m%d%H%M 2>/dev/null || date -d '2 days ago' +%Y%m%d%H%M)" "$project/recent.jsonl"
echo newest >"$project/newest.jsonl"
# An old project: its newest file stays although it is past the age limit.
mkdir "$root/idle"
echo a >"$root/idle/last.jsonl"
touch -t 202002010000 "$root/idle/last.jsonl"

cp -p "$project/old.jsonl" "$tmp_root/old.orig"

before=$(snapshot "$tmp_root")
run >"$tmp_root.preview"
preview=$(cat "$tmp_root.preview")
rm "$tmp_root.preview"
[[ $(snapshot "$tmp_root") == "$before" ]] || fail 'preview changed files'
size=$(wc -c <"$project/old.jsonl")
[[ $preview == "1 session files qualify, $((size)) bytes total."* ]] || fail "unexpected preview: $preview"

# A failing, interrupted, or concurrently modified run keeps the source.
mkdir "$tmp_root/bin"
real_zstd=$(command -v zstd)
fake_zstd() {
  printf '#!/usr/bin/env bash\n%s\n' "$1" >"$tmp_root/bin/zstd"
  chmod +x "$tmp_root/bin/zstd"
}
# shellcheck disable=SC2016 # the fake scripts expand these themselves.
for fake in 'exit 1' 'kill -TERM $PPID; sleep 1' \
  "[[ \$1 == -qdc ]] && exec echo corrupt; exec '$real_zstd' \"\$@\""; do
  fake_zstd "$fake"
  # The temporary file changes the project directory mtime even after cleanup.
  age "$project"
  before=$(snapshot "$root" "./${project##*/}")
  if PATH="$tmp_root/bin:$PATH" run --apply >/dev/null 2>&1; then fail "succeeded with fake zstd: $fake"; fi
  [[ $(snapshot "$root" "./${project##*/}") == "$before" ]] || fail "files changed with fake zstd: $fake"
done
cp -p "$project/old.jsonl" "$tmp_root/changing"
fake_zstd "[[ \$1 == -qc ]] && echo appended >>\"\$3\"; exec '$real_zstd' \"\$@\""
PATH="$tmp_root/bin:$PATH" run --apply >"$tmp_root/changed.out" 2>&1
grep -q 'changed while processing' "$tmp_root/changed.out" || fail 'change during compression not detected'
[[ -f $project/old.jsonl && ! -e $project/old.jsonl.zst ]] || fail 'changed source was archived'
[[ -z $(find "$root" -name '.pi-archive.*') ]] || fail 'temporary file left behind'
cp -p "$tmp_root/changing" "$project/old.jsonl"

snapshot "$tmp_root/elsewhere" >"$tmp_root/elsewhere.before"
run --apply >"$tmp_root/apply.out"
grep -q '^archived: 1, skipped: 4, failed: 0,' "$tmp_root/apply.out" || fail "unexpected summary: $(cat "$tmp_root/apply.out")"
[[ ! -e $project/old.jsonl && -f $project/old.jsonl.zst ]] || fail 'old file was not archived'
zstd -qdc "$project/old.jsonl.zst" | cmp - "$tmp_root/old.orig" || fail 'archive content differs'
[[ $(mtime "$project/old.jsonl.zst") == "$(mtime "$tmp_root/old.orig")" ]] || fail 'archive mtime differs'
[[ $(mode "$project/old.jsonl.zst") == 600 ]] || fail 'archive mode differs'
for kept in newest recent evidence/nested has-archive; do
  [[ -f $project/$kept.jsonl ]] || fail "$kept was touched"
done
[[ -L $project/link.jsonl && -f $root/idle/last.jsonl && -f $root/top-level.jsonl ]] || fail 'protected file was touched'
[[ $(cat "$project/has-archive.jsonl.zst") == existing ]] || fail 'existing archive was overwritten'
[[ $(snapshot "$tmp_root/elsewhere") == "$(cat "$tmp_root/elsewhere.before")" ]] || fail 'symlinked project was touched'

before=$(snapshot "$root")
run --apply >/dev/null
[[ $(snapshot "$root") == "$before" ]] || fail 'second apply was not a no-op'

echo keep >"$project/old.jsonl"
before=$(snapshot "$root")
if run restore "$project/old.jsonl.zst" >/dev/null 2>&1; then fail 'restore overwrote an existing file'; fi
[[ $(snapshot "$root") == "$before" ]] || fail 'refused restore changed files'
rm "$project/old.jsonl"

# A bad archive is reported and the remaining files are still restored.
if run restore "$project/has-archive.jsonl.zst" "$project/old.jsonl.zst" >/dev/null 2>&1; then
  fail 'bad archive restore succeeded'
fi
cmp "$project/old.jsonl" "$tmp_root/old.orig" || fail 'restored content differs'
[[ ! -e $project/old.jsonl.zst ]] || fail 'archive kept after restore'
[[ $(mtime "$project/old.jsonl") == "$(mtime "$tmp_root/old.orig")" ]] || fail 'restored mtime differs'
[[ $(mode "$project/old.jsonl") == 600 ]] || fail 'restored mode differs'
[[ -f $project/has-archive.jsonl.zst && -z $(find "$root" -name '.pi-archive.*') ]] || fail 'failed restore left debris'

# A truncated archive is refused and kept, with no partial session left.
mkdir -p "$tmp_root/corrupt/p"
head -c "$(($(zstd -qc "$tmp_root/old.orig" | wc -c) - 6))" <(zstd -qc "$tmp_root/old.orig") >"$tmp_root/corrupt/p/bad.jsonl.zst"
before=$(snapshot "$tmp_root/corrupt")
if run restore "$tmp_root/corrupt/p/bad.jsonl.zst" >/dev/null 2>&1; then fail 'truncated archive restore succeeded'; fi
[[ $(snapshot "$tmp_root/corrupt") == "$before" ]] || fail 'truncated archive restore changed files'

# A file modified after the listing but before its turn is left alone.
late="$tmp_root/late/p"
mkdir -p "$late"
for name in a b newest; do echo "$name" >"$late/$name.jsonl"; done
age "$late/a.jsonl" "$late/b.jsonl"
# While compressing one of a and b, touch the other (still old enough).
fake_zstd "if [[ \$1 == -qc && ! -e '$tmp_root/touched' ]]; then
  : >'$tmp_root/touched'
  other=a; [[ \$3 != */a.jsonl ]] || other=b
  touch -t 202001020000 '$late/'\$other.jsonl
fi
exec '$real_zstd' \"\$@\""
PATH="$tmp_root/bin:$PATH" bash "$SCRIPT" --sessions-dir "$tmp_root/late" --apply >"$tmp_root/late.out" 2>&1
grep -q 'modified since listing' "$tmp_root/late.out" || fail 'change after listing not detected'
grep -q '^archived: 1, skipped: 2, failed: 0,' "$tmp_root/late.out" || fail "unexpected summary: $(cat "$tmp_root/late.out")"
left=("$late"/[ab].jsonl) archived=("$late"/[ab].jsonl.zst)
[[ ${#left[@]} == 1 && -f ${left[0]} && ${#archived[@]} == 1 && ${left[0]} != "${archived[0]%.zst}" ]] ||
  fail 'file modified after listing was archived'

# An append after the archive is linked keeps the source and drops the archive.
linked="$tmp_root/linked/p"
mkdir -p "$linked" "$tmp_root/ln-bin"
echo old >"$linked/a.jsonl"
age "$linked/a.jsonl"
echo newest >"$linked/newest.jsonl"
# shellcheck disable=SC2016 # the fake script expands these itself.
printf '#!/usr/bin/env bash\n%q "$@" && echo appended >>"${3%%.zst}"\n' "$(command -v ln)" >"$tmp_root/ln-bin/ln"
chmod +x "$tmp_root/ln-bin/ln"
PATH="$tmp_root/ln-bin:$PATH" bash "$SCRIPT" --sessions-dir "$tmp_root/linked" --apply >"$tmp_root/linked.out" 2>&1
grep -q '^archived: 0, skipped: 2, failed: 0,' "$tmp_root/linked.out" || fail "unexpected summary: $(cat "$tmp_root/linked.out")"
[[ $(cat "$linked/a.jsonl") == $'old\nappended' && ! -e $linked/a.jsonl.zst ]] || fail 'late append was lost'
[[ -z $(find "$tmp_root/linked" -name '.pi-archive.*') ]] || fail 'temporary file left behind'

status=0
run --bogus >/dev/null 2>&1 || status=$?
[[ $status == 2 ]] || fail "unknown argument exit status: $status"
[[ $(run --help) == 'Usage: pi-archive'* ]] || fail 'missing help'

echo 'pi-archive tests passed'
