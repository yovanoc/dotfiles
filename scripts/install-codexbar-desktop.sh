#!/usr/bin/env bash
# Optional CodexBar desktop + community DMS widget; run as the desktop user.
set -euo pipefail
[[ $(uname -s) == Linux && $EUID -ne 0 ]] || { echo "Run on Linux as your regular user." >&2; exit 1; }
export PATH="$HOME/.local/bin:$PATH"
cli=$(command -v codexbar)
version=$(codexbar --version | awk '{print $NF}')
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Unexpected CodexBar version." >&2; exit 1; }
arch=$(uname -m)
case "$arch" in x86_64|aarch64) ;; *) echo "Unsupported architecture: $arch" >&2; exit 1 ;; esac
config="$HOME/.config"
legacy="$config/DankMaterialShell"
mkdir -p "$config/dms"
if [[ ! -e $legacy && ! -L $legacy ]]; then
  ln -s dms "$legacy"
elif [[ ! $legacy -ef $config/dms ]]; then
  echo "Existing DankMaterialShell configuration is separate from dms; reconcile manually." >&2
  exit 1
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
archive="CodexBarDesktop-v$version-linux-$arch.tar.gz"
base="https://github.com/steipete/CodexBar/releases/download/v$version"
curl -fsSL "$base/$archive" -o "$archive"
curl -fsSL "$base/$archive.sha256" -o "$archive.sha256"
sha256sum -c "$archive.sha256"
tar -xzf "$archive"
git clone --depth 1 https://github.com/quantmind-br/codexbar-dms.git plugin
python3 plugin/install.py --codexbar "$work/${archive%.tar.gz}" --cli "$cli"
echo "Enable CodexBar in DMS Settings > Plugins and add it to your bar."
echo "To upgrade: quit CodexBar, update the CLI via up, and rerun this script."
