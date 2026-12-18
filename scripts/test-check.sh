#!/usr/bin/env bash
# Tests for the pre-commit hook: in a throwaway clone, plant one breakage per case and
# confirm the commit is blocked; confirm clean commits go through. Run: scripts/test-check.sh
# Tests the committed hook and checks (commit changes to them first).
set -uo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
git clone -q "$REPO" "$TMP/r" && cd "$TMP/r" && git config core.hooksPath .githooks
pass=0; failed=0

expect() {  # expect block|allow "name": try to commit what is staged, then reset the clone
  local want=$1 name=$2 got out
  if out=$(git commit -qm test 2>&1); then got=allow; git reset -q --hard HEAD~1; else got=block; fi
  [ "$got" = block ] && name="$name -> $(grep -m1 '^- ' <<<"$out" | cut -c1-100)"
  git reset -q --hard; git clean -qfdx >/dev/null
  if [ "$got" = "$want" ]; then pass=$((pass+1)); echo "ok    $name"; else failed=$((failed+1)); echo "FAIL  $name (wanted $want, got $got)"; fi
}

sed -i '' 's/I welcome all discussions./I welcome all discussions!/' index.html; git add index.html
expect allow "clean text change"

sed -i '' 's/href="resume.pdf"/href="resume-old.pdf"/' index.html; git add index.html
expect block "link to a missing file"

sed -i '' "s#photos/night-sky.jpg#photos/missing.jpg#" assets/library.js; git add assets/library.js
expect block "photo file missing"

sed -i '' "s/id: 'night-sky'/id: 'zion-dusk'/" assets/library.js; git add assets/library.js
expect block "duplicate content id"

sed -i '' "s/tags: \['st. george marathon'\] }$/tags: ['st. george marathon'], links: ['nope'] }/" assets/library.js; git add assets/library.js
expect block "link to unknown id"

echo 'function (' >> assets/site.js; git add assets/site.js
expect block "JavaScript syntax error"

echo 'not a pdf' > resume.pdf; git add resume.pdf
expect block "resume.pdf is not a PDF"

git rm -q resume.pdf
expect block "resume.pdf deleted"

touch photos/.DS_Store; git add -f photos/.DS_Store
expect block "junk file staged"

mkdir -p .claude && echo '{}' > .claude/launch.json; git add -f .claude/launch.json
expect block "local tool config staged"

echo; echo "$pass passed, $failed failed"
[ "$failed" = 0 ]
