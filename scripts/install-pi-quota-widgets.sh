#!/usr/bin/env bash
# Explicit preview activation; never replace existing plugin files or preferences.
set -euo pipefail
script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
bash "$script_dir/install-pi-quota.sh"
root="${XDG_DATA_HOME:-$HOME/.local/share}/pi-quota/current/widgets"
config="${XDG_CONFIG_HOME:-$HOME/.config}"
case "$(uname -s)" in
  Darwin)
    source="$root/swiftbar/pi-quota.30s.sh"
    target="$config/swiftbar/plugins/pi-quota.30s.sh"
    ;;
  Linux)
    source="$root/dms"
    target="$config/dms/plugins/piQuota"
    ;;
  *) exit 1 ;;
esac
[[ -e $source ]] || { echo "Missing pi-quota widget" >&2; exit 1; }
mkdir -p "$(dirname "$target")"
if [[ -L $target && $(readlink "$target") == "$source" ]]; then
    echo "Widget already installed."
elif [[ -e $target || -L $target ]]; then
    echo "Refusing to overwrite $target" >&2; exit 1
else
    ln -s "$source" "$target"
fi
if [[ $(uname -s) == Darwin ]]; then
    echo "Select $config/swiftbar/plugins in SwiftBar."
else
    echo "In DMS Settings: Plugins > Scan > enable Pi Quota; then Bar > Add widget."
fi
