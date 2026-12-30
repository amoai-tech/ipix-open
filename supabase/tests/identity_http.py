"""Exercise real local GoTrue sessions and PostgREST RLS, never hosted."""
import json
from concurrent.futures import ThreadPoolExecutor
import secrets
import sys
import urllib.error
import urllib.request
import uuid
from datetime import date, timedelta
from pathlib import Path

BASE = "http://127.0.0.1:59321"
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
    # Same revoked session must not read or decide Brand DNA.
    absent = {"p_brand_id": "00000000-0000-0000-0000-000000000000"}
    assert shoot_rpc("get_brand_draft_snapshot", ta, absent)["code"] == "UNAUTHENTICATED"
    assert shoot_rpc("get_approved_brand_intelligence", ta, absent)["code"] == "UNAUTHENTICATED"
    assert shoot_rpc("approve_brand_intelligence_draft", ta, absent | {"p_expected_draft_hash": "0"*64})["code"] == "UNAUTHENTICATED"
    print(f"PASS: {checks} real shoot HTTP requests; exact approval, cross-tenant/revoked denial, concurrent save, rejection, invalid child rollback and readback.")


def brand_args(row):
    return {"p_brand_id": row["brand_id"]}


def decide_args(row):
    return brand_args(row) | {"p_expected_draft_hash": row["hash"]}


def brand_read(row, token):
    return shoot_rpc("get_approved_brand_intelligence", token, brand_args(row))


def brand_snapshot(row, token):
    return shoot_rpc("get_brand_draft_snapshot", token, brand_args(row))


def check_brand_http(ta, tb, te, fixtures):
    old_a, old_b, current_a, current_b = (
        fixtures["brand-qa-" + k] for k in ("fashion", "beauty", "jewelry", "home")
    )
    source = json.loads((Path(__file__).parent / "fixtures/brand_intelligence.json").read_text())
    synthetic = {f["fixture_key"]: f for f in source["fixtures"]}

    assert brand_snapshot(current_a, ta)["hash"] == current_a["hash"]
    assert brand_snapshot(current_b, tb)["hash"] == current_b["hash"]
    assert brand_snapshot(current_a, ta)["draft"]["name"] == synthetic["jewelry"]["profile"]["name"]
    assert brand_snapshot(current_b, ta)["code"] == "NOT_FOUND"
    assert brand_snapshot(current_a, te)["code"] == "NOT_FOUND"
    assert brand_read(current_a, tb)["code"] == "NOT_FOUND"
    assert brand_read(current_a, ta)["profile"] is None
    assert brand_read(current_b, tb)["scores"] == []
    for name in ("get_brand_draft_snapshot", "get_approved_brand_intelligence"):
        shoot_rpc(name, None, brand_args(current_a), (401, 403, 404))
    stage = brand_args(current_a) | {
        "p_workflow_run_id": "untrusted",
        "p_profile": synthetic["jewelry"]["profile"],
        "p_scores": synthetic["jewelry"]["score_rows"],
        "p_staged_by": str(uuid.uuid4()),
    }
    shoot_rpc("stage_brand_intelligence_draft", ta, stage, (401, 403, 404))
    for table in ("brand_intake_drafts", "brand_profile_approvals", "brand_scores"):
        rest(table, ta, expected=(401, 403, 404))
        insert(table, ta, {}, (401, 403, 404))
    approve = "approve_brand_intelligence_draft"
    reject = "reject_brand_intelligence_draft"
    assert shoot_rpc(approve, tb, decide_args(current_a))["code"] == "FORBIDDEN"
    assert shoot_rpc(approve, te, decide_args(current_a))["code"] == "FORBIDDEN"
    shoot_rpc(approve, None, decide_args(current_a), (401, 403, 404))
    assert shoot_rpc(approve, ta, decide_args(old_a))["code"] == "STALE_DRAFT"
    assert shoot_rpc(reject, tb, decide_args(old_b))["code"] == "STALE_DRAFT"
    assert shoot_rpc(approve, ta, brand_args(current_a) | {"p_expected_draft_hash": "0"*64})["code"] == "STALE_DRAFT"
    check_brand_decisions(ta, tb, current_a, current_b, synthetic)


def check_brand_decisions(ta, tb, current_a, current_b, synthetic):
    approve = "approve_brand_intelligence_draft"
    reject = "reject_brand_intelligence_draft"
    # Two genuine HTTP decisions race on the same exact revision; only one final record.
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: shoot_rpc(approve, ta, decide_args(current_a)), range(2)))
    assert {r["code"] for r in results} == {"APPROVED", "ALREADY_APPROVED"}
    assert results[0]["approvalId"] == results[1]["approvalId"]
    assert shoot_rpc(reject, ta, decide_args(current_a))["code"] == "DECISION_FINALIZED"
    assert brand_snapshot(current_a, ta)["draft"] is None
    saved = brand_read(current_a, ta)
    assert saved["profile"] == synthetic["jewelry"]["profile"]
    assert saved["hash"] == current_a["hash"] and saved["revision"] == current_a["revision"]
    assert sorted(saved["scores"], key=lambda r: r["score_type"]) == sorted(
        synthetic["jewelry"]["score_rows"], key=lambda r: r["score_type"])
    assert eq("brands",ta,current_a["brand_id"])[0]["ai_profile"] == saved["profile"]
    assert shoot_rpc(reject, tb, decide_args(current_b))["code"] == "REJECTED"
    assert shoot_rpc(reject, tb, decide_args(current_b))["code"] == "ALREADY_REJECTED"
    assert shoot_rpc(approve, tb, decide_args(current_b))["code"] == "DECISION_FINALIZED"
    assert brand_snapshot(current_b, tb)["draft"] is None
    assert brand_read(current_b, tb)["profile"] is None and brand_read(current_b, tb)["scores"] == []
    print(f"PASS: {checks} real Brand DNA HTTP requests; exact hash, tenant isolation, stale revision, concurrent approval, replay, rejection and readback.")


if sys.argv[2] == "brand":
    ta, tb, te, _ = json.loads(state_path.read_text())
    check_brand_http(ta, tb, te, json.loads(Path(sys.argv[4]).read_text()))
    sys.exit(0)


if sys.argv[2] == "shoot":
    ta, tb, te, _ = json.loads(state_path.read_text())
    fixtures = json.loads(Path(sys.argv[4]).read_text())
    check_shoot_http(ta, tb, te, fixtures)
    sys.exit(0)


def check_booking_http(ta, tb, te, tv, fixture):
    """Owner B books, editor E approves, V runs another company, A's session is revoked."""
    day = date.today() + timedelta(days=60)

    def submit(token, key, start=10, **extra):
        return shoot_rpc("submit_booking_request", token, {
            "p_resource_id": fixture["studio"], "p_starts_at": f"{day}T{start}:00:00-05:00",
            "p_ends_at": f"{day}T{start + 2}:00:00-05:00", "p_price_minor": 80000, "p_currency": "USD",
            "p_price_expires_at": f"{day}T00:00:00Z", "p_idempotency_key": key} | extra)

    def decide(token, row, key="http-yes", decision="approved"):
        return shoot_rpc("decide_booking_request", token, {
            "p_request_id": row["requestId"], "p_revision": row["revision"],
            "p_proposal_hash": row["proposalHash"], "p_decision": decision, "p_idempotency_key": key})

    def read(token, row):
        return shoot_rpc("get_booking_request", token, {"p_request_id": row["requestId"]})

    # The studio is added the way a person adds it; the same click sent twice at once is one studio.
    studio = {"p_name": "HTTP QA studio", "p_time_zone": "America/Bogota",
              "p_hours": [{"weekday": n, "opens": "08:00", "closes": "20:00"} for n in range(1, 8)]}
    with ThreadPoolExecutor(max_workers=2) as pool:
        added = list(pool.map(lambda token: shoot_rpc("save_booking_space", token, studio), [tb, te]))
    assert sorted(item.get("code", "added") for item in added) == ["NAME_TAKEN", "added"], added
    assert added[0]["resourceId"] == added[1]["resourceId"]
    fixture["studio"] = added[0]["resourceId"]
    block = {"p_resource_id": fixture["studio"], "p_starts_at": f"{day}T18:00:00-05:00", "p_ends_at": f"{day}T19:00:00-05:00"}
    # Another company cannot see, change or block it, and may use the same name.
    assert shoot_rpc("list_booking_spaces", tv, {})["spaces"] == []
    assert shoot_rpc("save_booking_space", tv, studio | {"p_resource_id": fixture["studio"], "p_expected_revision": 1})["code"] == "NOT_FOUND"
    assert shoot_rpc("block_booking_space", tv, block)["code"] == "NOT_FOUND"
    early = shoot_rpc("block_booking_space", tb, block | {"p_starts_at": f"{day}T06:00:00-05:00", "p_ends_at": f"{day}T07:00:00-05:00"})
    unblock = {"p_resource_id": fixture["studio"], "p_block_id": early["blockId"]}
    assert shoot_rpc("unblock_booking_space", tv, unblock)["code"] == "NOT_FOUND"
    # Closures belong to the team: a colleague may reopen what someone else closed.
    assert shoot_rpc("unblock_booking_space", te, unblock)["ok"]
    assert shoot_rpc("save_booking_space", tv, studio)["ok"]
    assert shoot_rpc("save_booking_space", ta, studio)["code"] == shoot_rpc("list_booking_spaces", ta, {})["code"] == "UNAUTHENTICATED"
    for name, body in [("save_booking_space", studio), ("block_booking_space", block), ("list_booking_spaces", {}),
                       ("unblock_booking_space", {"p_resource_id": fixture["studio"], "p_block_id": fixture["studio"]})]:
        shoot_rpc(name, None, body, (401, 403, 404))
    # Closing the studio while someone approves a booking for it: one of them wins, never both.
    rival = submit(tb, "http-rival", start=18)
    with ThreadPoolExecutor(max_workers=2) as pool:
        approving = pool.submit(decide, te, rival, "http-rival-yes")
        closing = pool.submit(shoot_rpc, "block_booking_space", tb, block)
        outcome = (approving.result().get("code", "held"), closing.result().get("code", "blocked"))
    assert outcome in [("held", "ACTIVE_RESERVATION"), ("UNAVAILABLE", "blocked")], outcome

    # The same click sent twice at once is one request.
    with ThreadPoolExecutor(max_workers=2) as pool:
        twice = list(pool.map(lambda _: submit(tb, "http-one", p_shoot_id=fixture["shoot"]), range(2)))
    assert twice[0]["requestId"] == twice[1]["requestId"]
    assert {item["replayed"] for item in twice} == {True, False}
    first, second = twice[0], submit(te, "http-two", start=11)
    assert second["ok"]

    # Another company, a revoked session and a signed-out visitor get nowhere.
    assert submit(tv, "http-foreign")["code"] == "NOT_FOUND"
    assert submit(tv, "http-foreign", p_shoot_id=fixture["shoot"])["code"] == "NOT_FOUND"
    assert decide(tv, first)["code"] == read(tv, first)["code"] == "NOT_FOUND"
    assert submit(ta, "x")["code"] == decide(ta, first)["code"] == read(ta, first)["code"] == "UNAUTHENTICATED"
    answer = {"p_request_id": first["requestId"], "p_revision": 1, "p_response": "accepted",
              "p_evidence_ref": "email from the studio", "p_idempotency_key": "http-answer"}
    assert shoot_rpc("record_booking_response", tv, answer)["code"] == "NOT_FOUND"
    for name, body in [("submit_booking_request", {"p_resource_id": fixture["studio"], "p_starts_at": f"{day}T10:00:00Z",
                          "p_ends_at": f"{day}T11:00:00Z", "p_price_minor": 1, "p_currency": "USD",
                          "p_price_expires_at": f"{day}T00:00:00Z", "p_idempotency_key": "x"}),
                       ("decide_booking_request", {"p_request_id": first["requestId"], "p_revision": 1,
                          "p_proposal_hash": first["proposalHash"], "p_decision": "approved", "p_idempotency_key": "x"}),
                       ("record_booking_response", answer), ("get_booking_request", {"p_request_id": first["requestId"]})]:
        shoot_rpc(name, None, body, (401, 403, 404))
    assert shoot_rpc("record_booking_response", tb, answer)["code"] == "NO_ACTIVE_HOLD"

    # Two people approve overlapping requests at once: exactly one gets the studio.
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda job: decide(*job), [(te, first), (tb, second)]))
    assert sorted(r.get("status") or r["code"] for r in results) == ["UNAVAILABLE", "held"], results
    won, lost = (first, second) if results[0]["ok"] else (second, first)
    assert read(tb, won)["status"] == "held" and read(te, lost)["status"] == "pending"
    # Two people approve the same request at once: one decision.
    third = submit(tb, "http-three", start=15)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda token: decide(token, third, "http-same"), [tb, te]))
    assert sorted(r.get("status") or r["code"] for r in results) == ["ALREADY_DECIDED", "held"], results

    confirmed = shoot_rpc("record_booking_response", tb, answer | {"p_request_id": won["requestId"]})
    assert confirmed["status"] == "confirmed"
    saved = read(te, won)
    assert saved["status"] == "confirmed" and saved["resourceName"] == "HTTP QA studio"
    listed, = (row for row in shoot_rpc("list_booking_spaces", te, {})["spaces"] if row["resourceId"] == fixture["studio"])
    assert listed["hours"] == studio["p_hours"]
    assert won["requestId"] in [b["requestId"] for b in listed["booked"] if b["status"] == "confirmed"]
    assert (saved["priceMinor"], saved["currency"], saved["timeZone"]) == (80000, "USD", "America/Bogota")
    assert saved["proposalHash"] == won["proposalHash"]
    assert read(tb, first)["shootId"] == fixture["shoot"] and read(tb, second)["shootId"] is None
    assert decide(tb, won, "http-cancel", "rejected")["status"] == "rejected"
    assert decide(te, lost, "http-retry")["status"] == "held"
    print(f"PASS: {checks} real booking HTTP requests; studio added once, closing against approving, one request per click, one winner per slot, tenant/revoked/anonymous denial, confirmation, cancellation and readback.")


if sys.argv[2] == "booking":
    check_booking_http(*json.loads(state_path.read_text()), json.loads(Path(sys.argv[4]).read_text()))
    state_path.unlink()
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
state_path.write_text(json.dumps([ta, tb, te, tv]))
