#!/usr/bin/env bash
# Exercises home/run_onchange_after_pi-lens-startup.sh.tmpl in a throwaway $HOME. Needs
# network once (npm pack of pinned pi-lens) and Pi's stock npm:pi-lens 4.5.3
# install (read-only, linked into the throwaway home). Never writes to the real home.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
tmp="$(mktemp -d)"
trap 'rm -r "$tmp"' EXIT

render() { chezmoi --source "$root" execute-template <"$root/home/run_onchange_after_pi-lens-startup.sh.tmpl" >"$1"; }
render "$tmp/run.sh"
sh -n "$tmp/run.sh"
grep -q "$HOME" "$root/home/run_onchange_after_pi-lens-startup.sh.tmpl" && { echo "hardcoded home in script"; exit 1; }

run() { HOME="$tmp/home" sh "${1:-$tmp/run.sh}" 2>"$tmp/err"; }
project="$tmp/home/Projects/big-leaf/control-plane"
pkg="$tmp/home/.pi/agent/local-packages/pi-lens-4.5.3-lazyseq1"
patched_sha=72073501284a58ae9255e2d7d68f0a78f3a37cd6259cd6e490db6daf8dfc14ce

real_npm="${PI_NPM_DIR:-$HOME/.pi/agent/npm}"
grep -q '"version": "4.5.3"' "$real_npm/node_modules/pi-lens/package.json" || { echo "stock pi-lens 4.5.3 not installed in $real_npm"; exit 1; }
shared_before="$(ls -A "$real_npm/node_modules" | cksum)"

# 1. No such project: nothing is created.
mkdir -p "$tmp/home"
run
[ -z "$(ls -A "$tmp/home")" ]

# 1b. Project but no stock install: warns, installs nothing.
mkdir -p "$project/.git"
run
grep -q "not installed" "$tmp/err"
[ ! -e "$pkg" ] && [ ! -e "$project/.pi" ]
mkdir -p "$tmp/home/.pi/agent"
ln -s "$real_npm" "$tmp/home/.pi/agent/npm"

# Runs the patched package's own dependency resolution: nested before shared,
# a real TypeScript parse with the shipped grammar, ast-grep, and the patch.
cat >"$tmp/resolve.mjs" <<'MJS'
import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { dirname } from "node:path";
import { createRequire } from "node:module";
const [pkg, stock] = process.argv.slice(2);
const req = createRequire(`${pkg}/dist/index.js`);
const wts = realpathSync(req.resolve("web-tree-sitter"));
const version = (dir) => JSON.parse(readFileSync(`${dir}/package.json`, "utf8")).version;
assert.equal(version(dirname(wts)), version(`${stock}/node_modules/web-tree-sitter`), `web-tree-sitter resolved to ${wts}`);
const mod = await import(`file://${wts}`);
await mod.Parser.init();
const parser = new mod.Parser();
parser.setLanguage(await mod.Language.load(`${pkg}/grammars/tree-sitter-typescript.wasm`));
assert.equal(parser.parse("let x: number = 1").rootNode.hasError, false);
assert.equal(req("@ast-grep/napi").parse("js", "a=1").root().kind(), "program");
assert.match(await (await import("node:fs/promises")).readFile(`${pkg}/dist/index.js`, "utf8"), /createBatchMapKeyNormalizer/);
MJS
resolves() { node "$tmp/resolve.mjs" "$pkg" "$real_npm/node_modules/pi-lens"; }

# 2. Existing project settings: only the pi-lens entries change.
mkdir -p "$project/.pi"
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

[ -d "$pkg/node_modules" ] && [ ! -L "$pkg/node_modules" ]
resolves

# 3. Repeat apply changes nothing.
cp "$project/.pi/settings.json" "$tmp/settings.before"
inode="$(ls -i "$pkg/dist/index.js")"
run
cmp "$tmp/settings.before" "$project/.pi/settings.json"
[ "$inode" = "$(ls -i "$pkg/dist/index.js")" ]

# 3b. A stale layout whose node_modules links to the shared root (wrong
# web-tree-sitter) is repaired without writing through it; a working layout
# with a copied nested dependency is kept as is.
rm "$pkg/node_modules" 2>/dev/null || rm -r "$pkg/node_modules"
ln -s ../../npm/node_modules "$pkg/node_modules"
! resolves 2>/dev/null
run
resolves
[ -d "$pkg/node_modules" ] && [ ! -L "$pkg/node_modules" ]
nested="$pkg/node_modules/web-tree-sitter"
cp -R "$(realpath "$nested")" "$tmp/wts" && rm "$nested" && mv "$tmp/wts" "$nested"
inode="$(ls -i "$pkg/dist/index.js")"
run
[ ! -L "$nested" ] && [ "$inode" = "$(ls -i "$pkg/dist/index.js")" ]
resolves
cmp "$tmp/settings.before" "$project/.pi/settings.json"
[ "$shared_before" = "$(ls -A "$real_npm/node_modules" | cksum)" ]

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
