#!/usr/bin/env python3
"""Offline invariants for managed routing; never calls a model."""
import json
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parent.parent
agent = root / "home/private_dot_pi/private_agent"
settings = json.loads(subprocess.check_output(["bash", str(root / "scripts/render-pi-settings.sh")], text=True))
config = json.loads((agent / "private_model-fallback/config.json").read_text())
assert (settings["defaultProvider"], settings["defaultModel"], settings["defaultThinkingLevel"]) == (
    "openai", "gpt-6.2-sol", "medium"
)
assert config["version"] == 1 and config["enabled"] and config["autoRetry"] is False
rules = config["rules"]
assert len({r["name"] for r in rules}) == len(rules)
for rule in rules:
    assert rule["statuses"] and rule["cooldownMs"] > 0
    fallback = rule["fallback"]
    # Rules cannot see the daily budget, so automatic fallback never enters the prepaid API.
    assert fallback["provider"] not in ("anthropic-api", "opencode")
    assert "contributor" not in rule["fallback"]["model"]
    assert 400 not in rule["statuses"]  # unrelated bad requests must not cause spending elsewhere

def target(provider, model, status):
    for rule in rules:
        if status not in rule["statuses"]:
            continue
        if provider in rule.get("matchProviders", []) or {"provider": provider, "model": model} in rule.get("matchModels", []):
            return rule["fallback"]
    return None

for status in (401, 402, 429, 500, 502, 503, 504, 529):
    for model in ("kimi-k3", "claude-haiku-5-5", "gpt-6-luna"):
        assert target("opencode-go", model, status) == {"provider": "github-copilot", "model": "gpt-6-luna"}
    assert target("github-copilot", "gpt-6-luna", status) == {"provider": "openai", "model": "gpt-6-luna"}
    assert target("openai", "gpt-6-luna", status) == {"provider": "anthropic", "model": "claude-sonnet-5-6"}
    for model in ("claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"):
        result = target("anthropic", model, status)
        assert result is not None
        assert result == ({"provider": "github-copilot", "model": "gpt-6-luna"} if "haiku" in model else {"provider": "openai", "model": "gpt-6.2-sol"})
assert target("anthropic-api", "claude-sonnet-5-6", 400) is None
terra_id = "openai/gpt-6.1-terra"
assert terra_id in settings["enabledModels"]
assert "openai/gpt-6.2-sol" in settings["enabledModels"]
assert {"anthropic/claude-opus-5-6", "anthropic/claude-sonnet-5-6"} <= set(settings["enabledModels"])
assert settings["compaction"]["modelOverrides"]["anthropic/claude-opus-5-6"]["reserveTokens"] == 728000
assert {"openai/gpt-6.3-astra", "anthropic/claude-fable-5-2", "openai/gpt-6-luna"} <= set(settings["enabledModels"])
assert "openai/gpt-6.2-astra" not in settings["enabledModels"]
assert "openai/gpt-6.1-sol" not in settings["enabledModels"]
assert "openai/gpt-6-astra" not in settings["enabledModels"]
assert all(
    r["fallback"] == {"provider": "openai", "model": "gpt-6.2-sol"}
    for r in rules
    if r["name"].startswith(("anthropic-quota-or-auth", "anthropic-transient", "anthropic-api-"))
)
models = json.loads((agent / "private_models.json").read_text())
api_models = {model["id"]: model for model in models["providers"]["anthropic-api"]["models"]}
assert {"claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"} <= api_models.keys()
assert api_models["claude-opus-5-6"]["name"] == "Claude Opus 5.6 (API)"
assert api_models["claude-sonnet-5-6"]["name"] == "Claude Sonnet 5.6 (API)"
# Native OpenAI metadata and authentication belong to Pi, not managed overrides.
assert "openai" not in models["providers"]
policy = (agent / "private_docs/coordinator.md").read_text()
routing = (agent / "private_docs/coordinator-routing.md").read_text()
root_policy = policy.split("## Dispatch", 1)[0]
assert "Workers prepare packets" in root_policy
root_flat = " ".join(root_policy.split())
assert "Dispatch first" in root_flat and "goes to workers" in root_flat
assert "delegation of packet preparation is never compulsory" in root_flat
assert "independent worker" in root_flat and "bounded parallel packets" in root_flat
assert "coordinator-routing.md" in policy
assert "coordinator-execution.md" in policy and "coordinator-execution.md#packet-template" in policy
assert "coordinator-execution.md#pr-delivery-and-permission-handoff" in policy
assert "coordinator-execution.md#handoff-and-unattended-mode" in policy
# Quick direct work is allowed; no hard root-Bash gate remains in the policy.
policy_flat = " ".join(policy.split())
assert "quick bounded reads and checks directly" in policy_flat and "Quick direct Bash" in policy_flat
assert not any(t in policy_flat.lower() for t in ("root-bash", "whitespace", "word count", "word-count"))
execution = (agent / "private_docs/coordinator-execution.md").read_text()
for heading in ("## PR delivery and permission handoff", "## Handoff and unattended mode", "## Packet template"):
    assert heading.lower() in execution.lower(), heading
dispatch = " ".join(policy.split("## Dispatch", 1)[1].split("## Routing", 1)[0].split())
assert all(term in dispatch for term in ("task graph", "dependency IDs", "exact ownership", "`ready`", "`running`", "`blocked`", "`done`", "worker ID", "concrete blocker"))
assert "One completion refills one eligible slot" in dispatch and "without waiting for peers" in dispatch
assert "if four accumulate, refill up to four" in dispatch and "never wait for four" in dispatch
assert "required evidence is accepted" in dispatch and "not ready-task coverage" in dispatch
assert all(x in dispatch for x in ("fast_task_ready({task_ids})", "fast_task_dispatch({task_ids, capacity: {source: \"coordinator-ledger\", active}})", "metadata.fastTask", "schemaVersion: 1", "ownedPaths", "dependencies", "grants", "prewritten packet", "loaded and approved", "not measured native occupancy"))
launch = dispatch.split("**Launch.**", 1)[1].split("**Roles.**", 1)[0]
assert "use native `Agent` for a single ready packet" in launch, "a singleton should use Agent"
assert "only to batch two or more already-approved, ready packets that fit now" in launch
assert "Choose per launch" in launch and "never wait for a batch to refill a slot" in launch
assert "effective `maxConcurrent`" in dispatch and "50-lane campaign cap" in dispatch and "authorization and ownership" in dispatch
assert "never invent work to fill slots" in dispatch and "Capacity is not readiness" in dispatch
completion = " ".join(policy.split("## Completion, recovery and budgets", 1)[1].split("## Conditional reading", 1)[0].split())
assert "refill ready packets first" in completion and "recompute readiness and refill again" in completion
assert "name the actual blockers instead of declaring it done" in completion
assert "aggregate occupancy" in dispatch and "foreground, scheduled and nested" in dispatch and "reserved or unresolved" in dispatch
assert "Fail closed" in dispatch and "stop dispatching" in dispatch and "cannot be verified" in dispatch
assert "Substantive verification stays with an independent" in policy_flat
assert "Set `max_turns` on every call from the work" in completion and "Never silently enlarge a user budget" in completion
assert "prefer a larger budget over a mid-work abort" in completion and "1–1000" in completion
routing_flat = " ".join(routing.split())
assert "4,000 characters" not in routing_flat and "`max_turns: 20`" not in routing_flat
assert "first try an eligible stronger model at the same or lower effort" in routing_flat
assert "before any effort above `high`" in routing_flat and "verified reasoning miss" in routing_flat
assert "a user pin wins" in routing_flat and "quota or credit holds still apply" in routing_flat
sol_policy = routing_flat.split("Every fresh explicit Sol", 1)[1].split("Use each route's", 1)[0]
assert "worker dispatch needs" in sol_policy and "MODEL RATIONALE:" in sol_policy
assert "verified lighter-route miss" in sol_policy and "no suitable eligible alternative" in sol_policy
assert "qualification-only" not in routing
task_priorities, following = routing.split("### Task priorities", 1)[1].split("### Provider selection", 1)
provider_selection = following.split("\n### ", 1)[0]
task_rows = [line for line in task_priorities.splitlines() if line.startswith("|")]
assert not any(f"{provider}/" in row for row in task_rows for provider in (
    "anthropic", "anthropic-api", "openai", "github-copilot", "opencode-go",
))
for task in ("Concise writing or revision from supplied material", "Scoped code fixes with clear inputs", "Defined visual/computer tasks"):
    row = next(row for row in task_rows if row.startswith("| " + task))
    assert "Terra `medium` → Sol `medium`" in row
assert f"`{terra_id}`" in provider_selection and "`openai/gpt-6.2-sol`" in provider_selection
assert "`openai/gpt-6.3-astra`" in provider_selection
assert all(effort in provider_selection for effort in ("`low`", "`medium`", "`high`", "`xhigh`", "`max`"))
assert "not Pro or Ultrafast" in provider_selection
assert "verified acceptance miss" in routing
assert "API estimates are not ChatGPT credit-debit rates" in routing
assert "Reserve" in routing and "Full" in routing
assert '"refresh":true' in routing and "60 seconds" in routing and "original `capturedAt`" in routing
assert "failed refresh" in routing and "each ready batch; reuse it only within that batch" not in routing
assert "tools.quota_status({compact: true, resetSignals: true})).compact" in routing
assert "pace tie-break: eligible" in routing
reset_policy = " ".join(routing.split("5. A matching", 1)[1].split())
assert all(term in reset_policy for term in (
    "dated global reset announcement", "10-point weekly-gap exception",
    "fresh native ChatGPT plan weekly window below 80%",
    "all applicable", "Normal", "no already-observed reset",
    "within 24 hours", "Recheck the deadline when dispatching",
    "never changes model, effort, caps, holds, spending or work volume",
    "does not trigger live route switching",
    "codex-reset-observation", "never log quota values",
))
assert "resetSignals: true" in policy
reset_doc = (root / "docs/pi-codex-reset-signals.md").read_text()
assert "both trackers" in reset_doc and "uncalibrated band" in reset_doc
assert "no already-observed" in reset_doc and "does not perform live switching" in reset_doc
go_provider = " ".join(provider_selection.split("- **Claude:**", 1)[0].split())
assert all(term in go_provider for term in ("shared allowance", "opencode-go/claude-haiku-5-5", "opencode-go/gpt-6-luna"))
pace_order = go_provider.index("weekly-pace")
assert "After Anthropic catch-up and prepaid checks" in go_provider
assert "when prepaid is unavailable" in go_provider
assert all(go_provider.index(model) < pace_order for model in ("opencode-go/claude-haiku-5-5", "opencode-go/gpt-6-luna"))
assert all(term in go_provider for term in ("three native Go windows", "fresh", "known", "Normal", "duration", "headroom", "non-Go"))
claude_provider = " ".join(provider_selection.split("- **Claude:**", 1)[1].split("- **Luna:**", 1)[0].split())
assert "Resolve the provider in [dispatch order](#reset-aware-preference)" in claude_provider
assert all(model in provider_selection for model in ("anthropic-api/claude-sonnet-5-6", "anthropic/claude-sonnet-5-6", "anthropic-api/claude-opus-5-6", "anthropic/claude-opus-5-6"))
assert all(term in provider_selection for term in ("Opus 5.6 and Sonnet 5.6", "`medium`", "adaptive thinking", "`off`"))
for task, first in (
    ("Bounded read-only mapping", "Luna `high`"),
    ("Narrow:", "Luna `low`"),
    ("Short extraction", "Luna `low`"),
    ("Substantive implementation", "Luna `high`"),
    ("Bounded planning", "Luna `high`"),
    ("Genuinely difficult", "Sol `xhigh`"),
    ("Deep or cross-layer review", "Sol `xhigh`"),
    ("Architecture", "Sol `xhigh`"),
    ("Open-ended visual", "Astra `medium`"),
    ("High-stakes synthesis", "Astra `xhigh`"),
    ("Hours-long migration", "Fable `high`"),
):
    row = next(row for row in task_rows if row.startswith("| " + task))
    assert row.split("|")[2].strip().startswith(first), row
balance = routing_flat.split("### Reset-aware preference")[1].split("### Anthropic prepaid")[0]
for term in (
    "70–80%", "Exclude API, Go and Copilot", "five-hour window is a cap only",
    "fresh, known Anthropic weekly pace", "0 < hoursLeft <= 24",
    "24 < hoursLeft <= 48` and `gap < 0", "95% Reserve and 100% Full",
    "OpenAI's gap is at least 10 percentage points larger", "Expire it at that reset",
    "Never assume an early reset", "Never add work",
):
    assert term in balance, term
catch_up = balance.split("2. **Anthropic catch-up:**", 1)[1].split("3. **Anthropic prepaid:**", 1)[0]
prepaid = balance.split("3. **Anthropic prepaid:**", 1)[1].split("4. **Ordinary routing:**", 1)[0]
assert "use `anthropic/` before `anthropic-api/`" in catch_up
assert "If no eligible subscription slot fits, continue to prepaid" in catch_up
assert "choose eligible `anthropic-api/` Haiku or Sonnet before the ordinary Go/OpenAI order" in prepaid
assert "equally suited" in prepaid and "Never promote a model or raise effort" in prepaid
assert "no suitable API lane is available, continue to ordinary routing" in prepaid
assert "`monthSpendUsd` is informational" in routing and "elapsed UTC-month days" not in routing
assert "standing authorization: do not ask again" in routing_flat and "$20 reserve" in routing_flat
assert "within the daily budget" in routing_flat and "`ROUTE Claude workers:`" in routing_flat
assert "grant pace" not in routing and "baseline remaining" not in routing
assert "absent from the bundled Go catalog" in routing
coordinator_model = " ".join(routing.split("### Coordinator model", 1)[1].split("### Worker model", 1)[0].split())
assert "New unpinned starts use `openai/gpt-6.2-sol` `medium`" in coordinator_model
assert "`anthropic/claude-opus-5-6` `medium`" in coordinator_model
assert "deliberate manual user choice" in coordinator_model and "installed model catalog reports as supported" in coordinator_model
assert "`openai/gpt-6.3-astra`" in coordinator_model and "`anthropic/claude-fable-5-2`" in coordinator_model
assert "never proposes Astra or Fable as a routine switch" in coordinator_model and "unverified fallback" in coordinator_model
assert "does not change worker routing" in coordinator_model and "`anthropic-api/` Fable" in coordinator_model
assert "Never select as coordinator, by default, startup configuration, automatic fallback" in coordinator_model
flat = " ".join((policy + "\n" + execution).split())
assert "managed start: Sol `medium`" in flat and "Opus 5.6 `medium`" in flat and "deliberate manual user choice of Astra or Fable" in flat
assert "if a fallback leaves root off Opus/Sol `medium` (or on `anthropic-api/`)" in flat and "ask the user to switch" in flat
assert "Only a runtime that verifiably still matches the user's deliberate Astra/Fable choice is exempt" in flat
assert "Never assume forwarding works" in flat
assert "#495" in flat and "unproven here" in flat
assert "An explicit deny" in flat and "no fresh-invocation fallback" in flat and "`confirmation_unavailable`" in flat
assert "unresolved `BLOCKED OPERATIONS:`" in flat and "record the task `blocked`" in flat
assert "keep authorized independent packets running" in flat and "never report the whole task complete" in flat
agents = agent / "private_agents"
for role in ("Explore", "Plan", "effect-senior", "general-purpose", "implementer", "reviewer", "ui-ux"):
    text = " ".join((agents / f"{role}.md").read_text().split())
    assert "Mandatory blocked operations:" in text and "`BLOCKED OPERATIONS:`" in text, role
    assert "`confirmation_unavailable`" in text and "explicit deny" in text and "never report it as complete" in text, role
    assert "secret values redacted" in text, role
assert "BLOCKED OPERATIONS:" in (agents / "implementer.md").read_text().split("## Return", 1)[1].split("```", 2)[1]
assert "BLOCKED OPERATIONS:" in (agents / "reviewer.md").read_text().rsplit("```text", 1)[1].split("```", 1)[0]
plan = (agents / "Plan.md").read_text()
assert plan.index("Mandatory blocked operations:") < plan.index("End your response with:") < plan.index("### Packets") < plan.index("### Critical Files")
assert plan.rstrip().splitlines()[-1].startswith("BLOCKED OPERATIONS:") and "Blocked operations" not in plan
shared = " ".join((agent / "AGENTS.md").read_text().split())
assert "mandatory blocked operation" in shared and "never assumed" in shared
assert "explicit deny is a refusal, not that fallback" in shared
changes = " ".join((root / "docs/pi-workflow-changes.md").read_text().split())
assert "astra-fable-root-and-blocked-operations" in changes and "assigned private scratch directory" in changes
assert "unexplained statusless provider error `Request blocked.` (not every statusless error)" in flat
assert "report it once; do not retry automatically, switch models or change quotas" in flat
assert "reconcile prior tool results, dispatch IDs and edits" in flat and "never replaying effects" in flat
assert "`${TMPDIR:-/tmp}` only when no scratch path was assigned" in shared and "never a hardcoded `/tmp`" in shared
assert 'under the packet\'s assigned private scratch directory' in shared and "under `${TMPDIR:-/tmp}`," not in shared
assert "`mktemp` output in scratch, not `/tmp`" in flat
print("Pi routing invariants passed")
