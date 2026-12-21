#!/usr/bin/env bash
# Read-only public smoke plus explicit internal release evidence from the exact deployment.
set -euo pipefail
cd "$(dirname "$0")/.."
usage() {
  echo "Usage: $0 [--environment production|staging] (--public-only | --internal-release-file /absolute/path/to/verified-container-release.json)" >&2
  exit 2
}
environment=production
if [[ "${1:-}" == --environment ]]; then
  [[ "$#" -ge 3 ]] || { echo "Error: --environment requires a value and a mode (--public-only or --internal-release-file)" >&2; usage; }
  environment="$2"
  shift 2
fi
case "$environment" in
  production) base=https://ipix-open-pilot-production.up.railway.app ;;
  staging) base=https://ipix-open-staging-staging.up.railway.app ;;
  *) usage ;;
esac
case "${1:-}" in
  --public-only) [[ "$#" == 1 ]] || usage; internal_file='' ;;
  --internal-release-file) [[ "$#" == 2 && -s "$2" ]] || usage; internal_file="$2" ;;
  *) usage ;;
esac
get() { curl --fail --silent --show-error --retry 5 --retry-all-errors --retry-connrefused --retry-max-time 120 --connect-timeout 10 --max-time 20 --proto '=https' "$base$1"; }
get /health | jq -e '.status == "ok"' >/dev/null
get /api/auth/get-session | jq -e '. == null' >/dev/null
status="$(curl --silent --show-error --retry 5 --retry-all-errors --retry-connrefused --retry-max-time 120 --connect-timeout 10 --max-time 20 --proto '=https' --output /dev/null --write-out '%{http_code}' "$base/api/v2/organizations/00000000-0000-0000-0000-000000000000/bots")"
test "$status" = 401
if [[ -z "$internal_file" ]]; then
  echo "PASS: $environment public health and anonymous denial ONLY. Runtime release identity NOT VERIFIED."
  exit 0
fi
if [[ -f config/openbot-runtime.json ]]; then
  version="$(jq -er .version config/openbot-runtime.json)"
else
  version="v$(jq -er .version package.json)"
fi
commit="$(bash scripts/verify-ipix-release-pin.sh --print-build-commit)"
jq -e --arg version "$version" --arg commit "$commit" '
  .version == $version and .commit == $commit and .channel == "stable" and
  .distributionId == "CopilotKit/OpenBot" and
  (.repository | ascii_downcase) == "copilotkit/openbot"
' "$internal_file" >/dev/null
echo "PASS: supplied internal release identity and public anonymous checks for $environment. Operator must bind the evidence to the exact Railway deployment; authenticated journeys remain separate."
