#!/usr/bin/env bash
# Exercise the native signed-image upgrade using synthetic data only.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# == 0 ]] || exit 2
local_docker() { docker --host unix:///var/run/docker.sock "$@"; }
old=ghcr.io/copilotkit/openbot@sha256:ce615d77c45076a32619c936861fa40cee2ad01d3f55d4c3ec5359cec39b978e
new=$(jq -er .image config/openbot-runtime.json)
[[ $new =~ ^ghcr.io/copilotkit/openbot@sha256:[0-9a-f]{64}$ ]]
pg=$(awk '/image: pgvector\/pgvector:/ {print $2; exit}' docker-compose.yml)
[[ $pg =~ ^pgvector/pgvector:.*@sha256:[0-9a-f]{64}$ ]]
# Only the migrator shares this loopback. No host ports, mounts or remote URLs.
db=$(local_docker run --pull never -d --rm --network none --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=openbot -e POSTGRES_PASSWORD=synthetic "$pg" -c listen_addresses=localhost)
trap 'local_docker stop "$db" >/dev/null' EXIT
sql() { local_docker exec "$db" psql -XAt -v ON_ERROR_STOP=1 -U openbot -d "$1" -c "$2"; }
migrate() {
  local_docker run --pull never --rm --network "container:$db" -w /app/server \
    -e "DATABASE_URL=postgres://openbot:synthetic@127.0.0.1:5432/$2" \
    --entrypoint /app/bin/openbot "$1" migrate
}
for _ in {1..60}; do
  if local_docker exec "$db" pg_isready -h 127.0.0.1 -U openbot >/dev/null; then break; fi
  # exact-wait: polls this machine's own disposable Postgres container
  sleep 1
done
migrate "$old" openbot
# Drizzle records the SQL digest, not its filename. Verify the actual image SQL.
history() { sql "$1" 'select hash from drizzle.__drizzle_migrations order by id'; }
before=$(history openbot)
[[ ${before##*$'\n'} == cb6fb7d583f8832e29bbf0bbf77a34818fd21f84a396189529112022ad65a3aa ]]
sql openbot "create table recovery_probe(id integer primary key); insert into recovery_probe values (1548)"
local_docker exec "$db" pg_dump -U openbot -Fc openbot -f /tmp/before.dump
migrate "$new" openbot
expected="$before
35c9ceb48428a99b6e22b32f9a194b43c412eca78755143ed57a36ed65887a1e
a8a59f5f8b5e8527fa42b364318ded63e153de1b9f46aaf7532af02cebe254ad
25eb60b12e845c85ffcda05da184b4f28d76af3b64ed4983e12c8628b627b4b8
18b4af701f03b0b143a5af1f1b58b812f30d0fcdea7f7153147bed58c0924d86"
[[ $(history openbot) == "$expected" ]]
migrate "$new" openbot
[[ $(history openbot) == "$expected" ]]
[[ $(sql openbot 'select id from recovery_probe') == 1548 ]]
echo 'PASS 0319 -> 0323, repeat migration and synthetic record'
sql openbot 'create database recovered'
local_docker exec "$db" pg_restore -U openbot --exit-on-error -d recovered /tmp/before.dump
[[ $(history recovered) == "$before" ]]
migrate "$old" recovered
[[ $(history recovered) == "$before" ]]
[[ $(sql recovered 'select id from recovery_probe') == 1548 ]]
echo 'PASS restored 0319 history and synthetic record under v1.2.25'
