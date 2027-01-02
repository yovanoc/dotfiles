#!/usr/bin/env bash
# Install a reviewed, exact public pi-quota source revision. Never access Pi secrets.
set -euo pipefail
install_extension=false
case ${1:-} in
    "") ;;
    --extension) install_extension=true; shift ;;
    *) echo "Usage: $0 [--extension]" >&2; exit 2 ;;
esac
[[ $# == 0 ]] || exit 2
script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
revision=$(cat "$script_dir/pi-quota-revision.txt")
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { echo "Invalid pi-quota revision" >&2; exit 1; }
root="${XDG_DATA_HOME:-$HOME/.local/share}/pi-quota"
release="$root/releases/$revision"
export PATH="${VP_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/vite-plus}/bin:$HOME/.vite-plus/bin:$HOME/.local/bin:$PATH"
mkdir -p "$root/releases"
if [[ ! -d "$release" ]]; then
    work=$(mktemp -d "$root/releases/.staging.XXXXXX")
    trap 'rm -rf "$work"' EXIT
    git -C "$work" init -q
    git -C "$work" fetch -q --depth=1 https://github.com/yovanoc/pi-quota.git "$revision"
    git -C "$work" checkout -q --detach FETCH_HEAD
    [[ $(git -C "$work" rev-parse HEAD) == "$revision" ]] || exit 1
    npm ci --prefix "$work/helper" --legacy-peer-deps --ignore-scripts --no-audit --no-fund
    node "$work/bin/pi-quota.mjs" --help >/dev/null
    # Another installer may win the same revision race; don't publish incomplete data.
    node -e 'const fs=require("node:fs");try{fs.renameSync(process.argv[1],process.argv[2])}catch(e){if(!["EEXIST","ENOTEMPTY"].includes(e.code))throw e}' "$work" "$release"
fi
[[ $(git -C "$release" rev-parse HEAD) == "$revision" ]] || exit 1
git -C "$release" diff --quiet HEAD -- || { echo "Modified pi-quota install" >&2; exit 1; }
test -d "$release/helper/node_modules" || { echo "Missing installed quota helper" >&2; exit 1; }
node "$release/bin/pi-quota.mjs" --help >/dev/null
node -e 'const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");const root=process.argv[1],current=path.join(root,"current"),tmp=path.join(root,".current-"+crypto.randomUUID());try{fs.symlinkSync(process.argv[2],tmp);fs.renameSync(tmp,current)}finally{try{fs.unlinkSync(tmp)}catch{}}' "$root" "$release"
echo "pi-quota installed: $revision"
if $install_extension; then
    extensions="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/extensions"
    mkdir -p "$extensions"
    target="$extensions/pi-quota-native"
    if [[ -L "$target" && $(readlink "$target") == "$root/current" ]]; then
        :
    elif [[ -e "$target" || -L "$target" ]]; then
        echo "Refusing to overwrite existing extension: $target" >&2
        exit 1
    else
        ln -s "$root/current" "$target"
    fi
    echo "Pi extension linked: $target (restart Pi to discover pi_quota)"
fi
