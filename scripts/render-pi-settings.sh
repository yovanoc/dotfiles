#!/usr/bin/env bash
# Render the shared Pi settings without reading a developer's live Pi state.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
HOME="$tmp" XDG_CONFIG_HOME="$tmp/.config" XDG_DATA_HOME="$tmp/.local/share" \
  chezmoi --destination "$tmp" execute-template < home/private_dot_pi/private_agent/settings.json.tmpl
