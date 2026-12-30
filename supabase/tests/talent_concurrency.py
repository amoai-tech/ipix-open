"""Run only against the smoke runner's disposable database container."""
import os
import re
import subprocess
import sys
import time
import uuid

container = sys.argv[1]
assert re.fullmatch(r"supabase_db_ipixcore[a-z0-9]+", container)
env = {"PATH": os.environ["PATH"], "HOME": sys.argv[2], "DOCKER_HOST": "unix:///var/run/docker.sock"}
cmd = ["docker", "exec", "-i", container, "psql", "-X", "-U", "postgres", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=1"]

def sql(query):
    return subprocess.check_output(cmd + ["-c", query], env=env, text=True, timeout=20).strip()

org, shoot, rev, plan_hash = sql("select b.org_id,s.id,s.approval_revision,s.approval_plan_hash from shoot.shoots s join public.brands b on b.id=s.brand_id order by s.id limit 1").split("|")
for value in (org, shoot):
    uuid.UUID(value)
req, q, r = (str(uuid.uuid4()) for _ in range(3))
sql(f"""begin;
insert into talent.resources(org_id,id,kind,display_name,capacity,time_zone) values ('{org}','{r}','equipment','Concurrency QA',2,'UTC');
insert into talent.requirements(org_id,shoot_id,id,role_name,quantity) values ('{org}','{shoot}','{q}','Camera',1);
insert into talent.requests(org_id,shoot_id,id) values ('{org}','{shoot}','{req}');
insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
select '{org}',id,'{req}',1,approval_revision,approval_plan_hash,jsonb_build_array(jsonb_build_object('requirement_id','{q}','resource_id','{r}','quantity',1)),'2030-01-01 10:00+00','2030-01-01 12:00+00' from shoot.shoots where id='{shoot}';
commit;""")

def insert(unit, revision=1, request=req):
    return f"insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state) values ('{org}','{shoot}','{request}',{revision},'{q}','{r}',{unit},1,'confirmed');"

def race(second_revision, constraint, second_request=req):
    with subprocess.Popen(cmd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as first:
        try:
            first.stdin.write("begin;\n" + insert(1) + "\n")
            first.stdin.flush()
            assert first.stdout.readline().strip() == "BEGIN"
            assert first.stdout.readline().strip() == "INSERT 0 1"
            with subprocess.Popen(cmd + ["-c", "set application_name='talent-concurrency-qa'; set statement_timeout='15s'; " + insert(2, second_revision, second_request)], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as second:
                try:
                    deadline = time.monotonic() + 8
                    while time.monotonic() < deadline:
                        if sql("select count(*) from pg_stat_activity where application_name='talent-concurrency-qa' and wait_event_type='Lock'") == "1":
                            break
                        time.sleep(0.1)
                    else:
                        raise AssertionError("Second session did not wait on first transaction")
                    first.stdin.write("commit;\n")
                    first.stdin.flush()
                    assert first.stdout.readline().strip() == "COMMIT"
                    out, err = second.communicate(timeout=20)
                    assert second.returncode != 0 and constraint in err, (out, err)
                finally:
                    if second.poll() is None:
                        second.kill()
        finally:
            first.stdin.close()
            if first.poll() is None:
                first.wait(timeout=20)

race(1, "unique_allocation_unit")
assert sql(f"select count(*) from talent.reservations where request_id='{req}'") == "1"
print("PASS: concurrent allocation claim blocked; exactly one reservation persisted")

sql(f"""delete from talent.reservations where request_id='{req}';
insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
select org_id,shoot_id,request_id,2,shoot_revision,plan_hash,allocations,starts_at,ends_at
from talent.request_revisions where request_id='{req}' and revision=1;""")
race(2, "one_active_revision")
assert sql(f"select count(*) from talent.reservations where request_id='{req}'") == "1"
print("PASS: concurrent cross-revision claim blocked; exactly one reservation persisted")


req2 = str(uuid.uuid4())
sql(f"""delete from talent.reservations where request_id='{req}';
insert into talent.requests(org_id,shoot_id,id) values ('{org}','{shoot}','{req2}');
insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
select org_id,shoot_id,'{req2}',1,shoot_revision,plan_hash,allocations,starts_at,ends_at
from talent.request_revisions where request_id='{req}' and revision=1;""")
race(1, "Active requirement quantity exceeded", req2)
assert sql(f"select count(*) from talent.reservations where requirement_id='{q}' and state in ('held','confirmed')") == "1"
sql(f"update talent.reservations set state='released' where request_id='{req}';")
sql(insert(2, 1, req2))
assert sql(f"select count(*) from talent.reservations where requirement_id='{q}' and state in ('held','confirmed')") == "1"
print("PASS: cross-request concurrent capacity and released capacity reuse")
