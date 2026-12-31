#!/usr/bin/env bash
# Verify the independent iPix Mastra release before a Railway image promotion.
# This does NOT replace the signed upstream OpenBot manifest and image checks.
set -euo pipefail
cd "$(dirname "$0")/.."
pin="${IPIX_MASTRA_RELEASE_PIN:-config/ipix/mastra-release.json}"
[[ "$#" == 0 || ( "$#" == 2 && "$1" == --deployed-image ) ]] || { echo "Usage: $0 [--deployed-image ghcr.io/amoai-tech/ipix-mastra@sha256:...]" >&2; exit 2; }
[[ -f "$pin" ]] || { echo "Missing iPix Mastra release pin: $pin" >&2; exit 1; }
image="$(jq -er .image "$pin")"
source="$(jq -er .sourceCommit "$pin")"
core="$(jq -er .core "$pin")"
cli="$(jq -er .cli "$pin")"
bun="$(jq -er .bun "$pin")"
[[ "$image" =~ ^ghcr\.io/amoai-tech/ipix-mastra@sha256:[0-9a-f]{64}$ ]] || { echo "Invalid immutable iPix Mastra image reference" >&2; exit 1; }
[[ "$source" =~ ^[0-9a-f]{40}$ ]] || { echo "Invalid source commit" >&2; exit 1; }
[[ "$core" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$cli" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$bun" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid runtime version" >&2; exit 1; }
if [[ "$#" == 2 ]]; then
  [[ "$2" == "$image" ]] || { echo "Deployed image differs from certified pin" >&2; exit 1; }
fi
# The versions come from the certified commit, which a shallow checkout or a stale clone does not have.
if ! git cat-file -e "$source^{commit}" 2>/dev/null; then
  depth=()
  [[ "$(git rev-parse --is-shallow-repository)" != true ]] || depth=(--depth=1)
  bash scripts/retry.sh git fetch --quiet --no-tags ${depth[@]+"${depth[@]}"} origin "$source" || { echo "Certified source commit $source is not available from origin" >&2; exit 1; }
fi
test "$core" = "$(git show "$source:ipix-mastra-runtime/package.json" | jq -er '.dependencies["@mastra/core"]')" || { echo "Mastra Core pin mismatch" >&2; exit 1; }
test "$cli" = "$(git show "$source:ipix-mastra-runtime/package.json" | jq -er '.dependencies.mastra')" || { echo "Mastra CLI pin mismatch" >&2; exit 1; }
test "$bun" = "$(git show "$source:agent-mastra/Dockerfile" | sed -nE 's#^FROM oven/bun[:]([0-9.]+)-alpine@sha256:[0-9a-f]{64}$#\1#p')" || { echo "Bun pin mismatch" >&2; exit 1; }
# Keyless GitHub provenance must bind this exact image to the reviewed source
# and the main-branch publishing workflow, not merely to this repository.
bash scripts/gh.sh attestation verify "oci://$image" \
  --repo amoai-tech/ipix-open \
  --signer-workflow amoai-tech/ipix-open/.github/workflows/ipix-mastra-image.yml \
  --source-digest "$source" --source-ref refs/heads/main >/dev/null
printf "PASS: signed iPix Mastra image, source commit, Core %s, CLI %s, Bun %s%s\n" "$core" "$cli" "$bun" "${2:+; deployed image matches}"
