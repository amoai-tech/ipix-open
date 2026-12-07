"""Exercise real local GoTrue sessions and PostgREST RLS, never hosted."""
import json
import os
import re
import subprocess
import secrets
import sys
import urllib.error
import urllib.request
import uuid
from pathlib import Path

BASE = "http://127.0.0.1:56321"
status = json.loads(Path(sys.argv[1]).read_text())
assert status["API_URL"].rstrip("/") == BASE, "Unexpected API target"
key = status.get("PUBLISHABLE_KEY") or status.get("ANON_KEY")
assert key, "Missing local public API key"
checks = 0

# The parent shell has verified the disposable DB container's project labels
# and loopback bindings. Use its private HOME and the local Unix socket only.
db = sys.argv[2]
assert re.fullmatch(r"supabase_db_ipixcore[a-z0-9]+", db)
def fixture_sql(sql):
    subprocess.run(["docker", "exec", "-i", db, "psql", "-X", "-U", "postgres",
                    "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
                   input=sql, text=True, check=True,
                   env={"PATH": os.environ["PATH"], "HOME": sys.argv[3],
                        "DOCKER_HOST": "unix:///var/run/docker.sock"},
                   stdout=subprocess.DEVNULL)


# No redirects, proxies, request/response/token logging, or external destinations.
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
def request(path, token=None, method="GET", data=None, expected=(200,), prefer="return=minimal"):
    global checks
    headers = {"apikey": key, "Content-Type": "application/json", "Prefer": prefer}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(BASE + path, headers=headers, method=method,
                                 data=None if data is None else json.dumps(data).encode())
    try:
        with opener.open(req, timeout=15) as response:
            code, body = response.status, response.read()
    except urllib.error.HTTPError as error:
        code, body = error.code, error.read()
    assert code in expected, f"{method} {path.split('?')[0]}: HTTP {code}, expected {expected}"
    checks += 1
    return json.loads(body) if body else None

def signup(label):
    email = f"{label}-{uuid.uuid4().hex[:8]}@example.com"
    password = secrets.token_urlsafe(24)
    request("/auth/v1/signup", method="POST", data={"email": email, "password": password,
            "data":{"role":"admin","org_id":"forged"}}, expected=(200,201))
    session = request("/auth/v1/token?grant_type=password", method="POST",
                      data={"email":email,"password":password})
    return session["user"]["id"], session["access_token"]

def rest(table, token=None, method="GET", data=None, query="", expected=(200,)):
    return request("/rest/v1/" + table + query, token, method, data, expected)

def eq(table, token, uid):
    return rest(table, token, query="?id=eq."+uid)

def insert(table, token, data, expected=(201,)):
    return rest(table, token, "POST", data, expected=expected)

def patch(table, token, data, query, expected=(204,)):
    return rest(table, token, "PATCH", data, query, expected)

def delete(table, token, query, expected=(204,)):
    return rest(table, token, "DELETE", query=query, expected=expected)

a, ta = signup("owner-a")
b, tb = signup("owner-b")
editor, te = signup("editor")
viewer, tv = signup("viewer")
oa, ob, ba, bb = [str(uuid.uuid4()) for _ in range(4)]
assert eq("profiles",ta,a)[0]["role"] == "designer"
assert eq("profiles",ta,b) == []
patch("profiles",ta,{"full_name":"Producer A"},"?id=eq."+a)
assert eq("profiles",ta,a)[0]["full_name"] == "Producer A"
patch("profiles",ta,{"role":"admin"},"?id=eq."+a,(403,))
patch("profiles",ta,{"email":"fake@example.com"},"?id=eq."+a,(403,))
patch("profiles",ta,{"onboarding_status":"complete"},"?id=eq."+a,(403,))
# Documented creation contract: minimal insert, then authorized readback.
# Representation checks RLS before AFTER INSERT establishes membership.
request("/rest/v1/organizations", ta, "POST",
        {"id":oa,"owner_id":a,"name":"Agency A","slug":"agency-"+oa,"type":"agency"},
        (403,), prefer="return=representation")
assert eq("organizations",ta,oa) == []
for oid, uid, token, name in [(oa,a,ta,"Agency A"),(ob,b,tb,"Agency B")]:
    insert("organizations",token,{"id":oid,"owner_id":uid,"name":name,"slug":"agency-"+oid,"type":"agency"})
    assert rest("org_members",token,query="?org_id=eq."+oid)[0]["role"] == "owner"
    assert eq("organizations",token,oid)[0]["plan"] == "free"
insert("organizations",ta,{"owner_id":a,"name":"Second","slug":"second","type":"agency"},(409,))
assert rest("organizations",ta,query="?slug=eq.second") == []
insert("organizations",ta,{"owner_id":b,"name":"Forged","slug":"forged","type":"agency"},(403,))
patch("organizations",ta,{"plan":"agency"},"?id=eq."+oa,(403,))
patch("organizations",ta,{"owner_id":b},"?id=eq."+oa,(403,))
assert eq("organizations",ta,ob) == []
for bad in [{"name":""},{"slug":"UPPER CASE"},{"slug":"api"},{"slug":"admin"},{"type":"invalid"}]:
    fields={"owner_id":a,"name":"Invalid","slug":"invalid","type":"agency"} | bad
    # Use an otherwise-unassigned actor to prove the CHECK, not the unique membership.
    fields["owner_id"]=editor
    insert("organizations",te,fields,(400,))
for uid,role in [(editor,"editor"),(viewer,"viewer"),(b,"editor")]:
    insert("org_members",ta,{"org_id":oa,"user_id":uid,"role":role},(403,))
assert rest("organizations",te) == []
# Test-only membership fixtures: the actual customer invitation bridge is not
# implemented. All subsequent reads/writes use real GoTrue JWTs, not postgres.
fixture_sql(f"insert into public.org_members(org_id,user_id,role) values ('{oa}','{editor}','editor'), ('{oa}','{viewer}','viewer');")

patch("org_members",ta,{"role":"viewer"},"?user_id=eq."+a)
assert rest("org_members",ta,query="?user_id=eq."+a)[0]["role"] == "owner"
delete("org_members",ta,"?user_id=eq."+a)
assert rest("org_members",ta,query="?user_id=eq."+a)[0]["role"] == "owner"
for brand,uid,oid,token in [(ba,a,oa,ta),(bb,b,ob,tb)]:
    insert("brands",token,{"id":brand,"name":"Brand","org_id":oid,"user_id":uid})
assert eq("brands",tb,ba) == []
assert eq("brands",ta,bb) == []
patch("brands",tb,{"name":"Foreign update"},"?id=eq."+ba)
assert eq("brands",ta,ba)[0]["name"] == "Brand"
assert len(eq("brands",tv,ba)) == 1
patch("brands",tv,{"name":"Viewer forgery"},"?id=eq."+ba)
assert eq("brands",ta,ba)[0]["name"] == "Brand"
patch("brands",te,{"name":"Editor update"},"?id=eq."+ba)
assert eq("brands",ta,ba)[0]["name"] == "Editor update"
insert("brands",te,{"name":"Editor brand","org_id":oa,"user_id":editor})
insert("brands",tv,{"name":"Viewer forgery","org_id":oa,"user_id":viewer},(403,))
insert("brands",tb,{"name":"Foreign forgery","org_id":oa,"user_id":b},(403,))
insert("brands",te,{"name":"Creator forgery","org_id":oa,"user_id":a},(403,))
patch("brands",te,{"ai_profile":{"fake":True}},"?id=eq."+ba,(403,))
patch("brands",te,{"org_id":ob},"?id=eq."+ba,(403,))
patch("org_members",te,{"role":"owner"},"?user_id=eq."+editor)
assert rest("org_members",ta,query="?user_id=eq."+editor)[0]["role"] == "editor"
patch("org_members",ta,{"role":"owner"},"?user_id=eq."+editor,(403,))
patch("org_members",ta,{"role":"viewer"},"?user_id=eq."+editor)
assert rest("org_members",ta,query="?user_id=eq."+editor)[0]["role"] == "viewer"
patch("brands",te,{"name":"Demoted editor"},"?id=eq."+ba)
assert eq("brands",ta,ba)[0]["name"] == "Editor update"
patch("org_members",ta,{"role":"editor"},"?user_id=eq."+editor)
delete("brands",ta,"?id=eq."+ba,(403,))
# An owner cannot be removed, even by the owner; nonowners can leave.
delete("org_members",tv,"?user_id=eq."+a)
assert rest("org_members",ta,query="?user_id=eq."+a)[0]["role"] == "owner"
delete("org_members",tv,"?user_id=eq."+viewer)
assert eq("brands",tv,ba) == []
assert rest("organizations",tv) == []
insert("org_members",ta,{"org_id":oa,"user_id":viewer,"role":"viewer"},(403,))
insert("organizations",tv,{"owner_id":viewer,"name":"Independent","slug":"independent-"+viewer,"type":"agency"})
delete("org_members",ta,"?user_id=eq."+editor)
assert eq("brands",te,ba) == []
assert rest("organizations",te) == []
# Test malformed/missing/anonymous JWT claims at the actual RLS boundary.
# These are SQL claim simulations, not forged HTTP tokens.
fixture_sql(f"""
begin;
set local role authenticated;
do $$
declare claim jsonb; t text; n bigint;
begin
  foreach claim in array array[
    jsonb_build_object('sub','{a}'),
    jsonb_build_object('sub','{a}','is_anonymous',true),
    jsonb_build_object('sub','{a}','is_anonymous','false'::text),
    jsonb_build_object('sub','{a}','is_anonymous',null),
    jsonb_build_object('sub','{a}','is_anonymous',0)
  ] loop
    perform set_config('request.jwt.claims',claim::text,true);
    foreach t in array array['profiles','organizations','org_members','brands'] loop
      execute format('select count(*) from public.%I',t) into n;
      if n <> 0 then raise exception 'Unsafe claim access: %',t; end if;
    end loop;
    begin
      insert into public.organizations(owner_id,name,slug,type)
      values ('{a}','Forbidden','forbidden-claim','agency');
      raise exception 'Unsafe claim write';
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('request.jwt.claims',jsonb_build_object('sub','{a}','is_anonymous',false)::text,true);
  if not exists (select 1 from public.brands where id='{ba}') then
    raise exception 'Positive claim control failed';
  end if;
end $$;
reset role;
update auth.users set is_anonymous=true where id='{a}';
set local role authenticated;
do $$
begin
  if exists (select 1 from public.brands where id='{ba}') then
    raise exception 'Stale JWT bypassed current Auth state';
  end if;
end $$;
rollback;
""")
# Verify email synchronization and atomic rejection of removal, without
# deleting any profile or membership. Roll back synthetic Auth changes.
fixture_sql(f"""
begin;
do $$
begin
  update auth.users set email='changed-{a}@example.com' where id='{a}';
  if not exists (select 1 from public.profiles where id='{a}' and email='changed-{a}@example.com') then
    raise exception 'Profile email did not follow Auth';
  end if;
  begin
    update auth.users set email=null where id='{a}';
    raise exception 'Email removal accepted';
  exception when check_violation then null;
  end;
  begin
    update auth.users set email='' where id='{a}';
    raise exception 'Empty email accepted';
  exception when check_violation then null;
  end;
  if not exists (select 1 from public.profiles p join auth.users u on u.id=p.id
      where p.id='{a}' and p.email=u.email and p.email='changed-{a}@example.com') then
    raise exception 'Profile or Auth email diverged';
  end if;
end $$;
rollback;
""")
for table in ["profiles","organizations","org_members","brands"]:
    rest(table,expected=(401,403))
print(f"PASS: {checks} real Auth/PostgREST requests; profile, owner bootstrap, roles, tenant isolation, revoked access, protected fields and anonymous denial.")
