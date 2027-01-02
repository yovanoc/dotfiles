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

# The AUR binary has lagged upstream and lacks fields used by quota-status.
# macOS installs CodexBar through Brewfile. On Linux use the verified upstream archive.
if [[ $(uname -s) == Linux ]]; then
  (
    minimum=0.88.3
    installed=$(codexbar --version 2>/dev/null | awk '{print $NF}' || true)
    if [[ $installed =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] &&
       [[ $(printf '%s\n' "$minimum" "$installed" | sort -V | head -n 1) == "$minimum" ]]; then
      exit 0
    fi
    arch=$(uname -m)
    case "$arch" in x86_64|aarch64) ;; *) echo "Unsupported CodexBar architecture: $arch" >&2; exit 1 ;; esac
    version="v$minimum"
    archive="CodexBarCLI-$version-linux-$arch.tar.gz"
    base="https://github.com/steipete/CodexBar/releases/download/$version"
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    cd "$work"
    curl -fsSL "$base/$archive" -o "$archive"
    curl -fsSL "$base/$archive.sha256" -o "$archive.sha256"
    sha256sum -c "$archive.sha256"
    install_dir="$HOME/.local/lib/codexbar-cli/$version"
    link="$HOME/.local/bin/codexbar"
    if [[ -e $link && ! -L $link ]]; then
      echo "Refusing to overwrite an existing CodexBar executable at $link." >&2
      exit 1
    fi
    mkdir -p "$install_dir" "$HOME/.local/bin"
    tar -xzf "$archive" -C "$install_dir"
    "$install_dir/codexbar" --version
    ln -sfn "$install_dir/codexbar" "$link"
  )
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
if command -v codexbar >/dev/null 2>&1; then codexbar --version; fi
if command -v rtk >/dev/null 2>&1; then rtk --version; fi
if command -v herdr >/dev/null 2>&1; then herdr --version; fi
