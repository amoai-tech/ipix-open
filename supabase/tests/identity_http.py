"""Exercise real local GoTrue sessions and PostgREST RLS, never hosted."""
import json
from concurrent.futures import ThreadPoolExecutor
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
    email = f"ipi1516-{label}@example.com"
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

# The guarded shell runs static SQL fixture files between the two HTTP phases.
# Local-only session state stays in its private disposable scratch directory.
state_path = Path(sys.argv[3])
if sys.argv[2] == "setup":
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
    state_path.write_text(json.dumps([a, ta, b, tb, editor, te, viewer, tv,
                                      oa, ob, ba, bb, checks]))
    sys.exit(0)

def shoot_rpc(name, token, data, expected=(200,)):
    return request("/rest/v1/rpc/" + name, token, "POST", data, expected=expected)


def check_shoot_http(ta, tb, te, fixtures):
    approved, rejected, invalid = (fixtures[k] for k in ("http-approve", "http-reject", "http-invalid"))

    def decision(row, value):
        return {"p_approval_id": row["id"], "p_revision": row["revision"],
                "p_plan_hash": row["plan_hash"], "p_decision": value,
                "p_idempotency_key": "http-decision"}

    aid = {"p_approval_id": approved["id"]}
    assert shoot_rpc("get_shoot_plan_approval", ta, aid)["ok"]
    assert shoot_rpc("get_shoot_plan_approval", tb, aid)["code"] == "FORBIDDEN"
    assert shoot_rpc("get_shoot_plan_approval", te, aid)["code"] == "FORBIDDEN"
    shoot_rpc("get_shoot_plan_approval", None, aid, (401, 403, 404))
    assert shoot_rpc("save_approved_shoot", ta, aid)["code"] == "NOT_APPROVED"
    assert shoot_rpc("decide_shoot_plan_revision", tb, decision(approved, "approved"))["code"] == "FORBIDDEN"
    assert shoot_rpc("decide_shoot_plan_revision", ta, decision(approved, "approved") |
                     {"p_plan_hash": "wrong"})["code"] == "STALE_REVISION"
    assert shoot_rpc("decide_shoot_plan_revision", ta, decision(approved, "approved"))["ok"]
    assert shoot_rpc("decide_shoot_plan_revision", ta, decision(approved, "approved"))["replayed"]
    assert shoot_rpc("save_approved_shoot", tb, aid)["code"] == "FORBIDDEN"

    def save(_):
        return shoot_rpc("save_approved_shoot", ta, aid)

    with ThreadPoolExecutor(max_workers=2) as pool:
        saves = list(pool.map(save, range(2)))
    assert all(item["ok"] for item in saves)
    assert saves[0]["shootId"] == saves[1]["shootId"]
    assert {item["replayed"] for item in saves} == {True, False}
    sid = {"p_shoot_id": saves[0]["shootId"]}
    detail = shoot_rpc("get_saved_shoot", ta, sid)
    assert detail["ok"] and len(detail["shots"]) == len(detail["links"]) == 24
    assert detail["shoot"]["estimated_budget"] == 2500
    assert sum(item["quantity"] for item in detail["deliverables"]) == 24
    assert shoot_rpc("get_saved_shoot", tb, sid)["code"] == "NOT_FOUND"
    assert shoot_rpc("decide_shoot_plan_revision", ta, decision(rejected, "rejected"))["ok"]
    assert shoot_rpc("save_approved_shoot", ta, {"p_approval_id": rejected["id"]})["code"] == "NOT_APPROVED"
    assert shoot_rpc("decide_shoot_plan_revision", ta, decision(invalid, "approved"))["ok"]
    assert shoot_rpc("save_approved_shoot", ta, {"p_approval_id": invalid["id"]})["code"] == "INVALID_PLAN"
    # Read the complete reviewed catalog through the existing authenticated RPC.
    seed_path, = (Path(__file__).resolve().parents[1] / "migrations").glob("*_seed_shot_type_references.sql")
    expected = json.loads(seed_path.read_text().split("$catalog$")[1])
    catalog = shoot_rpc("list_shoot_references", ta, {})
    by_key = {row["reference_key"]: row for row in catalog}
    assert len(catalog) == len(by_key) == len(expected) == 49
    assert [{k: by_key[row["reference_key"]][k] for k in row} for row in expected] == expected
    assert all("has_preview" not in row and "image_url" not in row for row in catalog)
    assert shoot_rpc("list_shoot_references", tb, {}) == catalog
    assert shoot_rpc("list_shoot_references", te, {}) == []
    shoot_rpc("list_shoot_references", None, {}, (401, 403, 404))
    # Existing text-only API is unchanged. A separate caller-bound reader
    # returns metadata for the shared library, not a signed URL.
    fixture = json.loads((Path(__file__).resolve().parent / "fixtures/reference_media.json").read_text())
    media = shoot_rpc("list_shoot_reference_media", ta, {})
    assert len(media) == 16
    media_by_key = {row["reference_key"]: row for row in media}
    assert len(media_by_key) == 16
    for expected_media in fixture:
        key = expected_media["reference_key"]
        row = media_by_key[key]
        assert set(row) == {"reference_id", "reference_key", "cloudinary_asset_id", "public_id",
                            "version", "format", "resource_type", "delivery_type"}
        assert row["reference_id"] == by_key[key]["id"]
        assert all(row[field] == expected_media[field] for field in row if field != "reference_id")
    assert shoot_rpc("list_shoot_reference_media", tb, {}) == media
    assert shoot_rpc("list_shoot_reference_media", te, {}) == []
    shoot_rpc("list_shoot_reference_media", None, {}, (401, 403, 404))
    reference_id = by_key["clothing_model_full_body_front"]["id"]
    assert all(shot["reference_id"] == reference_id for shot in detail["shots"])
    # Second real QA organization: approve/save through the same operator RPC,
    # never by inserting approval or shoot rows directly. Automated test decisions only.
    b_approval = fixtures["http-approve-b"]
    assert shoot_rpc("decide_shoot_plan_revision", ta, decision(b_approval, "approved"))["code"] == "FORBIDDEN"
    assert shoot_rpc("decide_shoot_plan_revision", tb, decision(b_approval, "approved"))["ok"]
    b_save = shoot_rpc("save_approved_shoot", tb, {"p_approval_id": b_approval["id"]})
    assert b_save["ok"]
    b_retry = shoot_rpc("save_approved_shoot", tb, {"p_approval_id": b_approval["id"]})
    assert b_retry["replayed"] and b_retry["shootId"] == b_save["shootId"]
    b_sid = {"p_shoot_id": b_save["shootId"]}
    b_detail = shoot_rpc("get_saved_shoot", tb, b_sid)
    assert b_detail["ok"] and len(b_detail["shots"]) == len(b_detail["links"]) == 24
    assert all(shot["reference_id"] == reference_id for shot in b_detail["shots"])
    assert shoot_rpc("get_saved_shoot", ta, b_sid)["code"] == "NOT_FOUND"
    # Revoke the actual local Auth session, then reuse its signed access JWT.
    # The account and membership still exist; only the session was removed.
    request("/auth/v1/logout?scope=local", ta, "POST", expected=(204,))
    assert shoot_rpc("get_shoot_plan_approval", ta, aid)["code"] == "UNAUTHENTICATED"
    assert shoot_rpc("get_saved_shoot", ta, sid)["code"] == "UNAUTHENTICATED"
    assert shoot_rpc("list_shoot_references", ta, {}) == []
    assert shoot_rpc("list_shoot_reference_media", ta, {}) == []
    assert shoot_rpc("save_approved_shoot", ta, aid)["code"] == "UNAUTHENTICATED"
    assert shoot_rpc("decide_shoot_plan_revision", ta, decision(approved, "approved"))["code"] == "UNAUTHENTICATED"
    print(f"PASS: {checks} real shoot HTTP requests; exact approval, cross-tenant/revoked denial, concurrent save, rejection, invalid child rollback and readback.")


if sys.argv[2] == "shoot":
    ta, tb, te = json.loads(state_path.read_text())
    state_path.unlink()
    fixtures = json.loads(Path(sys.argv[4]).read_text())
    check_shoot_http(ta, tb, te, fixtures)
    sys.exit(0)


assert sys.argv[2] == "verify", "Unexpected test phase"
a, ta, b, tb, editor, te, viewer, tv, oa, ob, ba, bb, checks = json.loads(state_path.read_text())
state_path.unlink()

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
# A different organization owner and a peer editor cannot remove this viewer.
delete("org_members",tb,"?user_id=eq."+viewer)
assert rest("org_members",ta,query="?user_id=eq."+viewer)[0]["role"] == "viewer"
delete("org_members",te,"?user_id=eq."+viewer)
assert rest("org_members",ta,query="?user_id=eq."+viewer)[0]["role"] == "viewer"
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
for table in ["profiles","organizations","org_members","brands"]:
    rest(table,expected=(401,403))
print(f"PASS: {checks} real Auth/PostgREST requests; profile, owner bootstrap, roles, tenant isolation, revoked access, protected fields and anonymous denial.")

# Retain only the existing local sessions in private scratch for the next phase.
state_path.write_text(json.dumps([ta, tb, te]))
