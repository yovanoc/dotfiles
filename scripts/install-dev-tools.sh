#!/usr/bin/env bash
# Explicit, repeatable bootstrap for tools managed outside the package manager.
set -euo pipefail

case "$(uname -s)" in
  Darwin|Linux) ;;
  *) echo "Unsupported platform." >&2; exit 1 ;;
esac

if [[ $EUID -eq 0 ]]; then
  echo "Run this script as your regular user, not root." >&2
  exit 1
fi

export PATH="${VP_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/vite-plus}/bin:$HOME/.vite-plus/bin:$HOME/.local/bin:$PATH"

# Keep existing direct installs (and their runtime preferences) intact.
if ! command -v vp >/dev/null 2>&1; then
  curl -fsSL https://vite.plus | VP_NODE_MANAGER=yes VP_PM_MANAGER=yes bash -s -- --yes
  command -v vp >/dev/null 2>&1 || { echo "Vite+ installed but vp is not on PATH." >&2; exit 1; }
  vp env default 26
fi

# macOS installs Herdr through Brewfile.
if [[ $(uname -s) == Linux ]] && ! command -v herdr >/dev/null 2>&1; then
  curl -fsSL https://herdr.dev/install.sh | sh
  command -v herdr >/dev/null 2>&1 || { echo "Herdr installed but not on PATH." >&2; exit 1; }
fi

# macOS installs RTK through Brewfile; Linux uses the upstream binary installer.
if [[ $(uname -s) == Linux ]] && ! command -v rtk >/dev/null 2>&1; then
  curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/master/install.sh | sh
  command -v rtk >/dev/null 2>&1 || { echo "RTK installed but not on PATH." >&2; exit 1; }
fi

# Verify execution, not just the presence of the downloaded runtime.
# Use the home directory to avoid a project-specific Node pin.
(
  cd "$HOME"
  vp --version
  node --version
  npm --version
)
# Pi uses its managed installer on both platforms. Keep existing installs.
if ! command -v pi >/dev/null 2>&1; then
  (
    cd "$HOME"
    curl -fsSL https://pi.dev/install.sh | sh
  )
  command -v pi >/dev/null 2>&1 || { echo "Pi installed but not on PATH." >&2; exit 1; }
fi

pi --version
if command -v rtk >/dev/null 2>&1; then rtk --version; fi
if command -v herdr >/dev/null 2>&1; then herdr --version; fi
