#!/usr/bin/env bash
# Fresh local-only replay. No reset, link, hosted credentials, or legacy replay.
set -euo pipefail
umask 077
[[ $# == 0 ]] || { echo "This smoke accepts no arguments (local only)." >&2; exit 1; }
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
[[ ! -e "$root/supabase/.temp/project-ref" ]] || { echo "Refusing linked repository." >&2; exit 1; }
[[ -z "$(find "$root/supabase/migrations" "$root/supabase/schemas" -type l -print)" ]] || { echo "Refusing symlinked schema inputs." >&2; exit 1; }
# Review every migration by adding its generated filename and SHA-256.
# Deployed migrations are immutable; an undeployed replacement needs review.
migration_checksums="$(cat <<'CHECKSUMS'
7231efe7fe0ea4e74653b5379eca44a48d1cffcdee03ccaf6bf80329b1d5c2e2  20261207093706_core_identity.sql
83b0f51ec5e24f6ebb83b4be7a62f4d6c923d621d25634b3eef25f60d923a918  20261207111057_core_shoot.sql
ebead4a6b0711850495a99de530a58c8197fa8b3ca8de87a724d764abaa53353  20261207135600_core_schema_quality.sql
040ae4bd6b4c5635d41be839d94b0cf9a67ce1baa9e48069d1cb2ec29f99bb46  20261207165000_seed_shot_type_references.sql
70aa71ff7de55ff761178de6b38b5ccd51ddddcda945fb014534c60b1fed6ebb  20261207180045_core_reference_media.sql
bf499e9ca97ebd557d35e2b3b37ee15f842697ef3c16842bf989dbe0529aa6d8  20261224170000_revoke_rls_auto_enable_execute.sql
93103013a9d5d94918f5bd56662a50179f5f3c188007c2d98c8ab35564257a13  20261224180000_bind_shoot_replay_to_saver.sql
a26ec52a1cdc1ee88018cf77656fd7e2e88ba04869efdd2b87d0996469b303f4  20261224224545_block_app_token_writes.sql
cfc20dc509eb5b9778245eb14e525bbf15b8abdee1ae2bca72794574c60dac1b  20261225012314_mcp_audience_hook.sql
b4710848da7cd680ca1f8bbee28cb8ff19f4d8bc6e7abae64f73c78b141f41a0  20261225014300_validate_itemized_shoot_budget.sql
2b9329fb3cdd3a8169f249f21231b76a236bd3fb7fa0757376121fac53765ab6  20261226231242_core_brand_intelligence.sql
368723248d1fc73d03cf3a0be3aeac9fc405245475eb808a0ec970771ac2dc4f  20261227002838_brand_stage_null_input.sql
e2bad34824aa73279978b24e33b8568aa33f8127210534b45c71dffaa4cd473c  20261227005511_submit_shoot_plan_proposal.sql
bbb101e0bbfe70389df6f76a004eba0f38576380ee2bc1b93c87c03ec2d9c7b3  20261230073841_talent_booking_foundation.sql
471b40b35ef7979d00f95d350a5849df2bc08c9b6d61cffafd8ebdb6d0f991ea  20261230114500_booking_groups.sql
4d13505742e3ccd4d025c3551976577a0e5d756233fb6c8dd09cb21e26f37b4f  20261230125233_booking_api.sql
c0ad7daf32962e7e5fd76132dc43a29198a34dc4990abd3abbf8b5fffa482318  20261230132545_booking_spaces.sql
1736a93226481da15afafb582ec1dfc7c75e9902b3641b8953cc61cfc6ebb355  20261230142303_booking_find_spaces.sql
e680bd932f08da5e80af865407bb88bb341dc7a23de41a9ab6c6742bc942d7f3  20261231190000_openbot_approvals.sql
CHECKSUMS
)"
mapfile -t migrations < <(awk '{print $2}' <<<"$migration_checksums")
[[ -z "$(find "$root/supabase/tests" -type l -print)" ]]
[[ -f "$root/supabase/database.types.ts" && ! -L "$root/supabase/database.types.ts" ]]
[[ -n "$(find "$root/supabase/schemas" -type f -name '*.sql' -print -quit)" ]]
expected_files="$(printf '%s\n' "${migrations[@]}")"
[[ "$(find "$root/supabase/migrations" -type f -name '*.sql' -printf '%P\n' | sort)" == "$expected_files" ]]
(
  cd "$root/supabase/migrations"
  sha256sum --strict -c <<<"$migration_checksums"
)
# Force local Docker socket and discard environment/config secrets.
# A private scratch HOME prevents inheriting hosted profiles.
scratch="$(mktemp -d)"
mkdir -p "$scratch/home" "$scratch/supabase/migrations" "$scratch/supabase/schemas"
for migration in "${migrations[@]}"; do
  cp "$root/supabase/migrations/$migration" "$scratch/supabase/migrations/"
done
cp -R "$root/supabase/schemas/." "$scratch/supabase/schemas/"
project="ipixcore$(basename "$scratch" | tr -cd '[:alnum:]' | tr '[:upper:]' '[:lower:]' | tail -c 12)"
network="$project-loopback"
docker_local() { env -i PATH="$PATH" HOME="$scratch/home" DOCKER_HOST=unix:///var/run/docker.sock docker "$@"; }
cli() { env -i PATH="$PATH" HOME="$scratch/home" DOCKER_HOST=unix:///var/run/docker.sock supabase --workdir "$scratch" "$@"; }
network_id=""
cleanup_allowed=false
cleanup() {
  # The exit status is handed in by the trap (errexit-safe: never read as `$?` here).
  local code=$1
  trap - EXIT
  if [[ "$cleanup_allowed" == true ]]; then
    # The consent service: only this run's own container and image.
    docker_local rm -f "$project-consent" "$project-approvals" >/dev/null 2>&1 || true
    docker_local image rm "$project-consent" >/dev/null 2>&1 || true
    # Only this unique, preflight-empty disposable project.
    if ! cli stop --project-id "$project" --no-backup >"$scratch/stop.log" 2>&1; then
      code=1
    fi
    if ! remaining="$(docker_local ps -a --filter "label=com.supabase.cli.project=$project" --format '{{.Names}}')" || [[ -n "$remaining" ]]; then
      code=1
    fi
    if ! remaining="$(docker_local volume ls --filter "label=com.supabase.cli.project=$project" --format '{{.Name}}')" || [[ -n "$remaining" ]]; then
      code=1
    fi
  fi
  if [[ -n "$network_id" ]]; then
    # Delete by the exact network ID returned by this invocation's create.
    if ! networks="$(docker_local network ls --no-trunc --format '{{.ID}}')"; then
      code=1
    elif grep -Fxq "$network_id" <<<"$networks"; then
      docker_local network rm "$network_id" >/dev/null 2>&1 || code=1
    fi
  fi
  if [[ "$code" != 0 ]]; then
    echo "Smoke failed; private logs retained in $scratch." >&2
  else
    # Only the freshly allocated private scratch directory.
    if ! rm -r -- "$scratch"; then code=1; fi
    if [[ "$code" == 0 ]]; then echo "Smoke passed; disposable resources removed."; fi
  fi
  exit "$code"
}
trap 'cleanup $?' EXIT
[[ "$(cli --version 2>/dev/null)" == 3.8.0 ]] || { echo "Supabase CLI 3.8.0 required." >&2; exit 1; }
[[ -S /var/run/docker.sock ]] || { echo "Local Docker socket required." >&2; exit 1; }
existing="$(docker_local ps -a --filter "label=com.supabase.cli.project=$project" --format '{{.Names}}')"
[[ -z "$existing" ]] || { echo "Refusing to start: existing container found for project $project." >&2; exit 1; }
existing="$(docker_local network ls --filter "name=^$network$" --format '{{.Name}}')"
[[ -z "$existing" ]] || { echo "Refusing to start: existing network found: $network." >&2; exit 1; }
existing="$(docker_local volume ls --filter "label=com.supabase.cli.project=$project" --format '{{.Name}}')"
[[ -z "$existing" ]] || { echo "Refusing to start: existing volume found for project $project." >&2; exit 1; }
listeners="$(ss -ltnH)" || { echo "Cannot inspect local ports." >&2; exit 1; }
if awk '{print $4}' <<<"$listeners" | grep -E ':(59320|59321|59322|59323|59324|59327|59329|59330)$' >/dev/null; then
  echo "Local smoke ports occupied." >&2; exit 1
fi
# Copy the tracked, local config only. Do not copy .env, profiles, link markers or data.
python3 -I - "$root/supabase/config.toml" "$scratch/supabase/config.toml" "$project" <<'PY'
import sys, tomllib
from pathlib import Path
src, dst, project = sys.argv[1:]
s = Path(src).read_text()
c = tomllib.loads(s)
assert c["project_id"] == "ipixcore"
assert c["db"]["major_version"] == 17 and c["db"]["port"] == 56322
assert c["api"]["port"] == 56321 and c["api"]["auto_expose_new_tables"] is False
assert c["api"]["schemas"] == ["public", "graphql_public"]
assert c["db"]["migrations"]["enabled"] and not c["db"]["seed"]["enabled"]
assert not c.get("remotes")
assert c["auth"]["site_url"] == "http://127.0.0.1:3010"
assert c["auth"]["additional_redirect_urls"] == ["http://127.0.0.1:3010", "http://localhost:3010"]
s = s.replace('project_id = "ipixcore"', f'project_id = "{project}"', 1)
# Remap only explicitly reviewed port assignments; reject new port keys.
import re
ports = {("api", "port"): 56321, ("db", "port"): 56322,
         ("db", "shadow_port"): 56320, ("db.pooler", "port"): 56329,
         ("studio", "port"): 56323, ("local_smtp", "port"): 56324,
         ("analytics", "port"): 56327}
def port_keys(tree, prefix=""):
    for key, value in tree.items():
        if isinstance(value, dict):
            yield from port_keys(value, f"{prefix}.{key}" if prefix else key)
        elif key == "port" or key.endswith("_port"):
            yield (prefix, key), value
assert dict(port_keys(c)) == {**ports, ("edge_runtime", "inspector_port"): 8083}
section = ""
seen = set()
lines = []
for line in s.splitlines(keepends=True):
    header = re.fullmatch(r"\[([^\]]+)\]\s*", line)
    if header:
        section = header[1]
    match = re.fullmatch(r"(\s*)([a-z_]+)(\s*=\s*)(\d+)([^\n]*)(\n?)", line)
    if match and (section, match[2]) in ports:
        key = (section, match[2])
        assert int(match[4]) == ports[key] and key not in seen
        seen.add(key)
        line = match[1] + match[2] + match[3] + str(ports[key] + 3000) + match[5] + match[6]
    lines.append(line)
assert seen == set(ports)
s = "".join(lines)
assert dict(port_keys(tomllib.loads(s))) == {**{key: value + 3000 for key, value in ports.items()}, ("edge_runtime", "inspector_port"): 8083}
assert not any("5632" in line.split("#", 1)[0] for line in s.splitlines())
# The brand MCP test needs what the hosted project has: asymmetric tokens, the OAuth
# server, the audience hook and Edge Runtime. Scratch config only.
import base64, json, subprocess
pem = Path(dst).with_name("signing_key.pem")
subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", str(pem)], check=True)
der = subprocess.check_output(["openssl", "ec", "-in", str(pem), "-outform", "DER"], stderr=subprocess.DEVNULL)
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
Path(dst).with_name("signing_keys.json").write_text(json.dumps([{
    "kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": "local-smoke", "key_ops": ["sign", "verify"],
    "d": b64(der[7:39]), "x": b64(der[-64:-32]), "y": b64(der[-32:])}]))
def swap(old, new):
    global s
    assert s.count(old) == 1, f"config.toml changed near {old!r}"
    s = s.replace(old, new)
swap('# signing_keys_path = "./signing_keys.json"', 'signing_keys_path = "./signing_keys.json"')
swap('[auth.oauth_server]\n# Enable OAuth server functionality\nenabled = false', '[auth.oauth_server]\nenabled = true')
swap('allow_dynamic_registration = false', 'allow_dynamic_registration = true')
swap('[edge_runtime]\nenabled = false', '[edge_runtime]\nenabled = true')
url = "http://127.0.0.1:59321"
s += f'''
[auth.hook.custom_access_token]
enabled = true
uri = "pg-functions://postgres/ipix_private/mcp_audience_hook"
[edge_runtime.secrets]
MCP_RESOURCE_URL = "{url}/functions/v1/mcp"
MCP_AUTH_ISSUER = "{url}/auth/v1"
'''
Path(dst).write_text(s)
PY
cp -R "$root/supabase/functions" "$scratch/supabase/"
# The brand MCP's drafting tool imports the Planner's rules from here.
mkdir -p "$scratch/agent-mastra/src/mastra"
cp -R "$root/agent-mastra/src/mastra/ipix" "$scratch/agent-mastra/src/mastra/"
# On workstations with exhausted Docker default pools, an explicit private
# subnet may be selected without pruning or modifying any unrelated network.
network_args=()
if [[ -n "${IPIX_SMOKE_SUBNET:-}" ]]; then
  env -i PATH="$PATH" HOME="$scratch/home" DOCKER_HOST=unix:///var/run/docker.sock python3 -I - "$IPIX_SMOKE_SUBNET" <<'PYNET'
import ipaddress
import json
import subprocess
import sys

candidate = ipaddress.IPv4Network(sys.argv[1], strict=True)
assert candidate.subnet_of(ipaddress.IPv4Network("10.0.0.0/8"))
assert 24 <= candidate.prefixlen <= 28
ids = subprocess.check_output(["docker", "network", "ls", "-q"], text=True).split()
networks = json.loads(subprocess.check_output(["docker", "network", "inspect", *ids])) if ids else []
occupied = [ipaddress.ip_network(config["Subnet"], strict=False)
            for network in networks for config in network["IPAM"].get("Config") or []
            if config.get("Subnet")]
routes = json.loads(subprocess.check_output(["ip", "-j", "-4", "route", "show", "table", "all"]))
occupied.extend(ipaddress.ip_network(route["dst"], strict=False)
                for route in routes if route.get("dst") not in (None, "default"))
assert not any(candidate.overlaps(net) for net in occupied if net.version == 4), "Overlapping local subnet"
PYNET
  network_args=(--subnet "$IPIX_SMOKE_SUBNET")
fi
network_id="$(docker_local network create "${network_args[@]}" -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 "$network")"
[[ "$(docker_local network inspect "$network" --format '{{index .Options "com.docker.network.bridge.host_binding_ipv4"}}')" == 127.0.0.1 ]]
cleanup_allowed=true
# Compare declarative state against migration history in temporary shadow DBs.
# --network-id places those containers on our owned loopback network; no running
# application stack is required. The explicit network also avoids exhausted default pools.
# Preserve the migration inventory check: fail if generation adds any migration.
cli --network-id "$network" db schema declarative sync --no-apply --strict-coverage --no-cache -f unexpected_schema_drift >"$scratch/declarative.log" 2>&1
[[ "$(find "$scratch/supabase/migrations" -type f -name '*.sql' -printf '%P\n' | sort)" == "$expected_files" ]] || { echo "Declarative schema drift detected." >&2; exit 1; }
grep -Fq 'No schema changes found' "$scratch/declarative.log"
echo "PASS: strict pg-delta declarative migration parity."
cli start --network-id "$network" -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,logflare,vector,supavisor >"$scratch/start.log" 2>&1
# Actual container bindings matter; a network setting alone is not proof.
for svc in db kong auth rest edge_runtime; do
  name="supabase_${svc}_$project"
  [[ "$(docker_local inspect "$name" --format '{{index .Config.Labels "com.supabase.cli.workdir"}}')" == "$scratch" ]]
  [[ "$(docker_local inspect "$name" --format '{{index .Config.Labels "com.supabase.cli.project"}}')" == "$project" ]]
  [[ "$(docker_local inspect "$name" --format '{{.State.Running}}')" == true ]]
  # Dollar signs belong to Docker Go templates, not Bash variables.
  ports="$(docker_local inspect "$name" --format "{{range \$port, \$bindings := .NetworkSettings.Ports}}{{range \$bindings}}{{printf \"%s %s %s\\n\" \$port .HostIp .HostPort}}{{end}}{{end}}")"
  case "$svc" in
    db) [[ "$ports" == '5432/tcp 127.0.0.1 59322' ]] ;;
    kong) [[ "$ports" == '8000/tcp 127.0.0.1 59321' ]] ;;
    *) [[ -z "$ports" ]] ;;
  esac
done
[[ ! -e "$scratch/supabase/.temp/project-ref" ]]
local_psql() {
  docker_local exec "supabase_db_$project" psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "$1"
}
# Enforce the approved exact inventory, including schema names; never ignore extras.
expected_tables="$(printf '%s\n' \
  ipix_private.mcp_oauth_clients ipix_private.openbot_approvals public.brands public.org_members public.organizations public.profiles public.brand_intake_drafts public.brand_profile_approvals public.brand_scores \
  shoot.shoot_deliverables shoot.shoot_plan_approvals shoot.shoots \
  shoot.shot_deliverable_links shoot.shot_list shoot.shot_type_references shoot.shot_type_reference_media \
  talent.talent_profiles talent.source_consents \
  booking.groups booking.resources booking.availability_rules booking.availability_exceptions booking.requirements booking.shortlist_entries booking.requests booking.request_revisions booking.reservations booking.events | LC_ALL=C sort)"
tables="$(local_psql "select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','shoot','ipix_private','planner','talent','booking');" | LC_ALL=C sort)"
if [[ "$tables" != "$expected_tables" ]]; then
  echo "Unexpected business table inventory (expected vs actual):" >&2
  diff -u <(printf '%s\n' "$expected_tables") <(printf '%s\n' "$tables") >&2 || true
  exit 1
fi
ledger="$(local_psql "select string_agg(version,',' order by version) from supabase_migrations.schema_migrations;")"
versions=()
for migration in "${migrations[@]}"; do versions+=("${migration%%_*}"); done
expected_ledger="$(IFS=,; echo "${versions[*]}")"
[[ "$ledger" == "$expected_ledger" ]]
# Execute the negative ledger check inside a transaction; no synthetic row persists.
ledger_sql="do \$\$ begin if (select array_agg(version order by version) from supabase_migrations.schema_migrations) is distinct from string_to_array('$expected_ledger', ',') then raise exception 'Unexpected migration ledger.'; end if; end \$\$;"
local_psql "$ledger_sql"
if local_psql "begin; insert into supabase_migrations.schema_migrations(version) values ('20990101000000'); $ledger_sql rollback;" >"$scratch/ledger-negative.log" 2>&1; then
  echo "Unexpected migration ledger accepted." >&2; exit 1
fi
grep -Fq 'ERROR:  Unexpected migration ledger.' "$scratch/ledger-negative.log"
local_psql "$ledger_sql"
# Replay the exact reviewed data-only migration; row identities and contents must not change.
seed_file="$root/supabase/migrations/20261207165000_seed_shot_type_references.sql"
seed_snapshot_sql="select md5(jsonb_agg(to_jsonb(r) order by r.reference_key collate \"C\")::text) from shoot.shot_type_references r;"
[[ "$(local_psql 'select count(*) from shoot.shot_type_references;')" == 49 ]]
seed_before="$(local_psql "$seed_snapshot_sql")"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction <"$seed_file"
[[ "$(local_psql "$seed_snapshot_sql")" == "$seed_before" ]]
# Each invalid catalog must independently fail and restore the entire snapshot.
if { printf "%s\n" "update shoot.shot_type_references set description='test-only conflict' where reference_key='clothing_model_full_body_front';"; cat "$seed_file"; } | docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction >"$scratch/seed-conflict.log" 2>&1; then
  echo "Unexpected conflicting reference catalog accepted." >&2; exit 1
fi
grep -Fq 'ERROR:  Photography reference seed differs from reviewed catalog' "$scratch/seed-conflict.log"
[[ "$(local_psql "$seed_snapshot_sql")" == "$seed_before" ]]
echo "PASS: conflicting reference content independently rejected and rolled back."
if { printf "%s\n" "insert into shoot.shot_type_references (reference_key,category,subcategory,angle,description,channel_fit,model_type,background,tags) select 'qa_unexpected_reference_key',category,subcategory,angle,description,channel_fit,model_type,background,tags from shoot.shot_type_references where reference_key='clothing_model_full_body_front';"; cat "$seed_file"; } | docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction >"$scratch/seed-extra-key.log" 2>&1; then
  echo "Unexpected extra reference key accepted." >&2; exit 1
fi
grep -Fq 'ERROR:  Photography reference seed differs from reviewed catalog' "$scratch/seed-extra-key.log"
[[ "$(local_psql "$seed_snapshot_sql")" == "$seed_before" ]]
echo "PASS: unexpected extra reference key independently rejected and rolled back."
echo "PASS: 49 reference rows, repeat stable, both independent negative cases rolled back."
# Prove the actual migration revokes inherited grants, even when defaults
# differ from the shadow database. Only the empty disposable table is recreated,
# inside a transaction that always rolls back.
[[ "$(local_psql 'select count(*) from shoot.shot_type_reference_media;')" == 0 ]]
{
  cat "$root/supabase/tests/reference_media_acl_setup.sql"
  cat "$root/supabase/migrations/20261207180045_core_reference_media.sql"
  cat "$root/supabase/tests/reference_media_acl_assert.sql"
} | docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -f -
echo "PASS: migration removes permissive default table and function grants."
{
  cat "$root/supabase/tests/rls_auto_enable_setup.sql"
  cat "$root/supabase/migrations/20261224170000_revoke_rls_auto_enable_execute.sql"
  cat "$root/supabase/tests/rls_auto_enable_assert.sql"
} | docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -f -
echo "PASS: rls_auto_enable is not executable by API roles and still enables RLS."
python3 -I "$root/supabase/tests/reference_media_import_test.py"
# Use the same offline import renderer with synthetic metadata in CI.
[[ "$(local_psql 'select count(*) from shoot.shot_type_reference_media;')" == 0 ]]
python3 -I "$root/scripts/ipix-reference-media-import.py" "$root/supabase/tests/fixtures/reference_media.json" >"$scratch/reference-media.sql"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction -f - <"$scratch/reference-media.sql"
[[ "$(local_psql 'select count(*) from shoot.shot_type_reference_media;')" == 16 ]]
media_snapshot_sql="select md5(jsonb_agg(to_jsonb(m) order by m.reference_id)::text) from shoot.shot_type_reference_media m;"
media_before="$(local_psql "$media_snapshot_sql")"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction -f - <"$scratch/reference-media.sql"
[[ "$(local_psql "$media_snapshot_sql")" == "$media_before" ]]
if { printf "%s\n" "update shoot.shot_type_reference_media set version=version+1;"; cat "$scratch/reference-media.sql"; } | docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction -f - >"$scratch/reference-media-conflict.log" 2>&1; then
  echo "Unexpected conflicting media metadata accepted." >&2; exit 1
fi
grep -Fq 'ERROR:  Reference media import differs from reviewed catalog' "$scratch/reference-media-conflict.log"
[[ "$(local_psql "$media_snapshot_sql")" == "$media_before" ]]
echo "PASS: 16 media links, exact retry, changed version rejected atomically."

docker_local exec -i "supabase_db_$project" psql -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/identity.sql"
# Status contains local-only credentials; never print it and keep it in private scratch.
cli status -o json >"$scratch/status.json" 2>"$scratch/status.log"
python3 -I "$root/supabase/tests/identity_http.py" "$scratch/status.json" setup "$scratch/identity-session.json"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/identity_membership_fixture.sql"
python3 -I "$root/supabase/tests/identity_http.py" "$scratch/status.json" verify "$scratch/identity-session.json"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/identity_claim_email.sql"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/app_token.sql"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/mcp_oauth.sql"
docker_local exec -i "supabase_db_$project" psql -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/identity.sql"
python3 -I "$root/supabase/tests/brand_intelligence_fixture.py" | docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1
local_psql "select jsonb_object_agg(workflow_run_id,jsonb_build_object('brand_id',brand_id,'revision',revision,'hash',draft_hash)) from public.brand_intake_drafts where workflow_run_id like 'brand-qa-%';" >"$scratch/brand-fixtures.json"
python3 -I "$root/supabase/tests/identity_http.py" "$scratch/status.json" brand "$scratch/identity-session.json" "$scratch/brand-fixtures.json"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/brand_intelligence_finalized.sql"
echo "PASS: superseded same/cross-run and finalized stage replays rejected."
[[ "$(local_psql 'select count(*) from public.brand_intake_drafts;')" == 4 ]]
[[ "$(local_psql 'select count(*) from public.brand_profile_approvals;')" == 2 ]]
[[ "$(local_psql 'select count(*) from public.brand_scores;')" == 5 ]]
echo "PASS: four synthetic revisions, two final decisions, five approved score rows."
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/shoot.sql"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/shoot_http_fixture.sql"
local_psql "select jsonb_object_agg(workflow_run_id,jsonb_build_object('id',id,'revision',revision,'plan_hash',plan_hash)) from shoot.shoot_plan_approvals where workflow_run_id like 'http-%';" >"$scratch/shoot-fixtures.json"
python3 -I "$root/supabase/tests/identity_http.py" "$scratch/status.json" shoot "$scratch/identity-session.json" "$scratch/shoot-fixtures.json"
[[ "$(local_psql 'select count(*) from shoot.shoots;')" == 2 ]]
[[ "$(local_psql 'select count(*) from shoot.shot_list;')" == 48 ]]
[[ "$(local_psql 'select count(*) from shoot.shot_deliverable_links;')" == 48 ]]
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/booking.sql"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/booking_functions.sql"
# Rehearse the upgrade of a populated talent foundation in one transaction that always rolls back.
{
  printf '%s\n' 'begin; drop schema booking, talent cascade;'
  cat "$root/supabase/migrations/20261230073841_talent_booking_foundation.sql"
  cat "$root/supabase/tests/booking_upgrade_before.sql"
  grep -vxE 'begin;|commit;' "$root/supabase/migrations/20261230114500_booking_groups.sql"
  cat "$root/supabase/tests/booking_upgrade_after.sql"
  printf '%s\n' 'rollback;'
} | docker_local exec -i "supabase_db_$project" psql -X -q -U postgres -d postgres -v ON_ERROR_STOP=1 -f -
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/booking_http_fixture.sql"
local_psql "create table booking.smoke_identity (project text not null); insert into booking.smoke_identity values ('$project');" >/dev/null
env -i PATH="$PATH" HOME="$scratch/home" bun --no-env-file "$root/supabase/tests/booking_concurrency.ts" "$project" "$scratch/status.json"
local_psql "drop table booking.smoke_identity;" >/dev/null
local_psql "select jsonb_build_object('shoot',s.id) from shoot.shoots s join public.brands b on b.id=s.brand_id join public.org_members m on m.org_id=b.org_id join auth.users u on u.id=m.user_id where u.email='ipi1516-owner-b@example.com';" >"$scratch/booking-fixture.json"
python3 -I "$root/supabase/tests/identity_http.py" "$scratch/status.json" booking "$scratch/identity-session.json" "$scratch/booking-fixture.json"
cli db lint --schema public,ipix_private,shoot,talent,booking --level warning --fail-on warning
cli db advisors --type security --level warn --fail-on error
cli gen types --schema public 2>"$scratch/types.log" | python3 -I "$root/supabase/tests/normalize_types.py" >"$scratch/database.types.ts"
cmp "$scratch/database.types.ts" "$root/supabase/database.types.ts"
local_psql "insert into ipix_private.mcp_oauth_clients values ('http://127.0.0.1:3010/mcp-callback','http://127.0.0.1:59321/functions/v1/mcp');" >/dev/null
python3 -I "$root/supabase/tests/mcp_http.py" "$scratch/status.json" "$scratch/supabase/signing_key.pem"
# The consent service's own image on this stack: first with sending for review off, then on.
publishable_key="$(python3 -I -c 'import json,sys; s=json.load(open(sys.argv[1])); print(s["PUBLISHABLE_KEY"])' "$scratch/status.json")"
docker_local build -q -f "$root/services/ipix-consent/Dockerfile" -t "$project-consent" "$root" >"$scratch/consent-build.log" 2>&1 || { tail -n 20 "$scratch/consent-build.log" >&2; exit 1; }
docker_local run --rm "$project-consent" bun test ./services/ipix-consent/shoot-plans.check.ts >"$scratch/consent-check.log" 2>&1 || { tail -n 30 "$scratch/consent-check.log" >&2; exit 1; }
consent() {
  docker_local rm -f "$project-consent" >/dev/null 2>&1 || true
  docker_local run -d --name "$project-consent" --network host -e HOST=127.0.0.1 -e PORT=59330 \
    -e SUPABASE_URL=http://127.0.0.1:59321 -e SUPABASE_PUBLISHABLE_KEY="$publishable_key" \
    -e CONSENT_REDIRECT_ORIGINS=http://127.0.0.1:3010 "$@" "$project-consent" >/dev/null
  curl -fsS --retry 30 --retry-connrefused --retry-delay 1 http://127.0.0.1:59330/oauth/login >"$scratch/consent-page.html" 2>/dev/null
  grep -Fq '/consent.js' "$scratch/consent-page.html"
}
consent
[[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Origin: http://127.0.0.1:59330' http://127.0.0.1:59330/oauth/brand-intake)" == 404 ]]
[[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Origin: http://127.0.0.1:3010' http://127.0.0.1:59330/oauth/shoot-plans)" == 404 ]]
[[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:59330/oauth/review)" == 404 ]]
[[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:59330/oauth/plan)" == 404 ]]
[[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:59330/oauth/booking)" == 404 ]]
signing_key="$(openssl rand -hex 32)"
# A stand-in for OpenBot's own database, with the real setup file run on it (IPI-1611).
openbot_psql() { docker_local exec -i "supabase_db_$project" psql -h 127.0.0.1 -X -q -U supabase_admin -v ON_ERROR_STOP=1 "$@"; }
openbot_psql -d postgres -c 'create database openbot'
openbot_psql -d openbot <"$root/supabase/tests/openbot_fixture.sql"
# Twice: it has to be safe to run again after an OpenBot upgrade.
openbot_psql -d openbot <"$root/services/ipix-consent/openbot-approvals.sql"
openbot_psql -d openbot <"$root/services/ipix-consent/openbot-approvals.sql"
openbot_psql -d openbot -c "alter role ipix_approval_reader password '$signing_key'"
openbot_login="postgres://ipix_approval_reader:$signing_key"
consent -e OPENBOT_APPROVALS_DATABASE_URL="$openbot_login@127.0.0.1:59322/openbot" -e OPENBOT_APPROVALS_KEY="$signing_key" -e BRAND_INTAKE_ALLOWED_ORIGINS=http://127.0.0.1:59330 -e SHOOT_ACTION_ALLOWED_ORIGINS=http://127.0.0.1:59330 -e SHOOT_PLAN_SIGNING_KEY="$signing_key" -e BOOKING_PAGES=true
[[ "$(curl -fsS http://127.0.0.1:59330/oauth/review)" == *'/consent.js'* ]]
[[ "$(curl -fsS http://127.0.0.1:59330/oauth/plan)" == *'/consent.js'* ]]
for page in booking booking/review studios; do
  [[ "$(curl -fsS "http://127.0.0.1:59330/oauth/$page")" == *'/consent.js'* ]]
done
python3 -I "$root/supabase/tests/mcp_http.py" "$scratch/status.json" "$scratch/supabase/signing_key.pem" "supabase_db_$project" brand-intake
# Everything above ran with the drafting tool off. Serve the same function again with it on.
printf 'MCP_DRAFT_SHOOT_PLAN=true\nMCP_BOOKING_FORM_URL=http://127.0.0.1:59330/oauth/booking\n' >"$scratch/draft.env"
# The function runs in a container, so it reaches the same service over this run's own network.
docker_local run -d --name "$project-approvals" --network "$network" -e SUPABASE_URL=http://127.0.0.1:59321 \
  -e SUPABASE_PUBLISHABLE_KEY="$publishable_key" -e CONSENT_REDIRECT_ORIGINS=http://127.0.0.1:3010 \
  -e OPENBOT_APPROVALS_DATABASE_URL="$openbot_login@supabase_db_$project:5432/openbot" \
  -e OPENBOT_APPROVALS_KEY="$signing_key" "$project-consent" >/dev/null
printf 'MCP_OPENBOT_APP_ID=ipix-brands\nMCP_OPENBOT_APPROVALS_URL=http://%s:4175/internal/openbot-approvals\nMCP_OPENBOT_APPROVALS_KEY=%s\nMCP_OPENBOT_SIGNING_KEY=%s\n' \
  "$project-approvals" "$signing_key" "$signing_key" >>"$scratch/draft.env"
cli functions serve --network-id "$network" --env-file "$scratch/draft.env" >"$scratch/serve.log" 2>&1 &
serve_pid=$!
draft_code=0
python3 -I "$root/supabase/tests/mcp_http.py" "$scratch/status.json" "$scratch/supabase/signing_key.pem" "supabase_db_$project" "$signing_key" || draft_code=$?
# The command itself, not the shell around it: left running, it takes the next one's container down.
pkill -P "$serve_pid" 2>/dev/null || true
wait "$serve_pid" 2>/dev/null || true
[[ "$draft_code" == 0 ]] || { tail -n 20 "$scratch/serve.log" >&2; docker_local logs --tail 20 "$project-consent" >&2; exit 1; }
# Once more without the approval settings, as it is until saving is switched on.
sed '/^MCP_OPENBOT_/d' "$scratch/draft.env" >"$scratch/saving-off.env"
cli functions serve --network-id "$network" --env-file "$scratch/saving-off.env" >"$scratch/serve-off.log" 2>&1 &
serve_pid=$!
draft_code=0
python3 -I "$root/supabase/tests/mcp_http.py" "$scratch/status.json" "$scratch/supabase/signing_key.pem" saving-off || draft_code=$?
pkill -P "$serve_pid" 2>/dev/null || true
wait "$serve_pid" 2>/dev/null || true
[[ "$draft_code" == 0 ]] || { tail -n 20 "$scratch/serve-off.log" >&2; exit 1; }
echo "PASS: five local services, loopback only, the exact business tables, exact migration ledger, strict declarative parity, lint and generated types."
