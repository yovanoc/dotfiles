#!/usr/bin/env bash
# Real public release install; no existing user Pi state or provider requests.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME="$work/home" XDG_CONFIG_HOME="$work/config" XDG_DATA_HOME="$work/data"
export PI_CODING_AGENT_DIR="$work/agent"
mkdir -p "$HOME"
bash scripts/install-pi-quota.sh --extension
bash scripts/install-pi-quota-widgets.sh
bash scripts/install-pi-quota.sh --extension
current="$XDG_DATA_HOME/pi-quota/current"
[[ $(git -C "$current" rev-parse HEAD) == $(cat scripts/pi-quota-revision.txt) ]]
node -e 'const p=require(process.argv[1]); if(p.version!=="0.75.0") process.exit(1)' "$current/helper/node_modules/@narumitw/pi-usage/package.json"
sh home/private_dot_local/bin/executable_pi-quota-native --help | grep -q 'Usage: pi-quota'
[[ $(readlink "$PI_CODING_AGENT_DIR/extensions/pi-quota-native") == "$current" ]]
test ! -e "$PI_CODING_AGENT_DIR/auth.json"
test ! -e "$PI_CODING_AGENT_DIR/settings.json"
case $(uname -s) in
    Darwin) test -x "$XDG_CONFIG_HOME/swiftbar/plugins/pi-quota.30s.sh" ;;
    Linux) test -f "$XDG_CONFIG_HOME/dms/plugins/piQuota/plugin.json" ;;
    *) exit 1 ;;
esac
echo 'PASS: public release and locked helper installed, launcher and desktop/agent integration present; no credentials or provider requests'
