#!/usr/bin/env bash
# Rehearse the native signed-image upgrade and its recovery, on synthetic data only.
# From each version iPix may still run: put the pinned runtime on the old one's data volume and
# migrate, then go back to the old image, restore the backup and compare every row of every table.
# The database is the one inside the signed image, as on Railway (EMBEDDED_POSTGRES=on), not the
# Compose one, which is another PostgreSQL version. The server itself needs a licence to start, so
# this covers its database step alone.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# == 0 ]] || exit 2
local_docker() { docker --host unix:///var/run/docker.sock "$@"; }
fail() { echo "FAIL: $1" >&2; exit 1; }
repository=ghcr.io/copilotkit/openbot
# Version, its signed image and the digest of its last migration (Drizzle records the SQL's digest).
starts=(
  "v1.2.25 ce615d77c45076a32619c936861fa40cee2ad01d3f55d4c3ec5359cec39b978e cb6fb7d583f8832e29bbf0bbf77a34818fd21f84a396189529112022ad65a3aa"
  "v1.3.1 1088ebf58c59970090e85037b39b23f0832da89ae5154b3f1b0d2751840d7878 18b4af701f03b0b143a5af1f1b58b812f30d0fcdea7f7153147bed58c0924d86"
)
new=$(jq -er .image config/openbot-runtime.json)
version=$(jq -er .version config/openbot-runtime.json)
target=$(jq -er .migrationTo config/openbot-runtime.json)
[[ $new =~ ^ghcr.io/copilotkit/openbot@sha256:[0-9a-f]{64}$ ]]
[[ " ${starts[*]} " == *" $(jq -er .previousRuntimeVersion config/openbot-runtime.json) "* ]] ||
  fail "the version before this runtime is not rehearsed: add it to starts"
# The older images are fetched here, so nothing below pulls one.
bash scripts/pull-image.sh "$new" "$repository@sha256:$(awk '{print $2}' <<<"${starts[0]}")" \
  "$repository@sha256:$(awk '{print $2}' <<<"${starts[1]}")"
# The history the new image must leave, read from the signed image's own migrations, in order.
expected=$(local_docker run --pull never --rm --network none --entrypoint tar "$new" \
  -C /app/server/drizzle -cf - . | python3 -I -c '
import hashlib, io, json, sys, tarfile
files = tarfile.open(fileobj=io.BytesIO(sys.stdin.buffer.read()))
read = lambda name: files.extractfile("./" + name).read()
entries = json.loads(read("meta/_journal.json"))["entries"]
assert entries[-1]["tag"] == sys.argv[1], "last migration is " + entries[-1]["tag"]
print("\n".join(hashlib.sha256(read(e["tag"] + ".sql")).hexdigest() for e in entries))
' "$target")
db='' volume=''
stop_database() {
  [[ -z $db ]] || local_docker stop "$db" >/dev/null
  db=''
}
cleanup() {
  stop_database || true
  [[ -z $volume ]] || local_docker volume rm -f "$volume" >/dev/null
}
trap cleanup EXIT
# Run one image's own PostgreSQL on this run's volume, made as postgres-init.sh in it makes one.
# Only the migrator shares its loopback. No host ports, host mounts or remote URLs.
start_database() {
  stop_database
  db=$(local_docker run --pull never -d --rm --network none --stop-signal SIGINT --user postgres \
    -v "$volume:/var/lib/postgresql" --entrypoint sh "$1" -c '
      data=/var/lib/postgresql/data bin=$(echo /usr/lib/postgresql/*/bin)
      [ -s "$data/PG_VERSION" ] || "$bin/initdb" -D "$data" -A trust -U openbot >/dev/null
      exec "$bin/postgres" -D "$data" -c listen_addresses=127.0.0.1')
  for _ in {1..60}; do
    if local_docker exec "$db" pg_isready -q -h 127.0.0.1; then return; fi
    # exact-wait: polls this machine's own disposable Postgres container
    sleep 1
  done
  fail "PostgreSQL in $1 did not start on the volume"
}
sql() { local_docker exec "$db" psql -XqAt -h 127.0.0.1 -v ON_ERROR_STOP=1 -U openbot -d "$1" -c "$2"; }
migrate() {
  local_docker run --pull never --rm --network "container:$db" -w /app/server \
    -e "DATABASE_URL=postgres://openbot@127.0.0.1:5432/$2" \
    --entrypoint /app/bin/openbot "$1" migrate >/dev/null
}
history() { sql "$1" 'select hash from drizzle.__drizzle_migrations order by id'; }
# A query for the count and digest of every table's rows, naming the columns it has now, so the
# same query still reads the old columns alone after the upgrade adds more.
fingerprint_query() {
  sql "$1" "select string_agg(format('select %L, count(*), md5(coalesce(string_agg(r::text, chr(10) order by r::text), '''')) from (select %s from public.%I) r', t, cols, t), ' union all ') || ' order by 1'
    from (select c.table_name t, string_agg(format('%I', c.column_name), ',' order by c.ordinal_position) cols
      from information_schema.columns c join information_schema.tables using (table_schema, table_name)
      where table_schema = 'public' and table_type = 'BASE TABLE' group by 1) s"
}
# Megabytes the volume holds, write-ahead log included, without this rehearsal's own backup file:
# what Railway's volume limit counts.
volume_mb() { local_docker exec "$db" du -sm --exclude=before.dump /var/lib/postgresql | cut -f1; }
# Two organizations with people, Bots, a conversation and a pending approval, and the rows the
# upgrade's two backfills read: a Windows computer, and files a Bot handed over in a shared
# conversation, one in a private session (marked private by 0353) and one shared (left as it is).
seed="create table recovery_probe(id integer primary key); insert into recovery_probe values (1592);
insert into organizations(id,name,slug,created_at) values ('org-a','Org A','org-a',now()),('org-b','Org B','org-b',now());
insert into users(id,email) values ('u-a','a@example.test'),('u-b','b@example.test');
insert into members(id,organization_id,user_id,role,created_at) values ('m-a','org-a','u-a','owner',now()),('m-b','org-b','u-b','owner',now());
insert into agents(id,name,type,configuration,organization_id) values ('bot-a','Bot A','built_in','{}','org-a'),('bot-b','Bot B','built_in','{}','org-b');
insert into channels(id,name,description) values ('ch-a','Campaign chat','synthetic');
insert into group_messages(id,channel_id,owner_user_id,text,status,organization_id) values ('gm-1','ch-a','u-a','hello','completed','org-a');
insert into approval_requests(id,owner_user_id,run_id,tool_call_id,action_digest,action,status,organization_id) values ('ap-1','u-a','run-1','tc-1','digest','{}','pending','org-a');
insert into windows_computer_machines(organization_id,id,user_id,provider,names,state,state_since,sleep_mode) values ('org-a','vm-a','u-a','synthetic','{\"name\":\"a\"}','running',now(),'sleep');
insert into shared_private_threads(organization_id,thread_id,channel_id,agent_id,person_id) values ('org-a','th-a','ch-a','bot-a','u-a');
insert into group_messages(id,channel_id,agent_id,text,organization_id,created_at,details) values
  ('gm-private','ch-a','bot-a','done','org-a',now() - interval '1 hour','{\"privateFor\":\"u-a\",\"steps\":[{\"name\":\"send_file\",\"result\":\"{\\\"attachmentId\\\":\\\"00000000-0000-4000-8000-000000000001\\\"}\"}]}'),
  ('gm-shared','ch-a','bot-a','done','org-a',now() - interval '1 hour','{\"privateFor\":\"u-a\",\"privateState\":\"shared\",\"steps\":[{\"name\":\"send_file\",\"result\":\"{\\\"attachmentId\\\":\\\"00000000-0000-4000-8000-000000000002\\\"}\"}]}');
insert into attachments(id,organization_id,channel_id,name,mime_type,size_bytes,storage_key,producer,producer_agent_id,uploaded_by)
  select ('00000000-0000-4000-8000-00000000000' || n)::uuid,'org-a','ch-a','file','text/plain',1,'k' || n,'bot','bot-a','u-a' from generate_series(1,2) n"

for start in "${starts[@]}"; do
  read -r from digest last <<<"$start"
  old="$repository@sha256:$digest"
  volume=$(local_docker volume create)
  start_database "$old"
  up=openbot back=restored
  sql postgres "create database $up"
  sql "$up" 'create extension vector'
  migrate "$old" "$up"
  before=$(history "$up")
  [[ ${before##*$'\n'} == "$last" ]] || fail "$from left another history"
  [[ $expected == "$before"$'\n'* ]] || fail "$version does not continue the history of $from"
  sql "$up" "$seed" >/dev/null
  query=$(fingerprint_query "$up")
  rows=$(sql "$up" "$query")
  [[ $rows == *'attachments|2|'* && $rows == *'recovery_probe|1|'* ]] || fail "the seed is not in the fingerprint"
  local_docker exec "$db" pg_dump -h 127.0.0.1 -U openbot -Fc -f /var/lib/postgresql/before.dump "$up"
  size=$(volume_mb)

  start_database "$new"
  migrate "$new" "$up"
  [[ $(history "$up") == "$expected" ]] || fail "$from to $version left another history"
  migrate "$new" "$up"
  [[ $(history "$up") == "$expected" ]] || fail "a second migration changed the history"
  [[ $(sql "$up" "$query") == "$rows" ]] || fail "$from to $version changed a row it had"
  [[ $(sql "$up" "select string_agg(private_session::text, ',' order by id) from attachments") == true,false ]] ||
    fail "0353 marked the wrong files private"
  [[ $(sql "$up" "select organization_id || '/' || machine_id from windows_computer_vms") == org-a/vm-a ]] ||
    fail "0325 did not record the Windows computer"
  # Nobody's approvals are skipped because of the upgrade.
  [[ $(sql "$up" "select (select count(*) from approval_bot_skips) + (select count(*) from approval_conversation_skips) + (select count(*) from approval_team_settings where skip_approvals_available)") == 0 ]] ||
    fail "the upgrade turned Skip approvals on"
  echo "PASS $from -> $version ($target): history, repeat, every row of $(wc -l <<<"$rows") tables, both backfills"
  echo "SIZE $from -> $version: the volume went from $size MB to $(volume_mb) MB"

  start_database "$old"
  sql postgres "create database $back template template0"
  local_docker exec "$db" pg_restore -h 127.0.0.1 -U openbot --exit-on-error --single-transaction \
    -d "$back" /var/lib/postgresql/before.dump
  [[ $(history "$back") == "$before" ]] || fail "the restored history differs"
  migrate "$old" "$back"
  [[ $(history "$back") == "$before" ]] || fail "$from changed the restored history"
  [[ $(sql "$back" "$query") == "$rows" ]] || fail "the restored rows differ"
  echo "PASS restored $from from the backup: history and every row"
  stop_database
  local_docker volume rm "$volume" >/dev/null
  volume=''
done
