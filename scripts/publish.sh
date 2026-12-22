#!/usr/bin/env bash
# Runs in GitHub Actions after update-data.js: opens a pull request for data changes and an issue for each notice.
# A change or notice that was already raised (even if it was closed) is not raised again.
set -euo pipefail
out=${1:-.auto}

if [ -n "$(git status --porcelain -- live-data.json)" ]; then
  # `updated` changes daily while a request waits, so it is left out of the fingerprint.
  hash=$(node -e 'const d=JSON.parse(require("fs").readFileSync("live-data.json"));delete d.updated;console.log(require("crypto").createHash("sha256").update(JSON.stringify(d)).digest("hex").slice(0,10))')
  branch="auto/data-$hash"
  if [ "$(gh pr list --head "$branch" --state all --json number --jq length)" = 0 ] && ! git ls-remote --exit-code --heads origin "$branch" >/dev/null; then
    git config user.name 'github-actions[bot]'
    git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
    git switch -c "$branch"
    git add live-data.json
    git commit -m 'Update calendar data from the official sources'
    git push origin "$branch"
    title='تحديث تواريخ التقويم من المصادر'
    if ! gh pr create --base main --head "$branch" --title "$title" --body-file "$out/report.md"; then
      # Repository setting "Allow GitHub Actions to create and approve pull requests" is off.
      { cat "$out/report.md"; echo; echo "افتح طلب الدمج من هنا: $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/compare/main...$branch?expand=1"; } > "$out/issue.md"
      gh issue create --title "$title ($hash)" --body-file "$out/issue.md"
    fi
  else
    echo "Already raised: $branch"
  fi
fi

gh issue list --state all --limit 500 --json title --jq '.[].title' > "$out/titles.txt"
count=$(node -p "require('$PWD/$out/notices.json').length")
for ((i = 0; i < count; i++)); do
  title=$(node -p "require('$PWD/$out/notices.json')[$i].title.slice(0, 200)")
  grep -qxF -- "$title" "$out/titles.txt" && continue
  node -p "require('$PWD/$out/notices.json')[$i].body" > "$out/body.md"
  gh issue create --title "$title" --body-file "$out/body.md"
done
