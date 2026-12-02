const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const helper = fs.realpathSync.native('home/private_dot_local/bin/executable_pi-task-cleanup');
const node = process.execPath;
const encode = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? JSON.rawJSON(v.toString()) : v);
const decode = text => JSON.parse(text, (_, v, context) => typeof v === 'number' ? BigInt(context.source) : v);

function exists(path) {
  return fs.lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}

async function test(root) {
  // Use no real HOME, user Git configuration, PR, network, or existing checkout.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  Object.assign(env, { HOME: root, XDG_CONFIG_HOME: join(root, 'config') });
  const repo = join(root, 'primary');
  const checkout = join(root, 'Projects/.pi-worktrees/fixture/task');
  const neighbor = join(root, 'Projects/.pi-worktrees/fixture/neighbor');
  const scratch = join(root, '.pi/agent/scratch/task');
  const record = join(root, 'release.json');
  fs.mkdirSync(scratch, { recursive: true });
  fs.writeFileSync(record, '', { flag: 'wx', mode: 0o600 });

  function run(expected, cmd, ...args) {
    const result = spawnSync(cmd, args, { env, encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL' });
    if (result.error) throw result.error;
    assert.equal(result.status, expected, `${cmd} ${args.join(' ')}\n${result.stdout}${result.stderr}`);
    return expected === 0 ? result.stdout : result.stderr;
  }
  const git = (...args) => run(0, 'git', '-C', repo, ...args).trim();
  const cleanup = (...args) => run(0, node, helper, ...args);
  const reject = (...args) => run(1, node, helper, ...args);
  const snapshot = (kind, path) => decode(cleanup('--snapshot', kind, path));
  const put = r => fs.writeFileSync(record, encode(r));
  function keep(r, reason, target) {
    put(r);
    assert.ok(reject('--apply', record).includes(reason), reason);
    assert.ok(exists(target), target);
  }

  // macOS script expects terminal or pipe input; Node's subprocess pipes are sockets there.
  function interactive(answer, expected, beforeAnswer = () => {}) {
    const [command, ...args] = process.platform === 'darwin' ? ['expect', '-c', `
      set timeout 25
      spawn -noecho $env(PI_TEST_NODE) $env(PI_TEST_HELPER) --apply $env(PI_TEST_RECORD)
      expect {
        -exact "type: remove " {}
        timeout {exit 124}
        eof {exit 125}
      }
      if {[gets stdin answer] < 0} {exit 125}
      send -- "$answer\\r"
      expect {
        eof {}
        timeout {exit 124}
      }
      exit [lindex [wait] 3]
    `] : ['script', '-q', '-e', '-c', 'exec "$PI_TEST_NODE" "$PI_TEST_HELPER" --apply "$PI_TEST_RECORD"', '/dev/null'];
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        env: { ...env, PI_TEST_NODE: node, PI_TEST_HELPER: helper, PI_TEST_RECORD: record },
      });
      let output = '';
      let sent = false;
      let failure;
      function stop(error) {
        failure ??= error;
        child.kill('SIGKILL');
      }
      const timer = setTimeout(() => stop(new Error(`PTY timed out\n${output}`)), 30000);
      child.on('error', stop);
      child.stdin.on('error', stop);
      child.stderr.on('data', chunk => { output += chunk; });
      child.stdout.on('data', chunk => {
        output += chunk;
        if (sent || failure || !output.includes('type: remove ')) return;
        try {
          beforeAnswer();
          sent = true;
          child.stdin.write(`${answer}\n`);
        } catch (error) {
          stop(error);
        }
      });
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        if (failure) reject(failure);
        else if (!sent || code !== expected) reject(new Error(`PTY exited ${code ?? signal}\n${output}`));
        else resolve(output);
      });
    });
  }

  run(0, 'git', 'init', '-q', '-b', 'main', repo);
  git('config', 'user.name', 'Disposable Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'remote.origin.url', 'https://github.com/pi-cleanup-test/fixture.git');
  fs.writeFileSync(join(repo, 'base'), 'base\n');
  fs.writeFileSync(join(repo, '.gitignore'), 'ignored\n');
  git('add', '.');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  git('worktree', 'add', '-qb', 'task', checkout);
  git('worktree', 'add', '-q', '--detach', neighbor, base);
  const creation = snapshot('worktree', checkout);
  fs.writeFileSync(join(checkout, 'delivery'), 'delivered\n');
  run(0, 'git', '-C', checkout, 'add', 'delivery');
  run(0, 'git', '-C', checkout, 'commit', '-qm', 'delivery');
  const accepted = git('rev-parse', 'task');
  git('merge', '-q', '--no-ff', '-m', 'disposable simulated PR merge', 'task');
  const merge = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', merge);
  const refs = git('show-ref');
  const primaryHead = git('rev-parse', 'HEAD');
  const neighborBefore = snapshot('worktree', neighbor);
  const delivered = snapshot('worktree', checkout);
  for (const key of ['path', 'identity', 'common', 'admin', 'admin_identity']) {
    assert.deepEqual(creation[key], delivered[key]);
  }
  assert.equal(delivered.head, accepted);
  const common = {
    task: 'task', creator: 'fixture', primary: repo, released_by_all_including_outside_terminals: true,
    pr: { repository: 'pi-cleanup-test/fixture', number: 1, state: 'MERGED', accepted_head: accepted,
      merge_oid: merge, destination_ref: 'refs/remotes/origin/main' },
  };
  const work = { ...common, target: delivered };

  for (const state of ['REVIEWED', 'OPEN', 'CLOSED']) {
    keep({ ...work, pr: { ...work.pr, state } }, 'no verified merge', checkout);
  }
  keep({ ...work, pr: { ...work.pr, accepted_head: base } }, 'HEAD differs', checkout);
  keep({ ...work, pr: { ...work.pr, merge_oid: accepted } }, 'does not prove the exact accepted head', checkout);
  keep({ ...work, released_by_all_including_outside_terminals: false }, 'have not released', checkout);
  keep({ ...work, target: { ...delivered, path: repo } }, 'overlaps primary', repo);
  keep({ ...work, target: { ...delivered, admin_identity: [1, 1] } }, 'registration', checkout);
  keep({ ...work, targets: [delivered, neighborBefore] }, 'ambiguous record fields', checkout);
  fs.writeFileSync(record, '{"task":"another",' + encode(work).slice(1));
  assert.match(reject('--apply', record), /duplicate record key/);
  assert.ok(fs.statSync(checkout).isDirectory());
  git('worktree', 'lock', checkout);
  keep(work, 'linked checkout is locked', checkout);
  git('worktree', 'unlock', checkout);
  for (const name of ['delivery', 'untracked', 'ignored']) {
    const dirty = join(checkout, name);
    const before = exists(dirty) ? fs.readFileSync(dirty) : null;
    fs.writeFileSync(dirty, 'precious dirty data\n');
    keep(work, 'checkout is not clean', checkout);
    assert.equal(fs.readFileSync(dirty, 'utf8'), 'precious dirty data\n');
    if (before === null) fs.unlinkSync(dirty);
    else fs.writeFileSync(dirty, before);
  }
  keep(work, 'final fingerprint differs', checkout);
  work.target = snapshot('worktree', checkout);

  const checkoutGit = (...args) => run(0, 'git', '--no-optional-locks', '-C', checkout, ...args).trim();
  const headLog = join(delivered.admin, 'logs/HEAD');
  function appendHeadLog() {
    const log = fs.readFileSync(headLog);
    fs.appendFileSync(headLog, log.subarray(log.lastIndexOf(10, log.length - 2) + 1));
  }
  put(work);
  appendHeadLog();
  assert.equal(checkoutGit('status', '--porcelain', '--untracked-files=all', '--ignored'), '');
  assert.match(reject(record), /final fingerprint differs/);
  const updated = snapshot('worktree', checkout);
  assert.equal(updated.fingerprint, work.target.fingerprint);
  assert.notEqual(updated.admin_fingerprint, work.target.admin_fingerprint);
  work.target = updated;

  checkoutGit('bisect', 'start');
  assert.equal(checkoutGit('status', '--porcelain', '--untracked-files=all', '--ignored'), '');
  assert.match(reject('--snapshot', 'worktree', checkout), /in-progress Git operation/);
  keep(work, 'in-progress Git operation', checkout);
  checkoutGit('bisect', 'reset');
  work.target = snapshot('worktree', checkout);

  const f = join(scratch, 'owned.txt');
  fs.writeFileSync(f, 'unchanged task scratch\n');
  const sibling = join(scratch, 'neighbor.txt');
  fs.writeFileSync(sibling, 'preserve\n');
  const sf = { ...common, target: snapshot('scratch', f) };
  const outside = join(root, 'outside.txt');
  fs.writeFileSync(outside, 'not a task asset\n');
  keep({ ...sf, target: snapshot('scratch', outside) }, 'outside its canonical task root', outside);
  keep({ ...sf, pr: { ...sf.pr, accepted_head: base } }, 'does not prove the exact accepted head', f);
  const replaced = join(scratch, 'original.txt');
  fs.renameSync(f, replaced);
  fs.copyFileSync(replaced, f);
  keep(sf, 'physical identity', f);
  fs.unlinkSync(f);
  fs.symlinkSync(sibling, f);
  keep(sf, 'path is not canonical', f);
  fs.unlinkSync(f);
  fs.renameSync(replaced, f);
  sf.target = snapshot('scratch', f);
  fs.writeFileSync(f, 'changed task scratch\n');
  keep(sf, 'final fingerprint differs', f);
  sf.target = snapshot('scratch', f);

  put(work);
  assert.match(cleanup(record), /eligible:/);
  assert.ok(fs.statSync(checkout).isDirectory() && git('worktree', 'list', '--porcelain').includes(checkout));
  assert.match(reject('--apply', record), /requires a visible operator terminal/);
  assert.match(await interactive(`remove ${neighbor}`, 1), /operator did not confirm the exact target/);
  assert.ok(fs.statSync(checkout).isDirectory());
  assert.match(await interactive(`remove ${checkout}`, 1, appendHeadLog), /final fingerprint differs/);
  assert.ok(fs.statSync(checkout).isDirectory());
  work.target = snapshot('worktree', checkout);
  put(work);
  assert.match(await interactive(`remove ${checkout}`, 0), /removed:/);
  assert.ok(!exists(checkout) && !git('worktree', 'list', '--porcelain').includes(checkout));

  put(sf);
  assert.match(cleanup(record), /eligible:/);
  assert.ok(fs.statSync(f).isFile());
  assert.match(await interactive(`remove ${f}`, 1, () => fs.writeFileSync(f, 'late edit\n')), /final fingerprint differs/);
  assert.equal(fs.readFileSync(f, 'utf8'), 'late edit\n');
  sf.target = snapshot('scratch', f);
  put(sf);
  assert.match(await interactive(`remove ${f}`, 0), /removed:/);
  assert.ok(!exists(f) && fs.statSync(record).isFile());
  assert.equal(fs.readFileSync(sibling, 'utf8'), 'preserve\n');
  assert.equal(git('show-ref'), refs);
  assert.equal(git('rev-parse', 'HEAD'), primaryHead);
  assert.equal(git('status', '--porcelain', '--untracked-files=all', '--ignored'), '');
  assert.deepEqual(snapshot('worktree', neighbor), neighborBefore);
  assert.equal(fs.readFileSync(outside, 'utf8'), 'not a task asset\n');
  git('worktree', 'remove', neighbor);
}

async function main() {
  assert.ok(process.argv.length <= 3, 'expected at most one fixture parent directory');
  const parent = fs.realpathSync.native(process.argv[2] ?? tmpdir());
  const root = fs.mkdtempSync(join(parent, 'pi-task-cleanup-fixture-'));
  try {
    fs.writeSync(1, `fixture owner: test-pi-task-cleanup.sh (pid ${process.pid}); path: ${root}\n`);
    await test(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    assert.ok(!exists(root), root);
  }
  console.log('Pi task cleanup checks passed; disposable fixture removed');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
