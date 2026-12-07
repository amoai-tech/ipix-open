#!/usr/bin/env bash
# Persistent synthetic QA only. Reuse canonical tracked migrations; no remote links.
set -euo pipefail
umask 077
fail() { echo "QA: $*" >&2; exit 1; }
[[ $# == 0 ]] || fail "No arguments supported; local QA only."
source_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
root="$source_root/.logs/ipixqa1505core"
project=ipixqa1505core
network="$project-loopback"
[[ ! -L "$source_root/.logs" && ! -L "$root" ]] || fail "Refusing symlinked QA root."
[[ ! -L "$root/home" && ! -L "$root/supabase" && ! -L "$root/supabase/migrations" ]] || fail "Refusing symlinked QA directories."
mkdir -p "$root/home" "$root/supabase/migrations"
chmod 700 "$root" "$root/home"
[[ ! -e "$root/supabase/.temp/project-ref" ]] || fail "Refusing linked project."
[[ -S /var/run/docker.sock ]] || fail "Requires the local Docker socket at /var/run/docker.sock; other Docker endpoints are not supported."
docker_local() { env -i PATH="$PATH" HOME="$root/home" DOCKER_HOST=unix:///var/run/docker.sock docker "$@"; }
cli() { env -i PATH="$PATH" HOME="$root/home" DOCKER_HOST=unix:///var/run/docker.sock supabase --workdir "$root" "$@"; }
python3 -I -c 'import sys,tomllib; assert sys.version_info >= (3,11)' || fail "Requires Python 3.11 or later."
[[ "$(cli --version 2>/dev/null)" == 3.2.0 ]] || fail "Requires Supabase CLI 3.2.0."
# Materialize only Git-tracked canonical SQL. Existing QA baseline changes are
# not applied implicitly; use an explicitly new fixture if migration set changes.
python3 -I - "$source_root" "$root" <<'PY'
import hashlib
import json
import subprocess
import sys
import tomllib
from pathlib import Path
source, target = map(Path, sys.argv[1:])
tracked = subprocess.check_output(
    ["git", "-C", str(source), "ls-files", "-z", "supabase/migrations", "supabase/config.toml"]
).decode().split("\0")
sql = sorted(Path(f) for f in tracked if f.endswith(".sql"))
assert sql and all(p.parent == Path("supabase/migrations") for p in sql)
config = source / "supabase/config.toml"
assert not config.is_symlink()
original = config.read_text()
parsed = tomllib.loads(original)
assert parsed["project_id"] == "ipixcore" and parsed["api"]["port"] == 56321
assert parsed["api"]["schemas"] == ["public", "graphql_public"]
assert parsed["api"]["auto_expose_new_tables"] is False
assert parsed["db"]["major_version"] == 17 and parsed["db"]["port"] == 56322
assert not parsed.get("remotes") and not parsed["db"]["seed"]["enabled"]
# Separate loopback ports and a local OAuth compatibility endpoint only.
qa = original.replace('project_id = "ipixcore"', 'project_id = "ipixqa1505core"', 1)
for old in (56320, 56321, 56322, 56323, 56324, 56327, 56329):
    qa = qa.replace(str(old), str(old + 100))
qa = qa.replace('site_url = "http://127.0.0.1:3010"', 'site_url = "http://127.0.0.1:4175"')
qa = qa.replace('additional_redirect_urls = ["http://127.0.0.1:3010", "http://localhost:3010"]',
                'additional_redirect_urls = ["http://127.0.0.1:4175/oauth/test-callback", "http://127.0.0.1:3010"]')
qa = qa.replace("[auth.oauth_server]\n# Enable OAuth server functionality\nenabled = false",
                "[auth.oauth_server]\n# Enable OAuth server functionality\nenabled = true")
qa = qa.replace("allow_dynamic_registration = false", "allow_dynamic_registration = true")
q = tomllib.loads(qa)
assert q["auth"]["oauth_server"]["enabled"] and q["auth"]["oauth_server"]["allow_dynamic_registration"]
assert q["api"]["port"] == 56421 and q["db"]["port"] == 56422
assert q["auth"]["site_url"] == "http://127.0.0.1:4175"
assert q["auth"]["additional_redirect_urls"] == ["http://127.0.0.1:4175/oauth/test-callback", "http://127.0.0.1:3010"]
expected = {target / "supabase/config.toml": qa.encode()}
for relative in sql:
    path = source / relative
    assert not path.is_symlink()
    expected[target / relative] = path.read_bytes()
# Validate the entire inventory before changing any files. Adopt an existing
# pre-marker baseline only when every file is already identical.
marker = target / "baseline.json"
assert not marker.is_symlink(), "Refusing symlinked baseline marker"
inventory = {str(path.relative_to(target)): hashlib.sha256(contents).hexdigest()
             for path, contents in expected.items()}
existing = set((target / "supabase/migrations").glob("*.sql"))
if (target / "supabase/config.toml").exists():
    existing.add(target / "supabase/config.toml")
for path in expected:
    assert not path.is_symlink(), "Refusing symlinked baseline file"
if marker.exists() or existing:
    assert existing == set(expected), "QA baseline changed; use a fresh isolated fixture"
    assert all(path.read_bytes() == contents for path, contents in expected.items()), "QA baseline content changed"
    if marker.exists():
        assert json.loads(marker.read_text()) == inventory, "QA baseline inventory changed"
else:
    for path, contents in expected.items():
        path.write_bytes(contents)
if not marker.exists():
    marker.write_text(json.dumps(inventory, sort_keys=True) + "\n")

PY
verify_stack() {
  local required="$1" names name service actual_ports expected_ports running configured_ports
  names="$(docker_local ps -a --filter "label=com.supabase.cli.project=$project" --format '{{.Names}}')"
  for name in $names; do
    case "$name" in
      "supabase_db_$project"|"supabase_kong_$project"|"supabase_auth_$project"|"supabase_rest_$project") ;;
      *) echo "Unexpected local service"; return 1 ;;
    esac
  done
  for service in db kong auth rest; do
    name="supabase_${service}_$project"
    if ! docker_local container inspect "$name" >/dev/null 2>&1; then
      [[ "$required" == no ]] || { echo "Missing QA service: $name" >&2; return 1; }
      continue
    fi
    [[ "$(docker_local inspect "$name" --format '{{index .Config.Labels "com.supabase.cli.project"}}')" == "$project" ]] || { echo "Wrong project: $name" >&2; return 1; }
    [[ "$(docker_local inspect "$name" --format '{{index .Config.Labels "com.supabase.cli.workdir"}}')" == "$root" ]] || { echo "Wrong workdir: $name" >&2; return 1; }
    [[ "$(docker_local inspect "$name" --format "{{range \$key, \$value := .NetworkSettings.Networks}}{{\$key}}{{end}}")" == "$network" ]] || { echo "Wrong network: $name" >&2; return 1; }
    running="$(docker_local inspect "$name" --format '{{.State.Running}}')"
    if [[ "$running" != true ]]; then
      [[ "$required" == no ]] || { echo "Service not running: $name" >&2; return 1; }
      case "$(docker_local inspect "$name" --format '{{.State.Status}}')" in
        exited|created) ;;
        *) echo "Unsafe service state: $name" >&2; return 1 ;;
      esac
    fi
    actual_ports="$(docker_local inspect "$name" --format "{{range \$port, \$bindings := .NetworkSettings.Ports}}{{range \$bindings}}{{printf \"%s %s %s\\n\" \$port .HostIp .HostPort}}{{end}}{{end}}")"
    case "$service" in
      db) expected_ports="5432/tcp 127.0.0.1 56422" ;;
      kong) expected_ports="8000/tcp 127.0.0.1 56421" ;;
      *) expected_ports="" ;;
    esac
    configured_ports="$(docker_local inspect "$name" --format "{{range \$port, \$bindings := .HostConfig.PortBindings}}{{range \$bindings}}{{printf \"%s %s %s\\n\" \$port .HostIp .HostPort}}{{end}}{{end}}")"
    # CLI leaves HostIp blank; the separately verified bridge defaults it to loopback.
    # Do not accept an explicit wildcard bind.
    local inherited_ports
    inherited_ports="${expected_ports/127.0.0.1/}"
    [[ "$configured_ports" == "$expected_ports" || "$configured_ports" == "$inherited_ports" ]] || { echo "Unsafe configured ports: $name" >&2; return 1; }
    if [[ "$running" == true ]]; then
      [[ "$actual_ports" == "$expected_ports" ]] || { echo "Unsafe ports: $name" >&2; return 1; }
    fi
  done
}
verify_stack no || fail "Existing QA stack failed ownership or loopback verification."
if ! docker_local network inspect "$network" >/dev/null 2>&1; then
  docker_local network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 "$network" >/dev/null
fi
[[ "$(docker_local network inspect "$network" --format '{{index .Options "com.docker.network.bridge.host_binding_ipv4"}}')" == 127.0.0.1 ]] || fail "Unsafe Docker network binding."
# Ownership and configured loopback ports were checked for every container.
# Docker preserves the existing volumes and configuration on start.
for service in db kong auth rest; do
  name="supabase_${service}_$project"
  if docker_local container inspect "$name" >/dev/null 2>&1 &&
     [[ "$(docker_local inspect "$name" --format '{{.State.Running}}')" == false ]]; then
    docker_local start "$name" >/dev/null || fail "Could not restart owned QA service: $name"
  fi
done
cli start --network-id "$network" -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor >"$root/start.log" 2>&1 || fail "Startup failed; inspect private start.log in the QA directory."
verify_stack yes || fail "Started QA stack failed ownership or loopback verification."
# The running persistent database must match the materialized canonical ledger.
expected_ledger="$(find "$root/supabase/migrations" -maxdepth 1 -name '*.sql' -printf '%f\n' | sort | cut -d_ -f1 | paste -sd,)"
actual_ledger="$(docker_local exec "supabase_db_$project" psql -X -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "select string_agg(version,',' order by version) from supabase_migrations.schema_migrations;" | tr -d ' ')"
[[ "$actual_ledger" == "$expected_ledger" ]] || { echo "QA migration ledger mismatch"; exit 1; }
cli status -o json >"$root/status.json" 2>"$root/status.log"
docker_local exec "supabase_db_$project" psql -X -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "select jsonb_build_array(exists(select 1 from auth.users where email='ipi1084-owner-a@ipix.test'),exists(select 1 from auth.users where email='ipi1084-orgb@ipix.test'));" >"$root/account-exists.json"
python3 -I "$source_root/supabase/tests/qa_customers.py" "$root"
echo "PASS: persistent canonical local QA, API 127.0.0.1:56421; no hosted writes."
