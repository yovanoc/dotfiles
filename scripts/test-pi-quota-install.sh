#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
repo="$work/repo"
mkdir -p "$repo/bin" "$work/scripts" "$work/home"
cat > "$repo/bin/pi-quota.mjs" <<'JS'
console.log("fixture pi-quota");
JS
git -C "$repo" init -q
git -C "$repo" add .
git -C "$repo" -c user.name=fixture -c user.email=fixture@example.invalid -c commit.gpgsign=false commit -qm fixture
git -C "$repo" rev-parse HEAD > "$work/scripts/pi-quota-revision.txt"
cp scripts/install-pi-quota.sh "$work/scripts/"
export HOME="$work/home" XDG_DATA_HOME="$work/data"
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="url.file://$repo.insteadOf" GIT_CONFIG_VALUE_0=https://github.com/yovanoc/pi-quota.git
# URL rewrite is scoped to the isolated fixture; forbid real network protocols.
export GIT_ALLOW_PROTOCOL=file
bash "$work/scripts/install-pi-quota.sh"
bash "$work/scripts/install-pi-quota.sh"
launcher="$(pwd)/home/private_dot_local/bin/executable_pi-quota-native"
[[ $(sh "$launcher" --help) == "fixture pi-quota" ]]
test -L "$XDG_DATA_HOME/pi-quota/current"
test ! -e "$HOME/.pi"
echo "PASS: pinned, idempotent install and launcher, no Pi state"
