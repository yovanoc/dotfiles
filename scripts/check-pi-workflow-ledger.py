#!/usr/bin/env python3
"""Check docs/pi-workflow-changes.md against git history and the live ~/.pi.

  check-pi-workflow-ledger.py git   CI-safe: trailers, entries and commits agree.
  check-pi-workflow-ledger.py live  local: PENDING entries whose targets are already written.

Ledger entry format (see the ledger header): each `## ` entry carries
`Ledger-Slugs:` (all Pi-Workflow trailer slugs it covers) and, once committed,
`Ledger-Commits:` (informational: not checked in git mode, since a commit cannot
name its own sha and squash or rebase merges rewrite shas; live mode uses it as a
hint). The header may carry one `Ledger-Cutoff: <sha>` line: commits reachable
from it need no trailer.
Findings print one per line; exit 1 when any exist. Read-only: never writes
to the home directory and never runs chezmoi apply.
"""
import sys

if sys.version_info < (3, 11):  # noqa: UP036 explicit check for a clear message
    sys.exit("check-pi-workflow-ledger.py needs Python 3.11 or later (datetime.fromisoformat); found " + sys.version.split()[0])

import argparse
import datetime as dt
import json
import re
import subprocess
from pathlib import Path

PI_SOURCE = "home/private_dot_pi/"
ATTR_PREFIXES = ("exact_", "private_", "readonly_", "executable_", "empty_", "create_")


def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, check=True).stdout


def parse_ledger(text):
    """Return (header, entries) split on `## ` headings."""
    parts = re.split(r"(?m)^(?=## )", text)
    entries, offset = [], len(parts[0])

    def field(part, name):
        lines = re.findall(rf"(?m)^{name}:[ \t]*(.*)$", part)
        return [v for line in lines for v in re.split(r"[,\s]+", line.strip()) if v]

    for part in parts[1:]:
        heading = part.splitlines()[0][3:]
        entries.append({
            "heading": heading,
            "pending": heading.split(" — ")[0].strip() == "PENDING",
            "has_slugs": bool(re.search(r"(?m)^Ledger-Slugs:", part)),
            # Without Ledger-Slugs a slug-like heading suffix still identifies the entry (flagged by check_git).
            "slugs": field(part, "Ledger-Slugs") or re.findall(r"— ([a-z0-9-]+)$", heading),
            "commits": [c for c in field(part, "Ledger-Commits") if c != "none"],
            "line": text[:offset].count("\n") + 1,
        })
        offset += len(part)
    return parts[0], entries


def trailer_commits(repo):
    out = git(repo, "log", "--no-merges", "--format=%x1e%H%x1f%cI%x1f%(trailers:key=Pi-Workflow,valueonly,separator=%x1f)")
    commits = []
    for rec in out.split("\x1e")[1:]:
        sha, date, slugs = rec.split("\x1f", 2)
        commits.append((sha, date, [s.strip() for s in slugs.split("\x1f") if s.strip()]))
    return commits


def resolve(repo, ref):
    r = subprocess.run(["git", "-C", str(repo), "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}"], capture_output=True, text=True)
    return r.stdout.strip() or None


def check_git(repo, header, entries):
    findings = []
    m = re.search(r"(?m)^Ledger-Cutoff:[ \t]*(\w+)", header)
    exempt = set()
    if m:
        cutoff = resolve(repo, m.group(1))
        if cutoff:
            exempt = set(git(repo, "rev-list", cutoff).split())
        else:
            findings.append(f"cutoff: Ledger-Cutoff {m.group(1)} is not in history (typo, or shallow clone (CI needs fetch-depth: 0))")
    by_slug = {}
    for e in entries:
        if not e["has_slugs"]:
            findings.append(f"entry-no-slugs: '{e['heading']}' (line {e['line']}) has no Ledger-Slugs line")
        for s in e["slugs"]:
            by_slug.setdefault(s, []).append(e)
    for sha, _, slugs in trailer_commits(repo):
        for s in slugs:
            if s not in by_slug:
                findings.append(f"trailer-no-entry: {sha[:7]} has Pi-Workflow: {s} but no ledger entry lists that slug")
        if slugs or sha in exempt:
            continue
        if git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "--no-renames", sha, "--", PI_SOURCE).strip():
            subject = git(repo, "log", "-1", "--format=%s", sha).strip()
            findings.append(f"commit-no-trailer: {sha[:7]} changes {PI_SOURCE} without Pi-Workflow trailer: {subject}")
    return findings


def target_path(source):
    """home/private_dot_pi/x -> ~/.pi/x, or None for scripts and symlinks."""
    out = []
    for p in source.removeprefix("home/").split("/"):
        if p.startswith(("run_", "symlink_")):
            return None
        while p.startswith(ATTR_PREFIXES):
            p = next(p[len(a):] for a in ATTR_PREFIXES if p.startswith(a))
        out.append("." + p[4:] if p.startswith("dot_") else p)
    return "~/" + "/".join(out).removesuffix(".tmpl")


def parse_ts(value):
    """Aware datetime from an ISO timestamp; a naive one is local time. Raises ValueError."""
    if not isinstance(value, str):
        raise ValueError("ts is not a string")
    ts = dt.datetime.fromisoformat(value)
    return ts if ts.tzinfo else ts.astimezone()


def read_apply_log(path):
    """Return (records with parsed `when`, findings for unreadable lines)."""
    records, bad = [], []
    if path.is_file():
        for n, line in enumerate(path.read_text().splitlines(), 1):
            try:
                rec = json.loads(line)
                rec["when"] = parse_ts(rec["ts"])
                records.append(rec)
            except (ValueError, KeyError, TypeError) as err:
                bad.append(f"apply-log-bad-record: {path} line {n} is unusable ({type(err).__name__}: {err})")
    return records, bad


def chezmoi_differing(repo, home, targets):
    """Targets chezmoi reports as differing from this source, or None when unavailable."""
    try:
        r = subprocess.run(
            ["chezmoi", "status", "--source", str(repo), "--destination", str(home), *map(str, targets)],
            capture_output=True, text=True, timeout=60,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    return None if r.returncode else {line[3:] for line in r.stdout.splitlines()}


def check_live(repo, entries, home, apply_log, use_chezmoi):
    notes = []
    records, findings = read_apply_log(apply_log)
    commits = trailer_commits(repo)
    for e in entries:
        if not e["pending"]:
            continue
        shas = [s for c in e["commits"] if (s := resolve(repo, c))]
        shas += [sha for sha, _, slugs in commits if set(slugs) & set(e["slugs"]) and sha not in shas]
        if not shas:
            notes.append(f"ok: PENDING '{e['heading']}' has no committed source; nothing to compare")
            continue
        since = min(dt.datetime.fromisoformat(git(repo, "log", "-1", "--format=%cI", s).strip()) for s in shas)
        targets = set()
        for sha in shas:
            for f in git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "--no-renames", "-z", sha, "--", PI_SOURCE).split("\0"):
                if f and (repo / f).is_file() and (t := target_path(f)):
                    targets.add(t)
        evidence = []  # (time, source, target)
        for t in sorted(targets):
            logged = [r["when"] for r in records
                      if any(c.get("path") == t for c in r.get("changed", [])) and r["when"] >= since]
            p = Path(str(home) + t[1:])
            if logged:
                evidence.append((min(logged), "apply log", t))
            elif p.is_file() and (mtime := dt.datetime.fromtimestamp(p.stat().st_mtime).astimezone()) >= since:
                evidence.append((mtime, "file modification time (write evidence, not an apply record)", t))
        if not evidence:
            notes.append(f"ok: PENDING '{e['heading']}' has no apply-log record or newer target write ({len(targets)} targets)")
            continue
        evidence.sort()
        when, src, _ = evidence[0]
        suffix = ""
        if use_chezmoi and src != "apply log":
            differing = chezmoi_differing(repo, home, [Path(str(home) + t[1:]) for _, _, t in evidence])
            suffix = "; chezmoi status unavailable" if differing is None else (
                "; written targets match source" if not differing else f"; {len(differing)} written targets differ from source")
        findings.append(
            f"pending-but-written: PENDING but written at {when.isoformat(timespec='seconds')} "
            f"(source: {src}; {len(evidence)}/{len(targets)} targets{suffix}): '{e['heading']}'"
        )
    return findings, notes


def main():
    ap = argparse.ArgumentParser(description="Check the Pi workflow ledger against git history and live targets")
    ap.add_argument("mode", choices=["git", "live"])
    ap.add_argument("--repo", type=Path, default=Path(__file__).resolve().parent.parent)
    ap.add_argument("--ledger", type=Path, help="default: <repo>/docs/pi-workflow-changes.md")
    ap.add_argument("--home", type=Path, default=Path.home())
    ap.add_argument("--apply-log", type=Path, help="default: <home>/.local/state/pi-workflow/applies.jsonl")
    ap.add_argument("--no-chezmoi", action="store_true")
    a = ap.parse_args()
    header, entries = parse_ledger((a.ledger or a.repo / "docs/pi-workflow-changes.md").read_text())
    if a.mode == "git":
        findings, notes = check_git(a.repo, header, entries), []
    else:
        log = a.apply_log or a.home / ".local/state/pi-workflow/applies.jsonl"
        findings, notes = check_live(a.repo, entries, a.home, log, not a.no_chezmoi)
    for line in notes:
        print(line)
    for line in findings:
        print("FINDING " + line)
    if findings:
        sys.exit(1)
    print(f"ledger {a.mode} check passed ({len(entries)} entries)")


if __name__ == "__main__":
    main()
