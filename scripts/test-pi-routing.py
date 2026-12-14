#!/usr/bin/env python3
"""Offline invariants for managed routing; never calls a model."""
import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
agent = root / "home/private_dot_pi/private_agent"
settings = json.loads((agent / "settings.json").read_text())
config = json.loads((agent / "private_model-fallback/config.json").read_text())
assert (settings["defaultProvider"], settings["defaultModel"], settings["defaultThinkingLevel"]) == (
    "anthropic", "claude-opus-5-5", "medium"
)
assert config["version"] == 1 and config["enabled"] and config["autoRetry"] is False
rules = config["rules"]
assert len({r["name"] for r in rules}) == len(rules)
API_FALLBACK_MODELS = ("claude-sonnet-5-5", "claude-haiku-5-5")
API_FALLBACK_RULES = ("anthropic-sonnet-quota-or-auth", "anthropic-haiku-quota-or-auth")
names = [r["name"] for r in rules]
assert all(name in names and names.index(name) < names.index("anthropic-quota-or-auth") for name in API_FALLBACK_RULES)
for rule in rules:
    assert rule["statuses"] and rule["cooldownMs"] > 0
    fallback = rule["fallback"]
    if fallback["provider"] == "anthropic-api":
        # Only same-model quota/auth fallback from the matching Anthropic model is approved.
        assert rule["name"] in API_FALLBACK_RULES and fallback["model"] in API_FALLBACK_MODELS
        assert rule.get("matchModels") == [{"provider": "anthropic", "model": fallback["model"]}]
        assert set(rule["statuses"]) <= {401, 402, 429}
    else:
        assert fallback["provider"] != "opencode"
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
    assert target("openai", "gpt-6-luna", status) == {"provider": "anthropic", "model": "claude-sonnet-5-5"}
    for model in ("claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"):
        result = target("anthropic", model, status)
        assert result is not None
        if status in (401, 402, 429) and model in API_FALLBACK_MODELS:
            assert result == {"provider": "anthropic-api", "model": model}
        else:
            assert result["provider"] != "anthropic-api"
assert target("anthropic-api", "claude-sonnet-5-5", 400) is None
terra_id = "openai/gpt-6.1-terra"
assert terra_id in settings["enabledModels"]
assert "openai/gpt-6.2-sol" in settings["enabledModels"]
assert "openai/gpt-6.3-astra" in settings["enabledModels"]
assert "openai/gpt-6.2-astra" not in settings["enabledModels"]
assert "openai/gpt-6.1-sol" not in settings["enabledModels"]
assert "openai/gpt-6-astra" not in settings["enabledModels"]
assert all(
    r["fallback"] == {"provider": "openai", "model": "gpt-6.2-sol"}
    for r in rules
    if r["name"].startswith(("anthropic-quota-or-auth", "anthropic-transient", "anthropic-api-"))
)
models = json.loads((agent / "private_models.json").read_text())
# Native OpenAI metadata and authentication belong to Pi, not managed overrides.
assert "openai" not in models["providers"]
policy = (agent / "private_docs/coordinator.md").read_text()
routing = (agent / "private_docs/coordinator-routing.md").read_text()
root_policy = policy.split("## Dispatch", 1)[0]
assert "Workers prepare packets" in root_policy
assert "delegates" in root_policy and "substantive verification" in root_policy
assert "independent verification" in root_policy and "bounded parallel packets" in root_policy
assert "coordinator-routing.md" in policy
dispatch = " ".join(policy.split("## Dispatch", 1)[1].split("## Routing reference", 1)[0].split())
assert all(term in dispatch for term in ("task graph ledger", "dependency IDs", "exact ownership", "`ready`", "`running`", "`blocked`", "`done`", "worker ID", "concrete blocker"))
assert "each worker completion" in dispatch and "completion suffices to refill one eligible slot" in dispatch
assert "four completions accumulate" in dispatch and "up to four eligible slots" in dispatch and "never wait for four" in dispatch
assert "required evidence is accepted" in dispatch and "not ready-task coverage" in dispatch
assert all(x in dispatch for x in ("fast_task_ready({task_ids})", "fast_task_dispatch({task_ids, capacity: {source: \"coordinator-ledger\", active}})", "metadata.fastTask", "schemaVersion: 1", "ownedPaths", "dependencies", "grants", "prewritten packet", "loaded and approved", "not measured native occupancy"))
assert "shared caps" in dispatch and "pins and ownership" in dispatch
completion = " ".join(policy.split("## Completion, recovery and budgets", 1)[1].split("## Conditional reference", 1)[0].split())
assert "recompute readiness and refill again after acceptance" in completion
assert "name its actual blockers instead of declaring it done" in completion
sol_policy = routing.split("Sol is an exception", 1)[1].split("Use each route's", 1)[0]
assert "fresh explicit Sol worker dispatch" in sol_policy and "MODEL RATIONALE:" in sol_policy
assert "prior verified lighter-route" in sol_policy and "no suitable eligible alternative" in sol_policy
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
assert "absent from the bundled Go catalog" in routing
coordinator_model = " ".join(routing.split("### Coordinator model", 1)[1].split("### Worker model", 1)[0].split())
assert "`anthropic/claude-opus-5-5` `medium`" in coordinator_model and "`openai/gpt-6.2-sol` `medium`" in coordinator_model
assert "deliberate manual user choice" in coordinator_model and "installed model catalog reports as supported" in coordinator_model
assert "`openai/gpt-6.3-astra`" in coordinator_model and "`anthropic/claude-fable-5-2`" in coordinator_model
assert "never proposes Astra or Fable as a routine switch" in coordinator_model and "unverified fallback" in coordinator_model
assert "does not change worker routing" in coordinator_model and "`anthropic-api/` Fable" in coordinator_model
assert "Never select as coordinator, by default, startup configuration, automatic fallback" in coordinator_model
flat = " ".join(policy.split())
assert "Opus 5.5 `medium`" in flat and "deliberate manual user choice of Astra or Fable" in flat
assert "not a fallback while the active runtime still matches" in flat and "unverified fallback and stop" in flat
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
assert "`mktemp` output and receipts in it, not `/tmp`" in flat
print("Pi routing invariants passed")
