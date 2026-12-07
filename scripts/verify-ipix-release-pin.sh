#!/usr/bin/env bash
# Read-only release certification: never starts a server or applies a migration.
set -euo pipefail
cd "$(dirname "$0")/.."
version="v$(jq -er .version package.json)"
[[ "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
test "$(jq -er .version release-policy.json)" = "$version"
test "$(sed -n 's/^OPENBOT_BACKEND_TAG=//p' backend-images.env)" = "$version"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# Public upstream reads must not depend on this fork's repository-scoped token.
public_get() {
  curl -q --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 2 --retry-all-errors --max-time 30 "$@"
}
manifest="$tmp/release-manifest.json"
public_get "https://github.com/CopilotKit/OpenBot/releases/download/$version/release-manifest.json" -o "$manifest"
# GNU/Linux and stock macOS provide different SHA-256 commands.
if command -v sha256sum >/dev/null 2>&1; then
  digest="$(sha256sum "$manifest" | cut -d' ' -f1)"
else
  digest="$(shasum -a 256 "$manifest" | cut -d' ' -f1)"
fi
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
public_get "https://api.github.com/repos/CopilotKit/OpenBot/attestations/sha256:$digest" |
  jq -ce '.attestations[].bundle | select(type == "object")' > "$tmp/bundles.jsonl"
test -s "$tmp/bundles.jsonl"
# Verify the bytes and signer using GitHub CLI's local-bundle mode, not an authenticated upstream API call.
GH_CONFIG_DIR="$tmp" GH_TOKEN='' GITHUB_TOKEN='' GH_PROMPT_DISABLED=1 gh attestation verify "$manifest" --bundle "$tmp/bundles.jsonl" --repo CopilotKit/OpenBot --signer-workflow CopilotKit/OpenBot/.github/workflows/publish-release.yml >&2
test "$(jq -er .version "$manifest")" = "$version"
test "$(jq -er .distribution.channel "$manifest")" = stable
test "$(jq -er '.distribution.repository | ascii_downcase' "$manifest")" = copilotkit/openbot
test "$(jq -er .source.upstreamCommit "$manifest")" = "$(jq -er .upstreamCommit .openbot-upstream.json)"
build_commit="$(jq -er .source.commit "$manifest")"
[[ "$build_commit" =~ ^[0-9a-f]{40}$ ]]
test "$(jq -er '.source.upstreamRepository | ascii_downcase' "$manifest")" = copilotkit/openbot
test "$(jq -er .compatibility.database.to "$manifest")" = "$(jq -er .compatibility.database.to release-policy.json)"
expected="$(jq -er .artifacts.images.openbot.reference "$manifest")"
[[ "$expected" =~ ^ghcr\.io/copilotkit/openbot@sha256:[0-9a-f]{64}$ ]]
test "$(awk 'toupper($1) == "FROM" {image=$2; if (image ~ /^--platform=/) image=$3} END {print image}' Dockerfile.railway)" = "$expected"
if [[ "${1:-}" == --print-build-commit ]]; then
  printf '%s\n' "$build_commit"
else
  printf 'PASS: %s source, migration target and attested Railway image match.\n' "$version"
fi
