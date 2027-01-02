#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
if ! command -v pacman >/dev/null; then
    echo "This script requires Arch Linux." >&2
    exit 1
fi
desktop=false
t2=false
for arg in "$@"; do
    case "$arg" in
        --desktop) desktop=true ;;
        --apple-t2) t2=true ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done
manifests=("$root/packages/arch.txt")
if $desktop; then manifests+=("$root/packages/desktop.txt"); fi
if $t2; then
    model=$(cat /sys/class/dmi/id/product_name 2>/dev/null || true)
    if [[ $model != MacBookPro15,1 ]]; then
        echo "Apple T2 profile currently validated only for MacBookPro15,1." >&2
        exit 1
    fi
    if ! pacman-conf --repo-list | grep -Fxq arch-mact2; then
        echo "Configure the T2 repository using the documented installation procedure first." >&2
        exit 1
    fi
    manifests+=("$root/packages/apple-t2.txt")
fi
package_list=$(cat "${manifests[@]}" | sed '/^[[:space:]]*#/d; /^[[:space:]]*$/d' | sort -u)
if [[ -z $package_list ]]; then
    echo "No packages selected; aborting." >&2
    exit 1
fi
mapfile -t packages <<< "$package_list"
sudo pacman -S --needed "${packages[@]}"
if $desktop; then
    if command -v paru >/dev/null; then
        mapfile -t aur < "$root/packages/arch-aur.txt"
        paru -S --needed "${aur[@]}"
    else
        echo "Install paru from reviewed sources, then rerun this script to install the AUR manifest"
    fi
fi
