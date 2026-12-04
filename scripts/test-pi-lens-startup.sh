#!/usr/bin/env bash
# Exercises home/run_after_pi-lens-startup.sh.tmpl in a throwaway $HOME. Needs
# network once (npm pack of pinned pi-lens). Never touches the real home.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
tmp="$(mktemp -d)"
trap 'rm -r "$tmp"' EXIT

render() { chezmoi --source "$root" execute-template <"$root/home/run_after_pi-lens-startup.sh.tmpl" >"$1"; }
render "$tmp/run.sh"
sh -n "$tmp/run.sh"
grep -q "$HOME" "$root/home/run_after_pi-lens-startup.sh.tmpl" && { echo "hardcoded home in script"; exit 1; }

run() { HOME="$tmp/home" sh "${1:-$tmp/run.sh}" 2>"$tmp/err"; }
project="$tmp/home/Projects/big-leaf/control-plane"
pkg="$tmp/home/.pi/agent/local-packages/pi-lens-4.5.3-lazyseq1"
patched_sha=72073501284a58ae9255e2d7d68f0a78f3a37cd6259cd6e490db6daf8dfc14ce

# 1. No such project: nothing is created.
mkdir -p "$tmp/home"
run
[ -z "$(ls -A "$tmp/home")" ]

# 2. Existing project settings: only the pi-lens entries change.
mkdir -p "$project/.git" "$project/.pi"
echo '{"keep":1,"packages":["npm:other",{"source":"npm:pi-lens"}]}' >"$project/.pi/settings.json"
run
[ "$(openssl dgst -sha256 "$pkg/dist/index.js" | sed 's/.*= //')" = "$patched_sha" ]
node - "$project/.pi/settings.json" "$pkg" <<'JS'
const assert = require("node:assert/strict");
const [file, pkg] = process.argv.slice(2);
const s = JSON.parse(require("node:fs").readFileSync(file, "utf8"));
assert.equal(s.keep, 1);
assert.deepEqual(s.packages, [
  "npm:other",
  { source: "npm:pi-lens", autoload: false, extensions: ["-dist/index.js"] },
  { source: pkg, skills: [] },
]);
JS

# 3. Repeat apply changes nothing.
cp "$project/.pi/settings.json" "$tmp/settings.before"
inode="$(ls -i "$pkg/dist/index.js")"
run
cmp "$tmp/settings.before" "$project/.pi/settings.json"
[ "$inode" = "$(ls -i "$pkg/dist/index.js")" ]

# 4. Upstream mismatch (patch no longer applies): warns, exits 0, leaves settings alone.
printf 'x\n' >"$tmp/bad.patch"
sed "s#^PATCH=.*#PATCH='$tmp/bad.patch'#" "$tmp/run.sh" >"$tmp/bad.sh"
rm -r "$pkg"
run "$tmp/bad.sh"
grep -q skipped "$tmp/err"
[ ! -e "$pkg" ]
cmp "$tmp/settings.before" "$project/.pi/settings.json"

# 5. Invalid settings JSON is left untouched.
echo '{broken' >"$project/.pi/settings.json"
run
grep -q skipped "$tmp/err"
[ "$(cat "$project/.pi/settings.json")" = '{broken' ]

echo "pi-lens startup apply checks passed"
