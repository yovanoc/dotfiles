#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - "$@" <<'PY'
import json
import os
from pathlib import Path
import pty
import select
import signal
import subprocess
import sys
import tempfile
import time

helper = Path("home/private_dot_local/bin/executable_pi-task-cleanup").resolve(strict=True)


def run(*args, expected=0):
    p = subprocess.run(args, text=True, capture_output=True, timeout=30)
    assert p.returncode == expected, (args, p.returncode, p.stdout, p.stderr)
    return p.stdout if expected == 0 else p.stderr


def interactive(record, answer, expected, before_answer=lambda: None):
    # Synthetic operator input is confined to this test's new disposable root.
    pid, fd = pty.fork()
    if pid == 0:
        os.execv(sys.executable, (sys.executable, str(helper), "--apply", str(record)))
    output = b""
    sent = False
    try:
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if not select.select([fd], [], [], max(0, deadline - time.monotonic()))[0]:
                break
            try:
                chunk = os.read(fd, 8192)
            except OSError:
                break  # Linux returns EIO at pty EOF.
            if not chunk:
                break
            output += chunk
            if not sent and b"type: remove " in output:
                before_answer()
                os.write(fd, (answer + "\n").encode())
                sent = True
        else:
            raise AssertionError(output)
        assert sent and time.monotonic() < deadline, output
    except BaseException:
        os.kill(pid, signal.SIGKILL)
        raise
    finally:
        os.close(fd)
        _, status = os.waitpid(pid, 0)
    assert os.waitstatus_to_exitcode(status) == expected, output
    return output.decode()


def test(root):
    # Use no real HOME, Git configuration, PR, network, or existing checkout.
    for key in tuple(os.environ):
        if key.startswith("GIT_") or key == "XDG_CONFIG_HOME":
            del os.environ[key]
    os.environ.update(HOME=str(root), XDG_CONFIG_HOME=str(root / "config"))
    repo = root / "primary"
    checkout = root / "Projects/.pi-worktrees/fixture/task"
    neighbor = checkout.with_name("neighbor")
    scratch = root / ".pi/agent/scratch/task"
    scratch.mkdir(parents=True)
    record = root / "release.json"
    record.touch(mode=0o600)

    def git(*args):
        return run("git", "-C", str(repo), *args).strip()

    def snapshot(kind, target):
        return json.loads(run(sys.executable, str(helper), "--snapshot", kind, str(target)))

    def put(r):
        record.write_text(json.dumps(r))

    def keep(r, reason, target):
        put(r)
        assert reason in run(sys.executable, str(helper), "--apply", str(record), expected=1)
        assert os.path.lexists(target)

    run("git", "init", "-q", "-b", "main", str(repo))
    git("config", "user.name", "Disposable Fixture")
    git("config", "user.email", "fixture@example.invalid")
    git("config", "remote.origin.url", "https://github.com/pi-cleanup-test/fixture.git")
    (repo / "base").write_text("base\n")
    (repo / ".gitignore").write_text("ignored\n")
    git("add", ".")
    git("commit", "-qm", "base")
    base = git("rev-parse", "HEAD")
    git("worktree", "add", "-qb", "task", str(checkout))
    git("worktree", "add", "-q", "--detach", str(neighbor), base)
    creation = snapshot("worktree", checkout)
    (checkout / "delivery").write_text("delivered\n")
    run("git", "-C", str(checkout), "add", "delivery")
    run("git", "-C", str(checkout), "commit", "-qm", "delivery")
    accepted = git("rev-parse", "task")
    git("merge", "-q", "--no-ff", "-m", "disposable simulated PR merge", "task")
    merge = git("rev-parse", "HEAD")
    git("update-ref", "refs/remotes/origin/main", merge)
    refs = git("show-ref")
    primary_head = git("rev-parse", "HEAD")
    neighbor_before = snapshot("worktree", neighbor)
    delivered = snapshot("worktree", checkout)
    for key in ("path", "identity", "common", "admin", "admin_identity"):
        assert creation[key] == delivered[key]
    assert delivered["head"] == accepted
    common = {"task": "task", "creator": "fixture", "primary": str(repo),
              "released_by_all_including_outside_terminals": True,
              "pr": {"repository": "pi-cleanup-test/fixture", "number": 1, "state": "MERGED",
                     "accepted_head": accepted, "merge_oid": merge, "destination_ref": "refs/remotes/origin/main"}}
    work = dict(common, target=delivered)

    for state in ("REVIEWED", "OPEN", "CLOSED"):
        keep(dict(work, pr=dict(work["pr"], state=state)), "no verified merge", checkout)
    keep(dict(work, pr=dict(work["pr"], accepted_head=base)), "HEAD differs", checkout)
    keep(dict(work, pr=dict(work["pr"], merge_oid=accepted)), "does not prove the exact accepted head", checkout)
    keep(dict(work, released_by_all_including_outside_terminals=False), "have not released", checkout)
    keep(dict(work, target=dict(delivered, path=str(repo))), "overlaps primary", repo)
    keep(dict(work, target=dict(delivered, admin_identity=[1, 1])), "registration", checkout)
    keep(dict(work, targets=[delivered, neighbor_before]), "ambiguous record fields", checkout)
    record.write_text('{"task":"another",' + json.dumps(work)[1:])
    assert "duplicate record key" in run(sys.executable, str(helper), "--apply", str(record), expected=1)
    assert checkout.is_dir()
    git("worktree", "lock", str(checkout))
    keep(work, "linked checkout is locked", checkout)
    git("worktree", "unlock", str(checkout))
    for name in ("delivery", "untracked", "ignored"):
        dirty = checkout / name
        before = dirty.read_bytes() if dirty.exists() else None
        dirty.write_text("precious dirty data\n")
        keep(work, "checkout is not clean", checkout)
        assert dirty.read_text() == "precious dirty data\n"
        if before is None:
            dirty.unlink()
        else:
            dirty.write_bytes(before)
    keep(work, "final fingerprint differs", checkout)
    work["target"] = snapshot("worktree", checkout)

    def checkout_git(*args):
        return run("git", "--no-optional-locks", "-C", str(checkout), *args).strip()

    head_log = Path(delivered["admin"]) / "logs/HEAD"

    def append_head_log():
        with head_log.open("ab") as log:
            log.write(head_log.read_bytes().splitlines(keepends=True)[-1])

    put(work)
    append_head_log()
    assert not checkout_git("status", "--porcelain", "--untracked-files=all", "--ignored")
    assert "final fingerprint differs" in run(sys.executable, str(helper), str(record), expected=1)
    updated = snapshot("worktree", checkout)
    assert updated["fingerprint"] == work["target"]["fingerprint"]
    assert updated["admin_fingerprint"] != work["target"]["admin_fingerprint"]
    work["target"] = updated

    checkout_git("bisect", "start")
    assert not checkout_git("status", "--porcelain", "--untracked-files=all", "--ignored")
    assert "in-progress Git operation" in run(sys.executable, str(helper), "--snapshot", "worktree",
                                             str(checkout), expected=1)
    keep(work, "in-progress Git operation", checkout)
    checkout_git("bisect", "reset")
    work["target"] = snapshot("worktree", checkout)

    f = scratch / "owned.txt"
    f.write_text("unchanged task scratch\n")
    sibling = scratch / "neighbor.txt"
    sibling.write_text("preserve\n")
    sf = dict(common, target=snapshot("scratch", f))
    outside = root / "outside.txt"
    outside.write_text("not a task asset\n")
    keep(dict(sf, target=snapshot("scratch", outside)), "outside its canonical task root", outside)
    keep(dict(sf, pr=dict(sf["pr"], accepted_head=base)), "does not prove the exact accepted head", f)
    replaced = scratch / "original.txt"
    f.rename(replaced)
    f.write_bytes(replaced.read_bytes())
    keep(sf, "physical identity", f)
    f.unlink()
    f.symlink_to(sibling)
    keep(sf, "path is not canonical", f)
    f.unlink()
    replaced.rename(f)
    sf["target"] = snapshot("scratch", f)
    f.write_text("changed task scratch\n")
    keep(sf, "final fingerprint differs", f)
    sf["target"] = snapshot("scratch", f)

    put(work)
    assert "eligible:" in run(sys.executable, str(helper), str(record))
    assert checkout.is_dir() and str(checkout) in git("worktree", "list", "--porcelain")
    assert "requires a visible operator terminal" in run(sys.executable, str(helper), "--apply", str(record), expected=1)
    assert "operator did not confirm the exact target" in interactive(record, f"remove {neighbor}", 1)
    assert checkout.is_dir()
    assert "final fingerprint differs" in interactive(record, f"remove {checkout}", 1, append_head_log)
    assert checkout.is_dir()
    work["target"] = snapshot("worktree", checkout)
    put(work)
    assert "removed:" in interactive(record, f"remove {checkout}", 0)
    assert not checkout.exists() and str(checkout) not in git("worktree", "list", "--porcelain")

    put(sf)
    assert "eligible:" in run(sys.executable, str(helper), str(record)) and f.is_file()
    assert "final fingerprint differs" in interactive(record, f"remove {f}", 1, lambda: f.write_text("late edit\n"))
    assert f.read_text() == "late edit\n"
    sf["target"] = snapshot("scratch", f)
    put(sf)
    assert "removed:" in interactive(record, f"remove {f}", 0)
    assert not f.exists() and sibling.read_text() == "preserve\n" and record.is_file()
    assert git("show-ref") == refs and git("rev-parse", "HEAD") == primary_head
    assert not git("status", "--porcelain", "--untracked-files=all", "--ignored")
    assert snapshot("worktree", neighbor) == neighbor_before
    assert outside.read_text() == "not a task asset\n"
    git("worktree", "remove", str(neighbor))


parent = Path(sys.argv[1]).resolve(strict=True) if len(sys.argv) == 2 else Path(tempfile.gettempdir()).resolve(strict=True)
assert len(sys.argv) <= 2
with tempfile.TemporaryDirectory(prefix="pi-task-cleanup-fixture-", dir=parent) as directory:
    print(f"fixture owner: test-pi-task-cleanup.sh (pid {os.getpid()}); path: {directory}", flush=True)
    test(Path(directory))
assert not os.path.lexists(directory), directory
print("Pi task cleanup checks passed; disposable fixture removed")
PY
