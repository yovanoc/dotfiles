#!/usr/bin/env bash
# chezmoi apply/update post-hook (see home/.chezmoi.toml.tmpl). Appends one JSON line to
# ~/.local/state/pi-workflow/applies.jsonl when a tracked Pi workflow target's hash differs
# from the last recorded one. Records paths and sha256 only, never contents. Never fails the apply.
# Lives in scripts/, not home/: the hook runs it from the source checkout, so no target copy exists.
# settings.json is hashed over workflow keys only (WORKFLOW_KEYS), since Pi rewrites runtime keys.
warn() { echo "pi-workflow-apply-record: $*" >&2; exit 0; }
# Run the body in a child so any failure (set -e, pipefail) becomes one warning and exit 0.
# An ERR trap is not used: it also fires inside $(...) subshells, where its exit would mask the failure.
[ "${1:-}" = --run ] || { bash "$0" --run || warn "failed; nothing recorded"; exit 0; }
set -euo pipefail

# A dry run writes nothing, so it must not record or advance state.
# Value-taking short flags (chezmoi --help, apply --help): -c -D -i -o -R -S -W -x. Bool shorts: -h -k -n -P -r -v.
# Dry-run values match chezmoi's strconv.ParseBool true set: 1 t T TRUE true True.
is_dry_short() {
  local w="${1#-}" i c
  case "$w" in '' | *[!A-Za-z]*) return 1 ;; esac
  for ((i = 0; i < ${#w}; i++)); do
    c="${w:i:1}"
    [ "$c" = n ] && return 0
    case "$c" in c | D | i | o | R | S | W | x) return 1 ;; esac
  done
  return 1
}
set -f # split CHEZMOI_ARGS without globbing
for a in ${CHEZMOI_ARGS:-}; do
  case "$a" in
    --dry-run | --dry-run=1 | --dry-run=t | --dry-run=T | --dry-run=TRUE | --dry-run=true | --dry-run=True) exit 0 ;;
    -*) is_dry_short "$a" && exit 0 ;;
  esac
done
set +f

tree="${CHEZMOI_WORKING_TREE:-$(cd "$(dirname "$0")/.." && pwd)}"
agent="$HOME/.pi/agent"
dir="$HOME/.local/state/pi-workflow"
log="$dir/applies.jsonl" state="$dir/applies.state.tsv"
WORKFLOW_KEYS='{packages,defaultProvider,defaultModel,defaultThinkingLevel,enabledModels,compaction,retry,followUpMode,steeringMode}'

command -v jq >/dev/null || warn "jq is required"
command -v shasum >/dev/null || warn "shasum is required"
mkdir -p "$dir"
[ -w "$dir" ] || warn "$dir is not writable"

# Current hashes as "~/path<TAB>sha256" lines.
current=""
for f in "$agent"/docs/*.md "$agent"/agents/*.md "$agent"/extensions/*.ts "$agent"/prompts/*.md \
  "$agent"/model-fallback/config.json; do
  [ -f "$f" ] || continue
  current+="~${f#"$HOME"}"$'\t'"$(shasum -a 256 <"$f" | cut -d' ' -f1)"$'\n'
done
if [ -f "$agent/settings.json" ]; then
  h="$(jq -S -c "$WORKFLOW_KEYS" "$agent/settings.json" | shasum -a 256 | cut -d' ' -f1)"
  current+="~/.pi/agent/settings.json"$'\t'"$h"$'\n'
fi

touch "$state"
changed="$(printf '%s' "$current" | awk -F'\t' 'FILENAME==ARGV[1]{old[$1]=$2; next} old[$1]!=$2' "$state" - \
  | jq -R -s -c 'split("\n") | map(select(length>0) | split("\t") | {path: .[0], sha256: .[1]})')"
[ "$changed" != "[]" ] || exit 0

head="$(git -C "$tree" rev-parse HEAD 2>/dev/null || echo unknown)"
dirty=false
[ -z "$(git -C "$tree" status --porcelain 2>/dev/null)" ] || dirty=true
ts="$(perl -MTime::HiRes=gettimeofday -MPOSIX=strftime -e '
  ($s,$us)=gettimeofday; @l=localtime($s); $z=strftime("%z",@l); $z=~s/(\d\d)$/:$1/;
  printf "%s.%03d%s", strftime("%Y-%m-%dT%H:%M:%S",@l), $us/1000, $z')"

jq -n -c --arg ts "$ts" --arg head "$head" --argjson dirty "$dirty" --argjson changed "$changed" \
  '{ts: $ts, sourceHead: $head, sourceDirty: $dirty, changed: $changed}' >>"$log"
# State only advances after the log line is written, so a failed append is retried next apply.
tmpstate="$(mktemp "$dir/applies.state.XXXXXX")"
printf '%s' "$current" >"$tmpstate"
mv "$tmpstate" "$state"
