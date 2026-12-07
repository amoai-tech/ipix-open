#!/usr/bin/env bash
# Build and inspect the actual image, without starting the API or requiring secrets.
set -euo pipefail
cd "$(dirname "$0")/.."
image=ipix-railway-check:local
# The hosted pin must be reviewed when the checkout upgrades its backend.
if [[ -f config/openbot-runtime.json ]]; then
    expected_tag="$(jq -er .version config/openbot-runtime.json)"
    expected_commit="$(jq -er .imageBuildCommit config/openbot-runtime.json)"
    docker pull "$(jq -er .image config/openbot-runtime.json)"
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
docker build --network "$build_network" --file Dockerfile.railway --tag "$image" .
test "$(docker image inspect "$image" --format '{{json .Config.Entrypoint}}')" = '["/init"]'
if [[ -f config/openbot-runtime.json ]]; then
    # Check original baked metadata as well as the final image; no runtime overrides.
    vendor_image="$(jq -er .image config/openbot-runtime.json)"
    for checked_image in "$vendor_image" "$image"; do
        env_json="$(docker image inspect "$checked_image" --format '{{json .Config.Env}}')"
        jq -e --arg version "$expected_tag" --arg commit "$expected_commit" '
          index("OPENBOT_BUILD_VERSION=" + $version) != null and
          index("OPENBOT_BUILD_COMMIT=" + $commit) != null and
          index("OPENBOT_BUILD_DISTRIBUTION_ID=CopilotKit/OpenBot") != null and
          index("OPENBOT_BUILD_REPOSITORY=CopilotKit/OpenBot") != null and
          index("OPENBOT_BUILD_CHANNEL=stable") != null
        ' <<<"$env_json" >/dev/null
    done
fi
docker run --rm --network none --user apiuser --entrypoint /bin/sh "$image" -ec '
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
    grep -q iPix /app/app/dist/assets/application-config-*.js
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
