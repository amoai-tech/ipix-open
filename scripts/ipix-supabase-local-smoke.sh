#!/usr/bin/env bash
# Fresh local-only replay. No reset, link, hosted credentials, or legacy replay.
set -euo pipefail
umask 077
[[ $# == 0 ]] || { echo "This smoke accepts no arguments (local only)." >&2; exit 1; }
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
[[ ! -e "$root/supabase/.temp/project-ref" ]] || { echo "Refusing linked repository." >&2; exit 1; }
[[ -z "$(find "$root/supabase/migrations" "$root/supabase/schemas" -type l -print)" ]] || { echo "Refusing symlinked schema inputs." >&2; exit 1; }
# First package is deliberately dependency-closed. Extend with the next
# package's exact migration and tests, never silently skip new SQL.
migration=20261207093706_core_identity.sql
shoot_migration=20261207111057_core_shoot.sql
[[ -z "$(find "$root/supabase/tests" -type l -print)" ]]
[[ -f "$root/supabase/database.types.ts" && ! -L "$root/supabase/database.types.ts" ]]
[[ "$(find "$root/supabase/schemas" -name '*.sql' -printf '%f\n' | sort)" == $'01_identity.sql\n02_identity_functions.sql\n03_identity_security.sql\n04_shoot.sql\n05_shoot_functions.sql\n06_shoot_security.sql' ]]
[[ "$(find "$root/supabase/migrations" -name '*.sql' -printf '%f\n' | sort)" == "$migration"$'\n'"$shoot_migration" ]]
cat "$root"/supabase/schemas/0[123]_identity*.sql | cmp - "$root/supabase/migrations/$migration"
cat "$root"/supabase/schemas/0[456]_shoot*.sql | cmp - "$root/supabase/migrations/$shoot_migration"
# Force local Docker socket and discard environment/config secrets.
# A private scratch HOME prevents inheriting hosted profiles.
scratch="$(mktemp -d)"
mkdir -p "$scratch/home" "$scratch/supabase/migrations" "$scratch/supabase/schemas"
cp "$root/supabase/migrations/$migration" "$root/supabase/migrations/$shoot_migration" "$scratch/supabase/migrations/"
project="ipixcore$(basename "$scratch" | tr -cd '[:alnum:]' | tr '[:upper:]' '[:lower:]' | tail -c 12)"
network="$project-loopback"
docker_local() { env -i PATH="$PATH" HOME="$scratch/home" DOCKER_HOST=unix:///var/run/docker.sock docker "$@"; }
cli() { env -i PATH="$PATH" HOME="$scratch/home" DOCKER_HOST=unix:///var/run/docker.sock supabase --workdir "$scratch" "$@"; }
network_id=""
cleanup_allowed=false
cleanup() {
  local code=$?
  trap - EXIT
  if [[ "$cleanup_allowed" == true ]]; then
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
trap cleanup EXIT
[[ "$(cli --version 2>/dev/null)" == 3.2.0 ]] || { echo "Supabase CLI 3.2.0 required." >&2; exit 1; }
[[ -S /var/run/docker.sock ]] || { echo "Local Docker socket required." >&2; exit 1; }
existing="$(docker_local ps -a --filter "label=com.supabase.cli.project=$project" --format '{{.Names}}')"
[[ -z "$existing" ]] || { echo "Refusing to start: existing container found for project $project." >&2; exit 1; }
existing="$(docker_local network ls --filter "name=^$network$" --format '{{.Name}}')"
[[ -z "$existing" ]] || { echo "Refusing to start: existing network found: $network." >&2; exit 1; }
existing="$(docker_local volume ls --filter "label=com.supabase.cli.project=$project" --format '{{.Name}}')"
[[ -z "$existing" ]] || { echo "Refusing to start: existing volume found for project $project." >&2; exit 1; }
listeners="$(ss -ltnH)" || { echo "Cannot inspect local ports." >&2; exit 1; }
if awk '{print $4}' <<<"$listeners" | grep -E ':(56320|56321|56322|56323|56324|56327|56329)$' >/dev/null; then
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
Path(dst).write_text(s.replace('project_id = "ipixcore"', f'project_id = "{project}"', 1))
PY
network_id="$(docker_local network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 "$network")"
[[ "$(docker_local network inspect "$network" --format '{{index .Options "com.docker.network.bridge.host_binding_ipv4"}}')" == 127.0.0.1 ]]
cleanup_allowed=true
cli start --network-id "$network" -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor >"$scratch/start.log" 2>&1
# Actual container bindings matter; a network setting alone is not proof.
for svc in db kong auth rest; do
  name="supabase_${svc}_$project"
  [[ "$(docker_local inspect "$name" --format '{{index .Config.Labels "com.supabase.cli.workdir"}}')" == "$scratch" ]]
  [[ "$(docker_local inspect "$name" --format '{{index .Config.Labels "com.supabase.cli.project"}}')" == "$project" ]]
  [[ "$(docker_local inspect "$name" --format '{{.State.Running}}')" == true ]]
  # Dollar signs belong to Docker Go templates, not Bash variables.
  ports="$(docker_local inspect "$name" --format "{{range \$port, \$bindings := .NetworkSettings.Ports}}{{range \$bindings}}{{printf \"%s %s %s\\n\" \$port .HostIp .HostPort}}{{end}}{{end}}")"
  case "$svc" in
    db) [[ "$ports" == '5432/tcp 127.0.0.1 56322' ]] ;;
    kong) [[ "$ports" == '8000/tcp 127.0.0.1 56321' ]] ;;
    *) [[ -z "$ports" ]] ;;
  esac
done
[[ ! -e "$scratch/supabase/.temp/project-ref" ]]
local_psql() {
  docker_local exec "supabase_db_$project" psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "$1"
}
tables="$(local_psql "select string_agg(c.relname,',' order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','shoot','planner','talent');")"
[[ "$tables" == 'brands,org_members,organizations,profiles,shoot_deliverables,shoot_plan_approvals,shoots,shot_deliverable_links,shot_list,shot_type_references' ]]
ledger="$(local_psql "select string_agg(version,',' order by version) from supabase_migrations.schema_migrations;")"
[[ "$ledger" == "${migration%%_*},${shoot_migration%%_*}" ]]
# Execute the negative ledger check inside a transaction; no synthetic row persists.
ledger_sql="do \$\$ begin if (select array_agg(version order by version) from supabase_migrations.schema_migrations) is distinct from array['${migration%%_*}','${shoot_migration%%_*}']::text[] then raise exception 'Unexpected migration ledger.'; end if; end \$\$;"
local_psql "$ledger_sql"
if local_psql "begin; insert into supabase_migrations.schema_migrations(version) values ('20990101000000'); $ledger_sql rollback;" >"$scratch/ledger-negative.log" 2>&1; then
  echo "Unexpected migration ledger accepted." >&2; exit 1
fi
grep -Fq 'ERROR:  Unexpected migration ledger.' "$scratch/ledger-negative.log"
local_psql "$ledger_sql"
docker_local exec -i "supabase_db_$project" psql -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/identity.sql"
# Status contains local-only credentials; never print it and keep it in private scratch.
cli status -o json >"$scratch/status.json" 2>"$scratch/status.log"
python3 -I "$root/supabase/tests/identity_http.py" "$scratch/status.json" setup "$scratch/identity-session.json"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/identity_membership_fixture.sql"
python3 -I "$root/supabase/tests/identity_http.py" "$scratch/status.json" verify "$scratch/identity-session.json"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/identity_claim_email.sql"
docker_local exec -i "supabase_db_$project" psql -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/identity.sql"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/shoot.sql"
docker_local exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <"$root/supabase/tests/shoot_http_fixture.sql"
local_psql "select jsonb_object_agg(workflow_run_id,jsonb_build_object('id',id,'revision',revision,'plan_hash',plan_hash)) from shoot.shoot_plan_approvals where workflow_run_id like 'http-%';" >"$scratch/shoot-fixtures.json"
python3 -I "$root/supabase/tests/identity_http.py" "$scratch/status.json" shoot "$scratch/identity-session.json" "$scratch/shoot-fixtures.json"
[[ "$(local_psql 'select count(*) from shoot.shoots;')" == 1 ]]
[[ "$(local_psql 'select count(*) from shoot.shot_list;')" == 24 ]]
[[ "$(local_psql 'select count(*) from shoot.shot_deliverable_links;')" == 24 ]]
cli db lint --schema public,ipix_private,shoot --level warning --fail-on warning
cli db advisors --type security --level warn --fail-on error
cli gen types --schema public 2>"$scratch/types.log" | python3 -I "$root/supabase/tests/normalize_types.py" >"$scratch/database.types.ts"
cmp "$scratch/database.types.ts" "$root/supabase/database.types.ts"
echo "PASS: four local services, loopback only, ten business tables, exact migration ledger, lint and generated types."
