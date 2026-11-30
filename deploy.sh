#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

fail() { echo "$*" >&2; exit 1; }
deploy_bump=${1-patch}
[[ $# -le 1 && $deploy_bump =~ ^(patch|minor|major)$ ]] || fail "Usage: ./deploy.sh [patch|minor|major]"
[[ $(git branch --show-current) == main ]] || fail "Switch to main first."
[[ -z $(git status --porcelain) ]] || fail "Commit or stash local changes first."
git fetch origin main
git merge-base --is-ancestor FETCH_HEAD HEAD || fail "Pull origin/main before deploying."
command -v gh >/dev/null 2>&1 || fail "GitHub CLI is required: install gh and run 'gh auth login'."
gh auth status >/dev/null 2>&1 || fail "Sign in to GitHub CLI with 'gh auth login' before deploying."
[[ $(gh repo view --json visibility --jq .visibility) == PUBLIC ]] || fail "The HA release workflow requires a public repository."

deploy_file=VERSION
deploy_head=$(git rev-parse HEAD)
deploy_backup=$(mktemp)
deploy_expected=$(mktemp)
deploy_committing=false
deploy_pushed=false
cp "$deploy_file" "$deploy_backup"
cleanup() {
  deploy_status=$?
  trap - EXIT
  if [[ $deploy_status -ne 0 ]]; then
    if [[ $deploy_pushed == true ]]; then
      echo "Release already pushed. Check its workflow, then run 'git pull --ff-only origin main' after it succeeds; do not bump again." >&2
    elif [[ $deploy_committing == false ]]; then
      # Restore our bump without overwriting a concurrent edit or commit.
      if [[ $(git rev-parse HEAD) == "$deploy_head" ]] && cmp -s "$deploy_file" "$deploy_expected"; then
        cp "$deploy_backup" "$deploy_file"
        echo "Version restored; nothing committed or pushed." >&2
      else
        echo "Nothing committed or pushed; concurrent changes were left untouched." >&2
      fi
    else
      echo "Inspect the local release commit and finish the push manually; do not bump again." >&2
    fi
  fi
  rm -f "$deploy_backup" "$deploy_expected"
  exit "$deploy_status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

deploy_version=$(node --input-type=module - "$deploy_backup" "$deploy_expected" "$deploy_bump" <<'NODE'
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
const previous = readFileSync(process.argv[2], 'utf8').trim();
assert.match(previous, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, 'Automatic bumps require a stable version');
const [major, minor, patch] = previous.split('.').map(BigInt);
const next = {
  patch: `${major}.${minor}.${patch + 1n}`,
  minor: `${major}.${minor + 1n}.0`,
  major: `${major + 1n}.0.0`,
}[process.argv[4]];
writeFileSync(process.argv[3], `${next}\n`);
console.log(next);
NODE
)
cp "$deploy_expected" "$deploy_file"
echo "Testing release $deploy_version"

npm test
python3 tests/check-archive.py
npm run --silent test:release
npm run --silent test:deploy
npm run --silent build
npm run --silent test:ha-app

[[ $(git branch --show-current) == main && $(git rev-parse HEAD) == "$deploy_head" ]] || fail "Branch or HEAD changed during tests."
cmp -s "$deploy_file" "$deploy_expected" || fail "Version changed during tests."
[[ $(git status --porcelain) == " M $deploy_file" ]] || fail "Only the version file may change during tests."
deploy_committing=true
git commit --only -m "chore: release $deploy_version" -- "$deploy_file"
deploy_commit=$(git rev-parse HEAD)
[[ $(git rev-parse HEAD^) == "$deploy_head" && -z $(git status --porcelain) ]] || fail "Checkout changed during commit; inspect before pushing."
[[ $(git diff --name-only HEAD^ HEAD) == "$deploy_file" ]] || fail "Commit must change only the version file."
cmp -s "$deploy_file" "$deploy_expected" || fail "Version changed during commit."
git -c push.followTags=false push origin "$deploy_commit:refs/heads/main"
deploy_pushed=true
echo "Release $deploy_version pushed. Waiting for its GitHub Actions workflow."
deploy_run=
for ((attempt = 0; attempt < 30; attempt++)); do
  deploy_run=$(gh run list --workflow publish-image.yml --branch main --event push --commit "$deploy_commit" --json databaseId --jq '.[0].databaseId // empty')
  [[ -z $deploy_run ]] || break
  sleep 2
done
[[ -n $deploy_run ]] || fail "Release workflow did not appear within 60 seconds."
gh run watch "$deploy_run" --exit-status --interval 10

[[ $(git branch --show-current) == main && $(git rev-parse HEAD) == "$deploy_commit" && -z $(git status --porcelain) ]] || fail "Checkout changed while waiting; pull origin/main manually when ready."
git pull --ff-only --no-rebase --no-autostash origin main
echo "Release workflow completed; main is synced with origin/main."
