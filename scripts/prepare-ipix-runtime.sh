#!/usr/bin/env bash
# Prepare only the signed runtime inputs. No source merge, deploy, or token use.
set -euo pipefail
cd "$(dirname "$0")/.."
tag="${1:?Pass an exact stable release tag}"
commit="${2:?Pass the verified release source commit}"
[[ "$#" == 2 && "$tag" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ && "$commit" =~ ^[0-9a-f]{40}$ ]]
pin=config/openbot-runtime.json
assets=config/openbot-release
test -s "$pin" || { echo "Missing tracked runtime pin; check sparse checkout" >&2; exit 1; }
git diff --quiet HEAD -- "$pin" "$assets" Dockerfile.railway
bash scripts/verify-ipix-release-pin.sh --print-build-commit >/dev/null
old_version="$(jq -er .version "$pin")"
old_migration="$(jq -er .migrationTo "$pin")"
[[ "$tag" != "$old_version" ]]
test "$(printf '%s\n' "$old_version" "$tag" | sort -V | tail -1)" = "$tag"
tmp="$(mktemp -d)"
# Keep original bytes and modes until all five tracked files are promoted.
promoting=false
cleanup() {
  # The exit status is handed in by the trap (errexit-safe: never read as `$?` here).
  local status=$1 restored=true path
  if [[ "$promoting" == true ]]; then
    for path in "${inputs[@]}"; do
      cp -p -- "$tmp/original/$path" "$path" || restored=false
    done
    if [[ "$restored" == false ]]; then
      printf 'ERROR: restore incomplete; originals retained in %s/original\n' "$tmp" >&2
      return 1
    fi
  fi
  rm -rf "$tmp"
  return "$status"
}
trap 'cleanup $?' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
get() {
  curl -q --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 5 --retry-all-errors --retry-connrefused --retry-max-time 600 --connect-timeout 20 --max-time 120 "$@"
}
verify() {
  GH_CONFIG_DIR="$tmp" GH_TOKEN='' GITHUB_TOKEN='' GH_PROMPT_DISABLED=1 bash scripts/gh.sh attestation verify "$@"
}
repo=CopilotKit/OpenBot
get "https://api.github.com/repos/$repo/releases/tags/$tag" |
  jq -e --arg tag "$tag" '.tag_name==$tag and .draft==false and .prerelease==false and (.published_at|type=="string")' >/dev/null
refs="$(bash scripts/retry.sh git ls-remote --exit-code "https://github.com/$repo.git" "refs/tags/$tag" "refs/tags/$tag^{}")"
tagged="$(awk -v ref="refs/tags/$tag" '$2==ref {print $1}' <<<"$refs")"
peeled="$(awk -v ref="refs/tags/$tag^{}" '$2==ref {print $1}' <<<"$refs")"
test "${peeled:-$tagged}" = "$commit"
base="https://github.com/$repo/releases/download/$tag"
manifest="$tmp/release-manifest.json"
bundle="$tmp/release-provenance.sigstore.json"
get "$base/release-manifest.json" -o "$manifest"
get "$base/release-provenance.sigstore.json" -o "$bundle"
verify "$manifest" --bundle "$bundle" --repo "$repo" --signer-workflow "$repo/.github/workflows/publish-release.yml" >&2
jq -e --arg tag "$tag" --arg commit "$commit" --arg base "$base" --arg old "$old_version" --arg migration "$old_migration" '
  .version==$tag and .distribution.channel=="stable" and .distribution.id=="CopilotKit/OpenBot" and
  (.distribution.repository|ascii_downcase)=="copilotkit/openbot" and
  (.source.upstreamRepository|ascii_downcase)=="copilotkit/openbot" and
  .source.modified==false and .source.commit==$commit and .source.upstreamCommit==$commit and
  .artifacts.source.url==($base+"/openbot-source.tar.gz") and (.artifacts.source.sha256|test("^[0-9a-f]{64}$")) and
  (.artifacts.images.openbot.reference|test("^ghcr.io/copilotkit/openbot@sha256:[0-9a-f]{64}$")) and
  (.artifacts.images["agent-mastra"].reference|test("^ghcr.io/copilotkit/openbot-agent-mastra@sha256:[0-9a-f]{64}$")) and
  (.upgrade.fromVersions|index($old))!=null and (.compatibility.database.from|index($migration))!=null and
  (.compatibility.database.to|test("^[0-9]{4}_[a-z0-9_]+$")) and
  (.compatibility.database.rollbackCompatible|type=="boolean") and
  (.upgrade.recovery=="restore-backup" or
   (.upgrade.recovery=="restart-previous" and .compatibility.database.rollbackCompatible==true))
' "$manifest" >/dev/null
image="$(jq -er .artifacts.images.openbot.reference "$manifest")"
mastra="$(jq -er '.artifacts.images["agent-mastra"].reference' "$manifest")"
hash="$(jq -er .artifacts.source.sha256 "$manifest")"
get "$base/openbot-source.tar.gz" -o "$tmp/openbot-source.tar.gz"
test "$(sha256sum "$tmp/openbot-source.tar.gz" | cut -d' ' -f1)" = "$hash"
verify "$tmp/openbot-source.tar.gz" --bundle "$bundle" --repo "$repo" --signer-workflow "$repo/.github/workflows/publish-release.yml" >&2
# The backend has the vendor key signature; the managed image uses GitHub provenance.
cosign verify --key docs/cosign.pub --insecure-ignore-tlog=true "$image" >/dev/null
get "https://api.github.com/repos/$repo/attestations/${mastra##*@}" -o "$tmp/mastra-attestations.json"
jq -ceS '[.attestations[].bundle] | sort_by(tostring) | .[]' "$tmp/mastra-attestations.json" > "$tmp/mastra-bundle.jsonl"
test -s "$tmp/mastra-bundle.jsonl"
verify "oci://$mastra" --bundle "$tmp/mastra-bundle.jsonl" --repo "$repo" --signer-workflow "$repo/.github/workflows/images.yml" >&2
# Read signed source and immutable image metadata, never execute upstream code here.
tar -xOf "$tmp/openbot-source.tar.gz" openbot/agent-mastra/bun.lock > "$tmp/mastra.lock"
core="$(sed -n 's/^    "@mastra\/core": \["@mastra\/core@\([^"]*\)".*/\1/p' "$tmp/mastra.lock")"
cli="$(sed -n 's/^    "mastra": \["mastra@\([^"]*\)".*/\1/p' "$tmp/mastra.lock")"
[[ "$core" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$cli" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
# Railway and standard CI currently use linux/amd64. Reject ambiguous platform metadata.
platform="$(docker buildx imagetools inspect --raw "$image" | jq -er '[.manifests[]|select(.platform.os=="linux" and .platform.architecture=="amd64")]|if length==1 then .[0].digest else error("ambiguous platform") end')"
[[ "$platform" =~ ^sha256:[0-9a-f]{64}$ ]]
docker buildx imagetools inspect --format '{{json .Image}}' "${image%@*}@$platform" > "$tmp/image-config.json"
jq -e '
  .os=="linux" and .architecture=="amd64" and .config.Entrypoint==["/init"] and
  ([.config.Env[]|select(startswith("OPENBOT_BUILD_DISTRIBUTION_ID="))]==["OPENBOT_BUILD_DISTRIBUTION_ID=CopilotKit/OpenBot"]) and
  ([.config.Env[]|select(startswith("OPENBOT_BUILD_REPOSITORY="))]==["OPENBOT_BUILD_REPOSITORY=CopilotKit/OpenBot"]) and
  ([.config.Env[]|select(startswith("OPENBOT_BUILD_CHANNEL="))]==["OPENBOT_BUILD_CHANNEL=stable"])
' "$tmp/image-config.json" >/dev/null
# Upstream version-neutral images (v1.2.22 docs/upstream-upgrades.md) do not bake
# a release version or public commit. Both must be absent, or both must be valid.
# Never treat the signed release source commit as the original image build commit.
identity_mode="$(jq -er --arg version "$tag" '
  [.config.Env[]|select(startswith("OPENBOT_BUILD_VERSION="))] as $versions |
  [.config.Env[]|select(startswith("OPENBOT_BUILD_COMMIT="))] as $commits |
  if $versions==[] and $commits==[] then "manifest"
  elif $versions==["OPENBOT_BUILD_VERSION="+$version] and
       ($commits|length)==1 and ($commits[0]|test("^OPENBOT_BUILD_COMMIT=[0-9a-f]{40}$"))
  then "baked"
  else error("invalid or ambiguous vendor release identity") end
' "$tmp/image-config.json")"
build_commit=""
if [[ "$identity_mode" == baked ]]; then
  build_commit="$(jq -er '.config.Env[]|select(startswith("OPENBOT_BUILD_COMMIT="))|split("=")[1]' "$tmp/image-config.json")"
fi
# Preserve the reviewed Bun pin; the actual managed-image smoke must confirm it.
jq --slurpfile manifest "$manifest" --arg tag "$tag" --arg commit "$commit" --arg build "$build_commit" --arg mode "$identity_mode" --arg core "$core" --arg cli "$cli" '
  $manifest[0] as $m | .previousRuntimeVersion=.version | .migrationFrom=.migrationTo |
  .version=$tag | .releaseSourceCommit=$commit | .releaseIdentityMode=$mode |
  .imageBuildCommit=(if $mode=="baked" then $build else null end) |
  .image=$m.artifacts.images.openbot.reference | .sourceSha256=$m.artifacts.source.sha256 |
  .migrationTo=$m.compatibility.database.to | .managedMastraImage=$m.artifacts.images["agent-mastra"].reference |
  .rollbackCompatible=$m.compatibility.database.rollbackCompatible | .recovery=$m.upgrade.recovery |
  .managedMastraCore=$core | .managedMastraCli=$cli
' "$pin" > "$tmp/runtime.json"
python3 - "$pin" "$tmp/runtime.json" Dockerfile.railway "$tmp/Dockerfile" <<'PY'
import json, pathlib, sys
old, new = (json.loads(pathlib.Path(p).read_text()) for p in sys.argv[1:3])
text = pathlib.Path(sys.argv[3]).read_text()
def archive(p):
    return f'ADD --checksum=sha256:{p["sourceSha256"]} https://github.com/CopilotKit/OpenBot/releases/download/{p["version"]}/openbot-source.tar.gz /tmp/openbot-source.tar.gz'
def backend(p):
    line = f'FROM {p["image"]}\n'
    if p.get("releaseIdentityMode", "baked") == "manifest":
        line += f'ENV OPENBOT_BUILD_VERSION={p["version"]} OPENBOT_BUILD_COMMIT={p["releaseSourceCommit"]}\n'
    return line
for before, after in [(archive(old), archive(new)), (backend(old), backend(new)), (f'# OpenBot {old["version"]}, verified against the attested official release manifest.', f'# OpenBot {new["version"]}, verified against the attested official release manifest.')]:
    if text.count(before) != 1:
        raise SystemExit("Unexpected Dockerfile input; manual review required")
    text = text.replace(before, after)
pathlib.Path(sys.argv[4]).write_text(text)
PY
# Validate the complete prospective candidate before changing any tracked file.
candidate="$tmp/candidate"
mkdir -p "$candidate/$assets"
cp "$tmp/runtime.json" "$candidate/$pin"
cp "$tmp/Dockerfile" "$candidate/Dockerfile.railway"
cp "$manifest" "$candidate/$assets/release-manifest.json.signed"
cp "$bundle" "$candidate/$assets/release-provenance.sigstore.json.signed"
cp "$tmp/mastra-bundle.jsonl" "$candidate/$assets/managed-mastra-provenance.jsonl.signed"
IPIX_RUNTIME_BASE_SHA="$(git rev-parse HEAD)" bash scripts/verify-ipix-release-pin.sh --candidate-dir "$candidate" --print-build-commit >/dev/null
inputs=("$pin" Dockerfile.railway "$assets/release-manifest.json.signed" "$assets/release-provenance.sigstore.json.signed" "$assets/managed-mastra-provenance.jsonl.signed")
mkdir -p "$tmp/original/$assets"
for path in "${inputs[@]}"; do
  cp -p -- "$path" "$tmp/original/$path"
done
promoting=true
for path in "${inputs[@]}"; do
  cp -- "$candidate/$path" "$path"
done
promoting=false
printf 'PASS: prepared signed runtime %s -> %s (release identity: %s)\n' "$old_version" "$tag" "$identity_mode"
