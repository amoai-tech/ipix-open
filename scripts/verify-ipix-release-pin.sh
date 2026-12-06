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
gh release download "$version" --repo CopilotKit/OpenBot --pattern release-manifest.json --dir "$tmp"
manifest="$tmp/release-manifest.json"
gh attestation verify "$manifest" --repo CopilotKit/OpenBot --signer-workflow CopilotKit/OpenBot/.github/workflows/publish-release.yml >&2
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
