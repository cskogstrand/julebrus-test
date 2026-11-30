import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const directory = mkdtempSync(join(tmpdir(), "brusklubben-deploy-"));
const visibility = "gh repo view --json visibility --jq .visibility";
const prerequisites = ["gh auth status", visibility];
const checks = ["npm test", "python3 tests/check-archive.py", "npm run --silent test:release", "npm run --silent test:deploy", "npm run --silent build", "npm run --silent test:ha-app"];
const watch = "gh run watch 42 --exit-status --interval 10";
const write = (file, content, executable = false) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content, { mode: executable ? 0o755 : 0o644 });
};

function fixture(name) {
  const root = join(directory, name);
  const cwd = join(root, "app");
  const remote = join(root, "origin.git");
  const log = join(root, "calls.log");
  const env = {
    ...process.env,
    PATH: `${join(root, "bin")}:${process.env.PATH}`,
    DEPLOY_TEST_LOG: log,
    GIT_AUTHOR_NAME: "Release Test", GIT_COMMITTER_NAME: "Release Test",
    GIT_AUTHOR_EMAIL: "release@example.invalid", GIT_COMMITTER_EMAIL: "release@example.invalid",
    GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "commit.gpgsign", GIT_CONFIG_VALUE_0: "false",
  };
  const git = (location, ...args) => execFileSync("git", args, { cwd: location, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const check = label => `#!/usr/bin/env node
const fs = require('node:fs');
const call = ${JSON.stringify(label)} + (process.argv.length > 2 ? ' ' + process.argv.slice(2).join(' ') : '');
fs.appendFileSync(process.env.DEPLOY_TEST_LOG, call + '\\n');
if (process.env.DEPLOY_TEST_DIRTY === call) fs.writeFileSync('unrelated.txt', 'concurrent work\\n');
if (process.env.DEPLOY_TEST_FAIL === call) process.exit(1);
`;
  write(join(root, "bin/npm"), check("npm"), true);
  write(join(root, "bin/sleep"), check("sleep"), true);
  write(join(root, "bin/gh"), check("gh") + `
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
if (process.argv[2] === 'auth') process.exit(0);
if (process.argv[2] === 'repo') { console.log(process.env.DEPLOY_TEST_VISIBILITY || 'PUBLIC'); process.exit(0); }
if (process.argv[3] === 'list') {
  assert.deepEqual(process.argv.slice(2), ['run', 'list', '--workflow', 'publish-image.yml', '--branch', 'main', '--event', 'push', '--commit', git(process.cwd(), 'rev-parse', 'HEAD'), '--json', 'databaseId', '--jq', '.[0].databaseId // empty']);
  if (process.env.DEPLOY_TEST_LIST_FAIL) process.exit(1);
  if (process.env.DEPLOY_TEST_NO_RUN) process.exit(0);
  if (process.env.DEPLOY_TEST_DELAY_RUN && fs.readFileSync(process.env.DEPLOY_TEST_LOG, 'utf8').split('gh run list').length === 2) process.exit(0);
  console.log('42');
} else {
  assert.deepEqual(process.argv.slice(2), ['run', 'watch', '42', '--exit-status', '--interval', '10']);
  const remote = git(process.cwd(), 'remote', 'get-url', 'origin');
  const promotion = remote + '-promotion';
  git(process.cwd(), 'clone', '--quiet', remote, promotion);
  const version = fs.readFileSync(promotion + '/VERSION', 'utf8').trim();
  fs.writeFileSync(promotion + '/config.yaml', 'version: "' + version + '"\\n');
  fs.writeFileSync(promotion + '/CHANGELOG.md', '# Changelog\\n\\n## ' + version + '\\n');
  git(promotion, 'add', 'config.yaml', 'CHANGELOG.md');
  git(promotion, 'commit', '-m', 'chore: release Home Assistant ' + version);
  git(promotion, 'push', 'origin', 'main');
  if (process.env.DEPLOY_TEST_LOCAL_COMMIT) {
    fs.writeFileSync('unrelated.txt', 'concurrent work\\n');
    git(process.cwd(), 'add', 'unrelated.txt');
    git(process.cwd(), 'commit', '-m', 'test: concurrent work');
  }
  if (process.env.DEPLOY_TEST_SWITCH_BRANCH) git(process.cwd(), 'checkout', '-b', 'other');
  if (process.env.DEPLOY_TEST_PULL_FAIL) fs.renameSync(remote, remote + '-offline');
}
`, true);
  write(join(root, "bin/python3"), check("python3"), true);
  write(log, "");
  write(join(cwd, "VERSION"), "0.9.9\n");
  write(join(cwd, "config.yaml"), 'version: "0.9.8"\n');
  copyFileSync(new URL("../deploy.sh", import.meta.url), join(cwd, "deploy.sh"));
  chmodSync(join(cwd, "deploy.sh"), 0o755);
  git(root, "init", "--bare", "--initial-branch=main", remote);
  git(cwd, "init", "--initial-branch=main");
  git(cwd, "add", ".");
  git(cwd, "commit", "-m", "test: initial files");
  git(cwd, "remote", "add", "origin", remote);
  git(cwd, "push", "-u", "origin", "main");
  write(join(remote, "hooks/pre-receive"), `#!/usr/bin/env node
const fs = require('node:fs');
fs.appendFileSync(process.env.DEPLOY_TEST_LOG, 'push\\n');
if (process.env.DEPLOY_TEST_REJECT) process.exit(1);
`, true);
  return {
    cwd, remote, git, env, head: git(cwd, "rev-parse", "HEAD"),
    run: (...args) => spawnSync(join(cwd, "deploy.sh"), args, { cwd: root, env, encoding: "utf8" }),
    calls: () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean),
  };
}

function unchanged(f) {
  assert.equal(readFileSync(join(f.cwd, "VERSION"), "utf8"), "0.9.9\n");
  assert.equal(f.git(f.cwd, "rev-parse", "HEAD"), f.head);
  assert.equal(f.git(f.remote, "rev-parse", "main"), f.head);
  assert.ok(!f.calls().includes("push"), "A failed check must prevent every push");
}

try {
  for (const [args, expected] of [[[], "0.9.10"], [["patch"], "0.9.10"], [["minor"], "0.10.0"], [["major"], "1.0.0"]]) {
    const success = fixture(args[0] ?? "default");
    const result = success.run(...args);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(readFileSync(join(success.cwd, "VERSION"), "utf8"), expected + "\n");
    assert.equal(success.git(success.cwd, "diff", "--name-only", "HEAD^^", "HEAD^"), "VERSION");
    assert.equal(success.git(success.cwd, "diff", "--name-only", "HEAD^", "HEAD"), "CHANGELOG.md\nconfig.yaml");
    assert.equal(success.git(success.cwd, "status", "--porcelain"), "");
    assert.equal(success.git(success.cwd, "rev-parse", "HEAD"), success.git(success.remote, "rev-parse", "main"));
    assert.equal(readFileSync(join(success.cwd, "config.yaml"), "utf8"), `version: "${expected}"\n`);
    const releaseCommit = success.git(success.cwd, "rev-parse", "HEAD^");
    const list = `gh run list --workflow publish-image.yml --branch main --event push --commit ${releaseCommit} --json databaseId --jq .[0].databaseId // empty`;
    assert.deepEqual(success.calls(), [...prerequisites, ...checks, "push", list, watch, "push"], "Checks precede the push; sync includes the later workflow commit");
  }

  const invalid = fixture("invalid-arguments");
  for (const args of [[""], ["minorish"], ["major", "minor"]]) {
    const result = invalid.run(...args);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Usage: \.\/deploy\.sh \[patch\|minor\|major\]/);
    assert.deepEqual(invalid.calls(), []);
    unchanged(invalid);
  }

  const auth = fixture("missing-auth");
  auth.env.DEPLOY_TEST_FAIL = "gh auth status";
  const authFailure = auth.run();
  assert.notEqual(authFailure.status, 0);
  assert.match(authFailure.stderr, /gh auth login/);
  unchanged(auth);

  const delayed = fixture("delayed-workflow");
  delayed.env.DEPLOY_TEST_DELAY_RUN = "true";
  const delayedResult = delayed.run();
  assert.equal(delayedResult.status, 0, delayedResult.stdout + delayedResult.stderr);
  assert.equal(delayed.calls().filter(call => call.startsWith("gh run list")).length, 2);
  assert.equal(delayed.git(delayed.cwd, "rev-parse", "HEAD"), delayed.git(delayed.remote, "rev-parse", "main"));

  for (const mode of ["workflow-failed", "workflow-missing", "workflow-api-failed", "pull-failed", "dirty-while-waiting", "commit-while-waiting", "branch-while-waiting"]) {
    const stopped = fixture(mode);
    if (mode === "workflow-failed") stopped.env.DEPLOY_TEST_FAIL = watch;
    if (mode === "workflow-missing") stopped.env.DEPLOY_TEST_NO_RUN = "true";
    if (mode === "workflow-api-failed") stopped.env.DEPLOY_TEST_LIST_FAIL = "true";
    if (mode === "pull-failed") stopped.env.DEPLOY_TEST_PULL_FAIL = "true";
    if (mode === "dirty-while-waiting") stopped.env.DEPLOY_TEST_DIRTY = watch;
    if (mode === "commit-while-waiting") stopped.env.DEPLOY_TEST_LOCAL_COMMIT = "true";
    if (mode === "branch-while-waiting") stopped.env.DEPLOY_TEST_SWITCH_BRANCH = "true";
    const stoppedResult = stopped.run();
    assert.notEqual(stoppedResult.status, 0, mode);
    assert.match(stoppedResult.stderr, /Release already pushed/);
    assert.doesNotMatch(stoppedResult.stderr, /finish the push manually/);
    assert.equal(readFileSync(join(stopped.cwd, "VERSION"), "utf8"), "0.9.10\n");
    assert.equal(readFileSync(join(stopped.cwd, "config.yaml"), "utf8"), 'version: "0.9.8"\n');
    assert.notEqual(stopped.git(stopped.cwd, "rev-parse", "HEAD"), stopped.head);
    if (mode === "workflow-missing") {
      assert.match(stoppedResult.stderr, /did not appear within 60 seconds/);
      assert.equal(stopped.calls().filter(call => call === "sleep 2").length, 30);
      assert.ok(!stopped.calls().includes(watch));
    }
    if (mode.endsWith("while-waiting")) assert.match(stoppedResult.stderr, /Checkout changed while waiting/);
    if (["dirty-while-waiting", "commit-while-waiting"].includes(mode)) assert.equal(readFileSync(join(stopped.cwd, "unrelated.txt"), "utf8"), "concurrent work\n");
    if (mode === "branch-while-waiting") assert.equal(stopped.git(stopped.cwd, "branch", "--show-current"), "other");
  }

  for (const check of ["npm test", "npm run --silent test:ha-app"]) {
    const failed = fixture(check.replace(/[^a-z0-9-]/gi, "-"));
    failed.env.DEPLOY_TEST_FAIL = check;
    const failure = failed.run();
    assert.notEqual(failure.status, 0);
    assert.match(failure.stderr, /Version restored/);
    unchanged(failed);
  }

  const privateRepo = fixture("private");
  privateRepo.env.DEPLOY_TEST_VISIBILITY = "PRIVATE";
  assert.match(privateRepo.run().stderr, /requires a public repository/);
  unchanged(privateRepo);

  const dirty = fixture("dirty");
  write(join(dirty.cwd, "unrelated.txt"), "local work\n");
  assert.notEqual(dirty.run().status, 0);
  unchanged(dirty);

  const branch = fixture("wrong-branch");
  branch.git(branch.cwd, "checkout", "-b", "develop");
  assert.notEqual(branch.run().status, 0);
  unchanged(branch);

  const behind = fixture("behind");
  write(join(behind.cwd, "remote.txt"), "remote work\n");
  behind.git(behind.cwd, "add", "remote.txt");
  behind.git(behind.cwd, "commit", "-m", "test: remote change");
  behind.git(behind.cwd, "push", "origin", "main");
  behind.git(behind.cwd, "reset", "--hard", behind.head);
  write(behind.env.DEPLOY_TEST_LOG, "");
  assert.notEqual(behind.run().status, 0);
  assert.deepEqual(behind.calls(), []);
  assert.equal(readFileSync(join(behind.cwd, "VERSION"), "utf8"), "0.9.9\n");

  const edited = fixture("edited-during-tests");
  edited.env.DEPLOY_TEST_DIRTY = "npm run --silent test:ha-app";
  assert.notEqual(edited.run().status, 0);
  unchanged(edited);
  assert.equal(readFileSync(join(edited.cwd, "unrelated.txt"), "utf8"), "concurrent work\n");

  const rejected = fixture("rejected-push");
  rejected.env.DEPLOY_TEST_REJECT = "true";
  const failure = rejected.run();
  assert.notEqual(failure.status, 0);
  assert.match(failure.stderr, /finish the push manually; do not bump again/);
  assert.equal(rejected.git(rejected.remote, "rev-parse", "main"), rejected.head);
  assert.notEqual(rejected.git(rejected.cwd, "rev-parse", "HEAD"), rejected.head, "Keep the local version commit after a failed push");
  console.log("Deploy checks passed: patch, minor and major bumps, argument validation, checks before push, rollback, workflow waiting, post-release sync and concurrent-work safeguards.");
} finally {
  rmSync(directory, { recursive: true, force: true });
}
