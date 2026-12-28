#!/bin/bash
# Publishes a version. Only for the maintainer: scripts/release.sh 0.2.0
# People get it only when its downloads are ready: main, which the plugin follows, moves last.
set -euo pipefail
cd "$(dirname "$0")/.."; v="${1:-}"; repo=Serxav/agent-plainsight
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Usage: scripts/release.sh 0.2.0"; exit 2; }
[ "$(git branch --show-current)" = main ] && [ -z "$(git status --porcelain)" ] || { echo "Go to main, with nothing left to save."; exit 1; }
git fetch -q origin main; [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "main here and on GitHub are not the same."; exit 1; }
if git ls-remote --exit-code --tags origin "v$v" >/dev/null; then echo "v$v exists already."; exit 1; fi

old="$(sed -n 's/^version=//p' bin/agent-plainsight)"
for f in .claude-plugin/plugin.json .codex-plugin/plugin.json bin/agent-plainsight bin/agent-plainsight.cmd engine/Cargo.toml; do
  OLD="$old" NEW="$v" perl -0pi -e 's/(version"?\s*[=:]\s*"?)\Q$ENV{OLD}\E/$1$ENV{NEW}/i' "$f"
done
(cd engine && cargo build --release && cargo test --release); node --test
if [ -n "$(git status --porcelain)" ]; then git commit -qam "Version $v"; fi
git tag "v$v"; git push -q origin "v$v"

echo "Building v$v for every system..."; run=
for _ in $(seq 30); do run="$(gh run list -R $repo --workflow release.yml --branch "v$v" -L 1 --json databaseId --jq '.[0].databaseId // empty')"; [ -n "$run" ] && break; sleep 2; done
gh run watch "$run" -R $repo --exit-status >/dev/null || { echo "It failed and nothing was published: gh run view $run --log-failed"; exit 1; }
gh release edit "v$v" -R $repo --draft=false --latest
git push -q origin main; echo "Published: https://github.com/$repo/releases/tag/v$v"
