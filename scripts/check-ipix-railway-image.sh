#!/usr/bin/env bash
# Build and inspect the actual image, without starting the API or requiring secrets.
set -euo pipefail
cd "$(dirname "$0")/.."
image=ipix-railway-check:local
printf 'Source revision: %s\n' "$(git rev-parse HEAD)"
# iPix's screen files that enter the build. Named one by one: app/src also holds generated files,
# which the dockerignore keeps out of the build.
screens=()
while IFS= read -r path; do screens+=("$path"); done < <(sed -n 's/^!\(app\/src\/.*\)$/\1/p' Dockerfile.railway.dockerignore)
reviewed_status="$(git status --porcelain --untracked-files=all --ignored -- config/ipix Dockerfile.railway Dockerfile.railway.dockerignore config/openbot-runtime.json backend-images.env scripts/check-ipix-railway-image.sh scripts/generate-app-config.ts ${screens[@]+"${screens[@]}"})"
if [[ -n "$reviewed_status" ]]; then
    echo "Build inputs differ from reviewed revision" >&2
    exit 1
fi
# The hosted pin must be reviewed when the checkout upgrades its backend.
if [[ -f config/openbot-runtime.json ]]; then
    expected_tag="$(jq -er .version config/openbot-runtime.json)"
    identity_mode="$(jq -er 'if has("releaseIdentityMode") then .releaseIdentityMode else "baked" end' config/openbot-runtime.json)"
    case "$identity_mode" in
        baked) expected_commit="$(jq -er .imageBuildCommit config/openbot-runtime.json)" ;;
        manifest)
            jq -e 'has("imageBuildCommit") and .imageBuildCommit==null' config/openbot-runtime.json >/dev/null
            expected_commit="$(jq -er .releaseSourceCommit config/openbot-runtime.json)"
            ;;
        *) echo "Unsupported release identity mode" >&2; exit 1 ;;
    esac
    [[ "$expected_commit" =~ ^[0-9a-f]{40}$ ]]
    bash scripts/pull-image.sh "$(jq -er .image config/openbot-runtime.json)"
else
    expected_tag="$(sed -n 's/^OPENBOT_BACKEND_TAG=//p' backend-images.env)"
fi
test -n "$expected_tag"
test "$(sed -n 's/^# OpenBot \(v[^,]*\),.*/\1/p' Dockerfile.railway)" = "$expected_tag"
# Local opt-in for a workstation where Docker bridge egress is broken.
# Do not bake host networking into the Railway image or runtime.
case "${IPIX_LOCAL_BUILD_NETWORK:-default}" in
    default) build_network=default ;;
    host) build_network=host ;;
    *) echo "IPIX_LOCAL_BUILD_NETWORK must be default or host" >&2; exit 2 ;;
esac
docker build --network "$build_network" --build-arg "IPIX_REGISTRATION_URL=${IPIX_REGISTRATION_URL:-}" --file Dockerfile.railway --tag "$image" .
test "$(docker image inspect "$image" --format '{{json .Config.Entrypoint}}')" = '["/init"]'
if [[ -f config/openbot-runtime.json ]]; then
    # The signed vendor image and its branded derivative are distinct proofs.
    # A manifest adapter must not disguise a vendor image with baked metadata.
    vendor_image="$(jq -er .image config/openbot-runtime.json)"
    for checked_image in "$vendor_image" "$image"; do
        env_json="$(docker image inspect "$checked_image" --format '{{json .Config.Env}}')"
        neutral=false
        if [[ "$identity_mode" == manifest && "$checked_image" == "$vendor_image" ]]; then
            neutral=true
        fi
        jq -e --arg version "$expected_tag" --arg commit "$expected_commit" --argjson neutral "$neutral" '
          [.[]|select(startswith("OPENBOT_BUILD_VERSION="))] as $versions |
          [.[]|select(startswith("OPENBOT_BUILD_COMMIT="))] as $commits |
          (if $neutral then $versions==[] and $commits==[]
           else $versions==["OPENBOT_BUILD_VERSION="+$version] and
                $commits==["OPENBOT_BUILD_COMMIT="+$commit] end) and
          ([.[]|select(startswith("OPENBOT_BUILD_DISTRIBUTION_ID="))]==["OPENBOT_BUILD_DISTRIBUTION_ID=CopilotKit/OpenBot"]) and
          ([.[]|select(startswith("OPENBOT_BUILD_REPOSITORY="))]==["OPENBOT_BUILD_REPOSITORY=CopilotKit/OpenBot"]) and
          ([.[]|select(startswith("OPENBOT_BUILD_CHANNEL="))]==["OPENBOT_BUILD_CHANNEL=stable"])
        ' <<<"$env_json" >/dev/null
    done
fi
# Compare the entire reviewed package, not just the required YAML files.
expected_files="$(git ls-files -- config/ipix | LC_ALL=C sort)"
actual_files="$(docker run --rm --pull=never --network none --user apiuser --entrypoint /bin/sh "$image" -ec 'cd /app && find config/ipix -type f' | LC_ALL=C sort)"
if ! diff -u <(printf '%s\n' "$expected_files") <(printf '%s\n' "$actual_files"); then
    echo "FAIL: Tenant package files differ from Git" >&2
    exit 1
fi
echo "PASS: Complete tenant package verified"

# Preserve vendor init; verify its API service drops privileges before testing access.
docker run --rm --pull=never --network none --entrypoint /bin/sh "$image" -ec '
    grep -Fxq "exec s6-setuidgid apiuser /app/bin/openbot server" /etc/s6-overlay/s6-rc.d/api/run
    test "$(id -u apiuser)" != 0
'
docker run --rm --pull=never --network none --user apiuser --entrypoint /bin/sh "$image" -ec '
    test "$(id -u)" != 0
    test ! -w /app/config
    test ! -w /app/config/ipix
    test -x /app/bin/openbot
    test "$TENANT_PACKAGE_DIR" = /app/config/ipix
    test "$PORT" = 3001
    test "$SERVER_PORT" = 3001
    test -s /app/app/dist/index.html
    test -s /app/app/dist/artifact-print.html
    if grep -q __OPENBOT_WS_PORT__ /app/app/dist/index.html; then
        echo "Dev-only socket port in production HTML" >&2
        exit 1
    fi
    find /app/app/dist/assets -type f -name "*.js" -exec grep -lF iPix {} + | grep . >/dev/null
    # The iPix screen is in the build, beside the release screens.
    find /app/app/dist/assets -type f -name "*.js" -exec grep -lF ipix-brands/show_brand_profile {} + | grep . >/dev/null
    for name in brand agents channels model knowledge; do
        path="/app/config/ipix/$name.yaml"
        test -s "$path"
        test -r "$path"
        test ! -w "$path"
    done
    grep -q "name: Production Assistant" /app/config/ipix/agents.yaml
    grep -q "name: Brand Knowledge" /app/config/ipix/agents.yaml
    test ! -e /src
    test ! -e /app/.env
    test ! -e /app/config/ipix/.env
    echo "PASS: native runtime, production frontend, read-only fashion configuration"
'
