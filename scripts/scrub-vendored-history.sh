#!/usr/bin/env bash
#
# Removes the vendored `package/i18n` from an app repository's history, then
# re-adds the current copy as one fresh commit.
#
#   ./scripts/scrub-vendored-history.sh ../bun-nextjs
#
# Why: early commits of the app repos contained the library's TypeScript source
# under `package/i18n/src`, and every later commit carried its compiled output.
# Both are readable and both are in the public history.
#
# This rewrites every commit on the current branch. Read the output before you
# push: the push is the irreversible half.
set -euo pipefail

repo="${1:?usage: scrub-vendored-history.sh <path-to-app-repo>}"
cd "$repo"

if [ -n "$(git status --porcelain)" ]; then
  echo "error: working tree is dirty — commit or stash first" >&2
  exit 1
fi

branch="$(git branch --show-current)"
stamp="$(date +%Y%m%d-%H%M%S)"
vendor="$(mktemp -d)/i18n"

# 1. Backups first: a tag that survives the rewrite, plus a full bundle.
git tag "backup/pre-scrub-$stamp" "$branch"
git bundle create "$(dirname "$repo")/$(basename "$repo")-pre-scrub-$stamp.bundle" --all
echo "backup tag: backup/pre-scrub-$stamp"

# 2. Keep today's copy; step 3 deletes it from every commit.
cp -r package/i18n "$vendor"

# 3. Rewrite the branch without the vendored package.
FILTER_BRANCH_SQUELCH_WARNING=1 git filter-branch --force \
  --index-filter 'git rm -r --cached --ignore-unmatch package/i18n' \
  --prune-empty -- "$branch"

# 4. Put the current (minified) copy back as a single new commit.
cp -r "$vendor" package/i18n
git add package/i18n
git commit -m "chore(i18n): vendor the minified @yuzhuc/i18n build"

cat <<EOF

rewritten: $(git rev-list --count "$branch") commits on $branch
check it:   git log --oneline && npm run build

publish (irreversible):
  git push --force-with-lease origin $branch

then drop the local copies of the old objects:
  git for-each-ref --format='%(refname)' refs/original/ | xargs -n1 git update-ref -d
  git tag -d backup/pre-scrub-$stamp
  git reflog expire --expire=now --all && git gc --prune=now

note: the 'build' branch carries .next/node_modules from old deployments, which
include the bundled library too. Reset it (the deploy workflow recreates it):
  git push origin --delete build
EOF
