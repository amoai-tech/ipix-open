#!/usr/bin/env bash
# Validate exact managed package pins, and reject unreviewed regressions against PR base.
set -euo pipefail
cd "$(dirname "$0")/.."
base="${1:-}"
manifest=ipix-mastra-runtime/package.json
exact='^[0-9]+\.[0-9]+\.[0-9]+$'
if [[ -n "$base" ]]; then
  [[ "$base" =~ ^[0-9a-f]{40}$ ]]
  previous="$(git show "$base:$manifest" 2>/dev/null || git show "$base:agent-mastra/package.json")"
fi
for package in '@mastra/core' mastra '@ai-sdk/openai' '@ai-sdk/anthropic'; do
  version="$(jq -er --arg p "$package" '.dependencies[$p]' "$manifest")"
  [[ "$version" =~ $exact ]] || { echo "::error::$package must have a stable exact pin"; exit 1; }
  if [[ -n "$base" ]]; then
    old="$(jq -er --arg p "$package" '.dependencies[$p]' <<< "$previous")"
    # The original upstream package used wildcards. Once pinned, no silent downgrade.
    if [[ "$old" =~ $exact && "$(printf '%s\n' "$old" "$version" | sort -V | tail -1)" != "$version" ]]; then
      echo "::error::$package would regress from $old to $version; review explicitly."
      exit 1
    fi
  fi
done
echo 'Managed Mastra and provider pins verified.'
