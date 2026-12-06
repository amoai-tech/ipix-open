#!/usr/bin/env bash
# Read-only public smoke; not authenticated, deployment or database certification.
set -euo pipefail
cd "$(dirname "$0")/.."
base=https://ipix-open-pilot-production.up.railway.app
version="v$(jq -er .version package.json)"
commit="$(bash scripts/verify-ipix-release-pin.sh --print-build-commit)"
get() { curl --fail --silent --show-error --max-time 20 --proto '=https' "$base$1"; }
get /health | jq -e '.status == "ok"' >/dev/null
get /release | jq -e --arg version "$version" --arg commit "$commit" '
  .version == $version and .commit == $commit and .channel == "stable" and
  (.repository | ascii_downcase) == "copilotkit/openbot"' >/dev/null
get /api/auth/get-session | jq -e '. == null' >/dev/null
status="$(curl --silent --show-error --max-time 20 --proto '=https' --output /dev/null --write-out '%{http_code}' "$base/api/v2/organizations/00000000-0000-0000-0000-000000000000/bots")"
test "$status" = 401
printf 'PASS: live attested vendor build identity and anonymous access checks. Verify Railway fork SHA and authenticated workflows separately.\n'
