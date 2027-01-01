#!/usr/bin/env bash
# Read-only release certification: never starts a server or applies a migration.
set -euo pipefail
cd "$(dirname "$0")/.."
# Candidate mode is only for read-only preparation; ordinary CI verifies the checkout.
runtime_dir=.
if [[ "${1:-}" == --candidate-dir ]]; then
  runtime_dir="${2:?Candidate directory required}"
  shift 2
  [[ "$#" == 1 && "$1" == --print-build-commit ]]
  test -f "$runtime_dir/config/openbot-runtime.json"
fi
runtime_pin="$runtime_dir/config/openbot-runtime.json"
runtime_dockerfile="$runtime_dir/Dockerfile.railway"
# Runtime-only releases have their own pin. The integrated source baseline is not advanced.
# The checked-in signed files are exact vendor bytes, not a new trust root.
if [[ -n "${IPIX_RUNTIME_BASE_SHA:-}" ]]; then
  [[ "$IPIX_RUNTIME_BASE_SHA" =~ ^[0-9a-f]{40}$ ]]
  git merge-base --is-ancestor "$IPIX_RUNTIME_BASE_SHA" HEAD
  if git cat-file -e "$IPIX_RUNTIME_BASE_SHA:config/openbot-runtime.json" 2>/dev/null; then
    test -f "$runtime_pin"
  fi
fi
if [[ -f "$runtime_pin" ]]; then
  pin="$runtime_pin"
  assets="$runtime_dir/config/openbot-release"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  version="$(jq -er .version "$pin")"
  source_commit="$(jq -er .releaseSourceCommit "$pin")"
  identity_mode="$(jq -er 'if has("releaseIdentityMode") then .releaseIdentityMode else "baked" end' "$pin")"
  case "$identity_mode" in
    baked) build_commit="$(jq -er .imageBuildCommit "$pin")" ;;
    manifest)
      jq -e 'has("imageBuildCommit") and .imageBuildCommit==null' "$pin" >/dev/null
      # Historical --print-build-commit option returns expected /release commit.
      # For version-neutral images this is the authenticated public source commit,
      # not a claim about the original image's build commit.
      build_commit="$source_commit"
      ;;
    *) echo "Unsupported release identity mode" >&2; exit 1 ;;
  esac
  image="$(jq -er .image "$pin")"
  archive_hash="$(jq -er .sourceSha256 "$pin")"
  [[ "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
  [[ "$source_commit" =~ ^[0-9a-f]{40}$ && "$build_commit" =~ ^[0-9a-f]{40}$ ]]
  [[ "$archive_hash" =~ ^[0-9a-f]{64}$ ]]
  [[ "$image" =~ ^ghcr\.io/copilotkit/openbot@sha256:[0-9a-f]{64}$ ]]
  source_version="v$(jq -er .version package.json)"
  test "$source_version" = "$(jq -er .sourceBaseline.version "$pin")"
  test "$source_version" = "$(jq -er .version release-policy.json)"
  test "$source_version" = "$(sed -n 's/^OPENBOT_BACKEND_TAG=//p' backend-images.env)"
  test "$(jq -er .sourceBaseline.commit "$pin")" = "$(jq -er .upstreamCommit .openbot-upstream.json)"
  test "$(jq -er '.upstreamRepository | ascii_downcase' .openbot-upstream.json)" = copilotkit/openbot
  cp "$assets/release-manifest.json.signed" "$tmp/release-manifest.json"
  cp "$assets/release-provenance.sigstore.json.signed" "$tmp/bundle.json"
  GH_CONFIG_DIR="$tmp" GH_TOKEN='' GITHUB_TOKEN='' GH_PROMPT_DISABLED=1 bash scripts/gh.sh attestation verify "$tmp/release-manifest.json" --bundle "$tmp/bundle.json" --repo CopilotKit/OpenBot --signer-workflow CopilotKit/OpenBot/.github/workflows/publish-release.yml >&2
  url="https://github.com/CopilotKit/OpenBot/releases/download/$version/openbot-source.tar.gz"
  jq -e --slurpfile pin "$pin" --arg url "$url" '
    $pin[0] as $p |
    .version == $p.version and .distribution.channel == "stable" and
    (.distribution.repository | ascii_downcase) == "copilotkit/openbot" and
    .distribution.id == "CopilotKit/OpenBot" and
    (.source.upstreamRepository | ascii_downcase) == "copilotkit/openbot" and
    .source.modified == false and .source.commit == $p.releaseSourceCommit and
    .source.upstreamCommit == $p.releaseSourceCommit and
    .artifacts.source.url == $url and .artifacts.source.sha256 == $p.sourceSha256 and
    .artifacts.images.openbot.reference == $p.image and
    .artifacts.images["agent-mastra"].reference == $p.managedMastraImage and
    .compatibility.database.to == $p.migrationTo and
    (.compatibility.database.from | index($p.migrationFrom)) != null and
    (.upgrade.fromVersions | index($p.previousRuntimeVersion // $p.sourceBaseline.version)) != null and
    .compatibility.database.rollbackCompatible == $p.rollbackCompatible and
    .upgrade.recovery == $p.recovery
  ' "$tmp/release-manifest.json" >/dev/null
  # Legacy pins recorded the integrated source baseline; new pins record the
  # immediate runtime transition. The PR/merge-group base binds that transition.
  if jq -e 'has("previousRuntimeVersion")' "$pin" >/dev/null; then
    previous_version="$(jq -er .previousRuntimeVersion "$pin")"
    [[ "$previous_version" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
    [[ "$previous_version" != "$version" ]]
    test "$(printf '%s\n' "$previous_version" "$version" | sort -V | tail -1)" = "$version"
  else
    test "$(jq -er .migrationFrom "$pin")" = "$(jq -er .compatibility.database.to release-policy.json)"
  fi
  if [[ -n "${IPIX_RUNTIME_BASE_SHA:-}" ]]; then
    [[ "$IPIX_RUNTIME_BASE_SHA" =~ ^[0-9a-f]{40}$ ]]
    git merge-base --is-ancestor "$IPIX_RUNTIME_BASE_SHA" HEAD
    if git cat-file -e "$IPIX_RUNTIME_BASE_SHA:config/openbot-runtime.json" 2>/dev/null; then
      git show "$IPIX_RUNTIME_BASE_SHA:config/openbot-runtime.json" > "$tmp/base-pin.json"
      old_version="$(jq -er .version "$tmp/base-pin.json")"
      if [[ "$version" != "$old_version" ]]; then
        test "$(jq -er .previousRuntimeVersion "$pin")" = "$old_version"
        test "$(jq -er .migrationFrom "$pin")" = "$(jq -er .migrationTo "$tmp/base-pin.json")"
      else
        test "$(jq -er '.previousRuntimeVersion // .sourceBaseline.version' "$pin")" = "$(jq -er '.previousRuntimeVersion // .sourceBaseline.version' "$tmp/base-pin.json")"
        test "$(jq -er .migrationFrom "$pin")" = "$(jq -er .migrationFrom "$tmp/base-pin.json")"
      fi
    fi
  fi
  # Do not silently discard fork UI/build changes when using the official source.
  # These four reviewed files are deliberate local-development-only deltas.
  baseline="$(jq -er .sourceBaseline.commit "$pin")"
  [[ "$baseline" =~ ^[0-9a-f]{40}$ ]]
  git merge-base --is-ancestor "$baseline" HEAD
  # iPix's own screens: the app/src files Dockerfile.railway.dockerignore admits to the build, which
  # copies them over the release's source. Only there may app/src differ from the release.
  excludes=()
  while IFS= read -r line; do
    # Docker trims a line; the image check reads only lines that start with "!". Refuse the gap.
    if [[ "$line" != "!"* ]]; then
      echo "Dockerfile.railway.dockerignore must name single files, each line starting with !: $line" >&2
      exit 1
    fi
    path="${line#!}"
    case "$path" in
      *[\*\?\[\\]*)
        echo "Dockerfile.railway.dockerignore must name single files, not a pattern: $path" >&2
        exit 1
        ;;
      app* | /app* | ./app* | shared/tool-name.ts) ;;
      *) continue ;;
    esac
    if [[ ( "$path" != app/src/* && "$path" != shared/tool-name.ts ) || -d "$path" ]] || ! git ls-files --error-unmatch -- ":(literal)$path" >/dev/null 2>&1; then
      echo "Dockerfile.railway.dockerignore must name single files tracked under app/src, or shared/tool-name.ts: $path" >&2
      exit 1
    fi
    excludes+=(":(exclude,literal)$path")
  done < <(grep '^[[:space:]]*!' Dockerfile.railway.dockerignore)
  # They are written against the integrated source, so they must not be copied over a newer release.
  if [[ ${#excludes[@]} -gt 0 ]]; then
    test "$version" = "$source_version" || {
      echo "Bring the integrated source to $version before shipping iPix screen files over it" >&2
      exit 1
    }
  fi
  git diff --exit-code "$baseline" -- package.json bun.lock extension/package.json management-agent/package.json app/src app/public app/index.html app/artifact-print.html app/vite.config.ts app/tsconfig.json app/package.json tokens shared scripts/generate-app-config.ts tsconfig.base.json \
    ':(exclude)scripts/generate-app-config.ts' ':(exclude)shared/harnesses.json' \
    ':(exclude)shared/harnesses.ts' ':(exclude)shared/model-lock.json' ${excludes[@]+"${excludes[@]}"} >&2
  sha256() {
    if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
    else shasum -a 256 "$1" | cut -d' ' -f1; fi
  }
  for path in scripts/generate-app-config.ts shared/harnesses.json shared/harnesses.ts shared/model-lock.json; do
    test "$(sha256 "$path")" = "$(jq -er --arg path "$path" '.localSourceExceptions[$path]' "$pin")" || {
      echo "Review local source delta before shipping artifact runtime: $path" >&2
      exit 1
    }
  done
  test "$(sha256 docs/cosign.pub)" = f8893375408700e1be6a5276ec15f1f770bc682d7b801c72ac9d420c0977aca9

  test "$(head -n 1 "$runtime_dockerfile")" = "# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183"
  test "$(awk 'toupper($1) == "FROM" {image=$2; if (image ~ /^--platform=/) image=$3} END {print image}' "$runtime_dockerfile")" = "$image"
  grep -Fx "ADD --checksum=sha256:$archive_hash $url /tmp/openbot-source.tar.gz" "$runtime_dockerfile" >/dev/null
  # Baked releases must not be relabelled. Version-neutral releases accept
  # exactly the two manifest-bound fields, immediately after the pinned FROM.
  # The image smoke independently checks original and final OCI metadata.
  identity_lines="$(grep 'OPENBOT_BUILD_' "$runtime_dockerfile" | grep -vE '^[[:space:]]*#' || true)"
  if [[ "$identity_mode" == manifest ]]; then
    expected_identity="ENV OPENBOT_BUILD_VERSION=$version OPENBOT_BUILD_COMMIT=$source_commit"
    test "$identity_lines" = "$expected_identity"
    awk -v base="FROM $image" -v identity="$expected_identity" '
      $0==base { getline; if ($0==identity) matches++ }
      END { exit matches!=1 }
    ' "$runtime_dockerfile"
  else
    test -z "$identity_lines"
  fi
  if [[ "${1:-}" == --print-build-commit ]]; then
    printf '%s\n' "$build_commit"
    exit 0
  fi
  [[ "$#" == 0 ]]
  curl -q --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 5 --retry-all-errors --retry-connrefused --retry-max-time 600 --connect-timeout 20 --max-time 120 "$url" -o "$tmp/openbot-source.tar.gz"
  test "$(sha256 "$tmp/openbot-source.tar.gz")" = "$archive_hash"
  GH_CONFIG_DIR="$tmp" GH_TOKEN='' GITHUB_TOKEN='' GH_PROMPT_DISABLED=1 bash scripts/gh.sh attestation verify "$tmp/openbot-source.tar.gz" --bundle "$tmp/bundle.json" --repo CopilotKit/OpenBot --signer-workflow CopilotKit/OpenBot/.github/workflows/publish-release.yml >&2
  tar -xOf "$tmp/openbot-source.tar.gz" openbot/agent-mastra/bun.lock > "$tmp/mastra.lock"
  grep -F '"@mastra/core": ["@mastra/core@'"$(jq -er .managedMastraCore "$pin")"'"' "$tmp/mastra.lock" >/dev/null
  grep -F '"mastra": ["mastra@'"$(jq -er .managedMastraCli "$pin")"'"' "$tmp/mastra.lock" >/dev/null
  cp "$assets/managed-mastra-provenance.jsonl.signed" "$tmp/mastra-bundle.jsonl"
  # Component images use GitHub's keyless image-workflow attestation, not the server key.
  GH_CONFIG_DIR="$tmp" GH_TOKEN='' GITHUB_TOKEN='' GH_PROMPT_DISABLED=1 bash scripts/gh.sh attestation verify "oci://$(jq -er .managedMastraImage "$pin")" --bundle "$tmp/mastra-bundle.jsonl" --repo CopilotKit/OpenBot --signer-workflow CopilotKit/OpenBot/.github/workflows/images.yml >&2

  printf 'PASS: %s signed source, runtime pin and migration policy match; OCI identity checked by image smoke.\n' "$version"
  exit 0
fi

version="v$(jq -er .version package.json)"
[[ "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
test "$(jq -er .version release-policy.json)" = "$version"
test "$(sed -n 's/^OPENBOT_BACKEND_TAG=//p' backend-images.env)" = "$version"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# Public upstream reads must not depend on this fork's repository-scoped token.
public_get() {
  curl -q --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 5 --retry-all-errors --retry-connrefused --retry-max-time 600 --connect-timeout 20 --max-time 30 "$@"
}
manifest="$tmp/release-manifest.json"
public_get "https://github.com/CopilotKit/OpenBot/releases/download/$version/release-manifest.json" -o "$manifest"
public_get "https://github.com/CopilotKit/OpenBot/releases/download/$version/release-provenance.sigstore.json" -o "$tmp/bundle.json"
GH_CONFIG_DIR="$tmp" GH_TOKEN='' GITHUB_TOKEN='' GH_PROMPT_DISABLED=1 bash scripts/gh.sh attestation verify "$manifest" --bundle "$tmp/bundle.json" --repo CopilotKit/OpenBot --signer-workflow CopilotKit/OpenBot/.github/workflows/publish-release.yml >&2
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
