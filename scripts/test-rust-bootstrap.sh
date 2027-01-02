#!/usr/bin/env bash
# Test the managed Rust bootstrap without network or modifying an installed toolchain.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
cat > "$tmp/bin/uname" <<'EOF'
#!/bin/sh
echo Linux
EOF
cat > "$tmp/bin/rustup" <<'EOF'
#!/bin/sh
printf '%s\n' "$*" >> "$TEST_LOG"
case "$*" in
  default) test -f "$TEST_STATE" ;;
  "default stable") touch "$TEST_STATE" ;;
  *) exit 99 ;;
esac
EOF
chmod +x "$tmp/bin/uname" "$tmp/bin/rustup"
export PATH="$tmp/bin:$PATH" HOME="$tmp" TEST_LOG="$tmp/log" TEST_STATE="$tmp/default"
sh home/run_once_after_zz-machine-setup.sh
sh home/run_once_after_zz-machine-setup.sh
test "$(cat "$TEST_LOG")" = "$(printf 'default\ndefault stable\ndefault')"
echo "Rust toolchain bootstrap tests passed"
