#!/usr/bin/env bash
# Summarize direct calls and recognized typed nested-call metadata separately.
set -o pipefail

usage() {
  cat <<'EOF'
Usage: pi-session-audit.sh [--since ISO_TIMESTAMP] [--until ISO_TIMESTAMP] [--sessions-dir DIR] [--json]

Summarize metadata from Pi session JSONL files (never prompts or tool arguments),
including .jsonl.zst files made by pi-archive (needs zstd).
--since and --until accept an ISO timestamp with an offset; naive timestamps are local time.
Events after --until are excluded.
The default window is the last 48 hours.
EOF
}

error() {
  printf 'pi-session-audit.sh: %s\n' "$1" >&2
  exit 2
}

since=
until=
sessions_dir="$HOME/.pi/agent/sessions"
json_output=false
while (($#)); do
  case "$1" in
    --since)
      (($# >= 2)) || error 'missing value for --since'
      since=$2
      shift 2
      ;;
    --until)
      (($# >= 2)) || error 'missing value for --until'
      until=$2
      shift 2
      ;;
    --until=*) until=${1#*=}; shift ;;
    --since=*) since=${1#*=}; shift ;;
    --sessions-dir)
      (($# >= 2)) || error 'missing value for --sessions-dir'
      sessions_dir=$2
      shift 2
      ;;
    --sessions-dir=*) sessions_dir=${1#*=}; shift ;;
    --json) json_output=true; shift ;;
    --help|-h) usage; exit 0 ;;
    *) error "unknown argument: $1" ;;
  esac
done

if [[ $sessions_dir == '~' ]]; then
  sessions_dir=$HOME
elif [[ $sessions_dir == '~/'* ]]; then
  sessions_dir="$HOME/${sessions_dir#~/}"
fi

if ! JQ=$(command -v jq); then
  error 'jq is required; install it with `brew install jq` (or your system package manager)'
fi
if [[ ! -d $sessions_dir ]]; then
  error 'sessions directory does not exist or is not a directory'
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
filter="$script_dir/pi-session-audit.jq"

if [[ -n $since ]]; then
  # jq resolves naive timestamps in the local zone on every platform; GNU date rejects DST-gap times.
  cutoff=$("$JQ" -nr --arg mode time --arg time "$since" --arg path '' \
    --argjson cutoff 0 --argjson until null --arg window_end_local '' --arg window_start_local '' -f "$filter") || error 'invalid --since timestamp; expected ISO format'
  [[ -n $cutoff && $cutoff != null ]] || error 'invalid --since timestamp; expected ISO format'
else
  now=$(date +%s) || error 'could not read current time'
  cutoff=$((now - 172800))
fi
[[ $cutoff =~ ^-?[0-9]+([.][0-9]+)?$ ]] || error 'could not parse --since timestamp'

until_epoch=null
if [[ -n $until ]]; then
  until_epoch=$("$JQ" -nr --arg mode time --arg time "$until" --arg path '' \
    --argjson cutoff 0 --argjson until null --arg window_end_local '' --arg window_start_local '' -f "$filter") || error 'invalid --until timestamp; expected ISO format'
  [[ -n $until_epoch && $until_epoch != null ]] || error 'invalid --until timestamp; expected ISO format'
  [[ $until_epoch =~ ^-?[0-9]+([.][0-9]+)?$ ]] || error 'could not parse --until timestamp'
  "$JQ" -ne --argjson a "$until_epoch" --argjson b "$cutoff" '$a >= $b' > /dev/null || error '--until must not be earlier than --since'
fi

local_time() {
  "$JQ" -nr --argjson cutoff "$1" '
  ($cutoff | floor) as $second
  | ($second | localtime) as $local
  | ($second - ($local | mktime)) as $west
  | ($west | abs | floor) as $offset
  | ($local | strftime("%Y-%m-%dT%H:%M:%S")) as $date
  | ($offset / 3600 | floor) as $hours
  | ($offset % 3600 / 60 | floor) as $minutes
  | ($date + (if $west > 0 then "-" else "+" end)
     + (if $hours < 10 then "0" else "" end) + ($hours | tostring)
     + ":" + (if $minutes < 10 then "0" else "" end) + ($minutes | tostring))
'
}
window_start_local=$(local_time "$cutoff") || error 'could not format local cutoff'
window_end_local=
if [[ $until_epoch != null ]]; then
  window_end_local=$(local_time "$until_epoch") || error 'could not format local until'
fi

# Session files are append-only, so a file last modified before the cutoff has no
# in-window events; skip it instead of parsing gigabytes of history.
window_minutes=$(( ($(date +%s) - ${cutoff%.*}) / 60 + 1 ))
((window_minutes >= 1)) || window_minutes=1

scan_started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ) || error 'could not read scan start time'
report=$(
  find "$sessions_dir" -type f \( -name '*.jsonl' -o -name '*.jsonl.zst' \) -mmin "-$window_minutes" -print0 | {
    candidates=0
    while IFS= read -r -d '' path; do
      reader=(cat)
      if [[ $path == *.zst ]]; then
        # An interrupted pi-archive run can leave both; count the session once.
        [[ ! -f ${path%.zst} ]] || continue
        reader=(zstd -qdc)
      fi
      candidates=$((candidates + 1))
      # Archives keep their original .jsonl path so parentSession references still match.
      if summary=$("${reader[@]}" "$path" 2>/dev/null | "$JQ" -Rn --arg mode scan --arg time '' --arg path "${path%.zst}" --argjson cutoff "$cutoff" \
        --argjson until "$until_epoch" --arg window_end_local "$window_end_local" --arg window_start_local "$window_start_local" -f "$filter" 2>/dev/null); then
        [[ -n $summary ]] || summary='{"_unreadable":true}'
        printf '%s\n' "$summary"
      else
        printf '%s\n' '{"_unreadable":true}'
      fi
    done
    # The loop's own count lets the aggregate prove no candidate vanished.
    printf '{"_candidates":%d}\n' "$candidates"
  } | "$JQ" -s --arg mode aggregate --arg time '' --arg path '' --argjson cutoff "$cutoff" \
      --argjson until "$until_epoch" --arg window_end_local "$window_end_local" --arg window_start_local "$window_start_local" -f "$filter"
)
status=$?
((status == 0)) || exit "$status"
scan_ended_at=$(date -u +%Y-%m-%dT%H:%M:%SZ) || error 'could not read scan end time'
report=$(printf '%s\n' "$report" | "$JQ" --arg start "$scan_started_at" --arg end "$scan_ended_at" '.scan_timing = {started_at_utc: $start, ended_at_utc: $end}') || exit $?

if [[ $json_output == true ]]; then
  printf '%s\n' "$report" | "$JQ" -S .
else
  printf '%s\n' "$report" | "$JQ" -r '
    def counts: if length == 0 then "none" else (to_entries | sort_by(.key) | map("\(.key)=\(.value)") | join(", ")) end;
    . as $r
    | "Window start (local): \($r.window_start_local)",
      (if $r.window_end_local != null then "Window end (local): \($r.window_end_local)" else empty end),
      "Main sessions: \($r.main_sessions.older_with_activity // 0) older, \($r.main_sessions.created_within_window // 0) created in window",
      "Forks: \($r.fork_sessions.older_with_activity // 0) older, \($r.fork_sessions.created_within_window // 0) created in window",
      "Workers identified by session_info: \($r.workers.sessions) (\($r.workers.types | counts))",
      "Bash timeouts: workers calls=\($r.bash_timeouts.workers.calls), set=\($r.bash_timeouts.workers.timeout_argument_present), >3600s=\($r.bash_timeouts.workers.timeout_over_3600s); nonworker/coordinators calls=\($r.bash_timeouts.nonworker_coordinators.calls), set=\($r.bash_timeouts.nonworker_coordinators.timeout_argument_present), >3600s=\($r.bash_timeouts.nonworker_coordinators.timeout_over_3600s)",
      "Bash timeout values: workers \($r.bash_timeouts.workers.by_value | counts); nonworker/coordinators \($r.bash_timeouts.nonworker_coordinators.by_value | counts)",
      "Agent dispatches: \($r.agent_dispatches.total); max_turns \($r.agent_dispatches.max_turns | counts); model \($r.agent_dispatches.model | counts); thinking \($r.agent_dispatches.thinking | counts); background \($r.agent_dispatches.background | counts); resume \($r.agent_dispatches.resume | counts)",
      "Unique terminal notification statuses: \($r.terminal_notification_statuses_unique | counts)",
      "get_subagent_result: \($r.get_subagent_result.attempts) attempts, \($r.get_subagent_result.misses) misses (\($r.get_subagent_result.unique_missed_targets) unique targets, \($r.get_subagent_result.duplicate_misses) duplicate misses)",
      "Missing-agent failures: \($r.missing_agent_failures | tojson)",
      "Notification timing: \($r.notification_timing | tojson)",
      "Reasoning tokens: \($r.reasoning_tokens | tojson)",
      "Observed worker-span overlap proxy: \($r.workers.max_concurrency_observed_span_upper_bound)",
      (["workers", "nonworker_coordinators"][] as $g | $r.model_metrics[$g] | to_entries | sort_by(.key)[]
        | "Model \($g) \(.key): requests=\(.value.requests), input=\(.value.input), output=\(.value.output), cache_read=\(.value.cache_read), cache_write=\(.value.cache_write), cost=\(.value.cost_total)"),
      "Task evidence: \($r.task_evidence | tojson)",
      "Dispatch lifecycle: \($r.dispatch_lifecycle | tojson)",
      "Quota cache: \($r.quota_cache | tojson)",
      "Coordinator activity: \($r.coordinator_activity | tojson)",
      "Future evidence: \($r.future_evidence | tojson)",
      "Observability: \($r.observability | tojson)",
      "Scan timing (UTC): \($r.scan_timing.started_at_utc) to \($r.scan_timing.ended_at_utc)",
      "Scan reconciliation: \($r.scan_reconciliation | tojson)",
      "Scanned \($r.scan.files) files; malformed lines \($r.scan.malformed_lines); unreadable files \($r.scan.unreadable_files)",
      "Retrospective metadata: \($r.retrospective | tojson)",
      "Session files: \($r.scan.session_files); non-session JSONL: \($r.scan.non_session_jsonl_files); skipped lines: \($r.scan.skipped_lines)",
      ($r.limitations[] | "Limitations: \(.)")
  '
fi
