#!/usr/bin/env bash
# Fresh local-only replay. No reset, link, hosted credentials, or legacy replay.
set -euo pipefail
umask 077
[[ $# == 0 ]] || { echo "This smoke accepts no arguments (local only)." >&2; exit 1; }
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
[[ ! -e "$root/supabase/.temp/project-ref" ]] || { echo "Refusing linked repository." >&2; exit 1; }
[[ -z "$(find "$root/supabase/migrations" "$root/supabase/schemas" -type l -print)" ]] || { echo "Refusing symlinked schema inputs." >&2; exit 1; }
[[ -z "$(find "$root/supabase/migrations" "$root/supabase/schemas" -name '*.sql' -print)" ]] || {
  echo "Tooling-only smoke requires empty schema; extend with package-specific replay proof before adding DDL." >&2
  exit 1
}
# Force local Docker socket and discard environment/config secrets.
# A private scratch HOME prevents inheriting hosted profiles.
scratch="$(mktemp -d)"
mkdir -p "$scratch/home" "$scratch/supabase/migrations" "$scratch/supabase/schemas"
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
python3 - "$root/supabase/config.toml" "$scratch/supabase/config.toml" "$project" <<'PY'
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
count="$(docker_local exec "supabase_db_$project" psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','shoot','planner','talent');")"
[[ "$count" == 0 ]]
# Query the verified local container directly, not a CLI-selected remote target
# or presentation-format migration listing. ON_ERROR_STOP fails on any query error.
ledger_sql="$(cat <<'SQL'
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    if exists (select 1 from supabase_migrations.schema_migrations) then
      raise exception 'Migration ledger not empty.';
    end if;
  end if;
end $$;
SQL
)"
local_psql() {
  docker_local exec "supabase_db_$project" psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "$1"
}
local_psql "$ledger_sql" >"$scratch/ledger.log" 2>&1
# Real negative regression in this disposable DB only. The transaction aborts
# on the expected error, so no fake migration can survive the connection.
if local_psql "begin; create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key); insert into supabase_migrations.schema_migrations(version) values ('20990101000000'); $ledger_sql rollback;" >"$scratch/ledger-negative.log" 2>&1; then
  echo "Nonempty migration ledger was accepted." >&2; exit 1
fi
grep -Fq 'ERROR:  Migration ledger not empty.' "$scratch/ledger-negative.log" || {
  echo "Negative ledger test failed for an unexpected reason." >&2; exit 1
}
local_psql "$ledger_sql" >"$scratch/ledger.log" 2>&1
echo "PASS: nonempty ledger rejected and synthetic transaction rolled back."
echo "PASS: four local services, loopback only, zero business tables, empty migration ledger."
