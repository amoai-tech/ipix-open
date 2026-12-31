#!/usr/bin/env bash
# Copy only committed canonical source into the ignored private QA workspace.
set -euo pipefail
cd "$(dirname "$0")/.."
test -z "$(git status --porcelain)"
# Refuse stale generated source rather than overwrite an existing workspace.
for path in src test; do
  test ! -e "ipix-mastra-runtime/$path"
done
git archive HEAD agent-mastra/src agent-mastra/test | tar -x -C ipix-mastra-runtime --strip-components=1
