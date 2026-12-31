"""Call the real brand MCP function on the disposable local stack, never hosted.

Real Auth, OAuth approval, audience hook, RLS and Edge Runtime. Tokens are never printed.
"""
import base64
import hashlib
import hmac
import json
import secrets
import shutil
import subprocess  # nosec B404 - only openssl, with fixed arguments, on a local test key
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

BASE = "http://127.0.0.1:59321"
MCP = BASE + "/functions/v1/mcp"
CALLBACK = "http://127.0.0.1:3010/mcp-callback"  # the smoke script allowlists this one
status = json.loads(Path(sys.argv[1]).read_text())
assert status["API_URL"].rstrip("/") == BASE, "Unexpected API target"
key = status.get("PUBLISHABLE_KEY") or status.get("ANON_KEY")
signing_key = Path(sys.argv[2])
openssl = shutil.which("openssl")
assert openssl, "openssl is required"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def http(url, headers=None, data=None, method=None):
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with opener.open(req, timeout=60) as response:
            return response.status, response.headers, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.headers, error.read()


def api(path, token=None, method="GET", data=None, expected=(200,)):
    headers = {"apikey": key, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    code, _, body = http(BASE + path, headers,
                         None if data is None else json.dumps(data).encode(), method)
    assert code in expected, f"{method} {path.split('?')[0]}: HTTP {code}, expected {expected}"
    return json.loads(body) if body else None


def signup(label):
    email = f"mcp-{label}@example.com"
    password = secrets.token_urlsafe(24)
    api("/auth/v1/signup", method="POST", data={"email": email, "password": password},
        expected=(200, 201))
    session = api("/auth/v1/token?grant_type=password", method="POST",
                  data={"email": email, "password": password})
    return session["user"]["id"], session["access_token"]


def company(label, names):
    uid, token = signup(label)
    org = str(uuid.uuid4())
    api("/rest/v1/organizations", token, "POST",
        {"id": org, "owner_id": uid, "name": label, "slug": "mcp-" + org, "type": "agency"},
        (201,))
    for name in names:
        api("/rest/v1/brands", token, "POST",
            {"id": str(uuid.uuid4()), "name": name, "org_id": org, "user_id": uid}, (201,))
    return uid, token


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def grant(**form):
    code, _, body = http(
        BASE + "/auth/v1/oauth/token",
        {"apikey": key, "Content-Type": "application/x-www-form-urlencoded"},
        urllib.parse.urlencode(form).encode())
    assert code == 200, f"token: HTTP {code}"
    return json.loads(body)


def approve(client_id, user_token):
    return consent(client_id, user_token)["access_token"]


def consent(client_id, user_token):
    """The person presses Allow: the same calls the consent page makes."""
    verifier = secrets.token_urlsafe(48)
    query = urllib.parse.urlencode({
        "response_type": "code", "client_id": client_id, "redirect_uri": CALLBACK,
        "code_challenge": b64(hashlib.sha256(verifier.encode()).digest()),
        "code_challenge_method": "S256", "state": "s"})
    code, headers, _ = http(f"{BASE}/auth/v1/oauth/authorize?{query}", {"apikey": key})
    assert code in (302, 303), f"authorize: HTTP {code}"
    request_id = urllib.parse.parse_qs(
        urllib.parse.urlsplit(headers["Location"]).query)["authorization_id"][0]
    api(f"/auth/v1/oauth/authorizations/{request_id}", user_token)
    back = api(f"/auth/v1/oauth/authorizations/{request_id}/consent", user_token, "POST",
               {"action": "approve"})["redirect_url"]
    once = urllib.parse.parse_qs(urllib.parse.urlsplit(back).query)["code"][0]
    return grant(grant_type="authorization_code", code=once, client_id=client_id,
                 redirect_uri=CALLBACK, code_verifier=verifier)


def register(redirect_uri):
    return api("/auth/v1/oauth/clients/register", method="POST", expected=(200, 201), data={
        "client_name": "mcp-smoke", "redirect_uris": [redirect_uri],
        "token_endpoint_auth_method": "none"})["client_id"]  # nosec B105 B106 - public client


def mcp(token, method, params=None, pad=0):
    headers = {"Content-Type": "application/json",
               "Accept": "application/json, text/event-stream",
               "MCP-Protocol-Version": "2025-06-18"}
    if token:
        headers["Authorization"] = "Bearer " + token
    # Every request uses id 1, so a server shared between callers would mix answers up.
    message = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    if pad:
        message["params"] = {**message["params"], "pad": "x" * pad}
    code, response_headers, body = http(MCP, headers, json.dumps(message).encode(), "POST")
    if code != 200:
        return code, response_headers, None
    text = body.decode()
    if "text/event-stream" in response_headers.get("Content-Type", ""):
        text = next(line[5:] for line in text.splitlines() if line.startswith("data:"))
    return code, response_headers, json.loads(text).get("result")


def brands(token):
    code, _, result = mcp(token, "tools/call", {"name": "show_brand_profile", "arguments": {}})
    assert code == 200, f"tools/call: HTTP {code}"
    return result


def resign(token, **changes):
    """The same token with other claims, signed with the local stack's own key."""
    header, payload, _ = token.split(".")
    claims = json.loads(base64.urlsafe_b64decode(payload + "==")) | changes
    signed = header + "." + b64(json.dumps(claims).encode())
    with tempfile.NamedTemporaryFile() as message:
        message.write(signed.encode())
        message.flush()
        # Fixed openssl arguments, no shell: the key and file are this run's own scratch files.
        command = [openssl, "dgst", "-sha256", "-sign", str(signing_key), message.name]
        # nosemgrep: python.lang.security.audit.dangerous-subprocess-use-audit.dangerous-subprocess-use-audit, python.lang.security.audit.dangerous-subprocess-use-tainted-env-args.dangerous-subprocess-use-tainted-env-args, python_exec_rule-subprocess-call-array
        der = subprocess.check_output(command)  # nosec B603
    # DER SEQUENCE of two INTEGERs to the 64 bytes a JWT carries.
    r_end = 4 + der[3]
    r, s = der[4:r_end], der[r_end + 2:]
    raw = b"".join(part.lstrip(b"\0").rjust(32, b"\0") for part in (r, s))
    return signed + "." + b64(raw)


def draft(token, brand, expect_error=False, **request):
    code, _, result = mcp(token, "tools/call", {
        "name": "draft_shoot_plan",
        "arguments": {"brand": brand, "channels": ["instagram_feed"], **request}})
    assert code == 200, f"draft: HTTP {code}"
    assert bool(result.get("isError")) == expect_error, result["content"][0]["text"][:300]
    return result["content"][0]["text"] if expect_error else result["structuredContent"]


def tools_once_drafting(token, count=5):
    """The function restarts with the tool on."""
    for _ in range(60):
        try:
            code, _, result = mcp(token, "tools/list")
            if code == 200 and len(result["tools"]) == count:
                return result
        except OSError:
            pass
        time.sleep(2)
    raise SystemExit("Drafting tool did not appear")


def psql(statement, database="postgres", user="postgres", **values):
    """In the disposable database container this run started."""
    docker = shutil.which("docker")
    assert docker, "docker is required"
    named = [part for name, value in values.items() for part in ("-v", f"{name}={value}")]
    # Fixed command, no shell: the container name comes from the smoke script, not a person.
    command = [docker, "exec", "-i", sys.argv[3], "psql", "-h", "127.0.0.1", "-qAtU", user, "-d", database,
               "-v", "ON_ERROR_STOP=1", *named]
    sql = statement.encode()
    # nosemgrep: python.lang.security.audit.dangerous-subprocess-use-audit.dangerous-subprocess-use-audit, python.lang.security.audit.dangerous-subprocess-use-tainted-env-args.dangerous-subprocess-use-tainted-env-args, python_exec_rule-subprocess-call-array
    return subprocess.run(command, input=sql, check=True, stdout=subprocess.PIPE).stdout  # nosec B603


def business_data():
    """A fingerprint of every row in the business tables, so an update shows too."""
    return psql("""select tablename, query_to_xml(format(
        'select count(*), md5(string_agg(t::text, chr(10) order by t::text)) from %I.%I t',
        schemaname, tablename), true, true, '') from pg_tables
        where schemaname in ('public', 'shoot') order by schemaname, tablename;""")


def remove_member(uid):
    psql("delete from public.org_members where user_id = :'uid';", uid=uid)


def approve_brand_dna(token):
    """Stage the synthetic profile as the server would, then approve it as the person."""
    fixture = json.loads((Path(__file__).parent / "fixtures/brand_intelligence.json").read_text())
    fixture = fixture["fixtures"][0]
    uid = api("/auth/v1/user", token)["id"]
    brand = api("/rest/v1/brands?select=id", token)[0]["id"]
    draft_hash = psql(
        "select ipix_private.stage_brand_intelligence_draft("
        ":'brand', 'draft-tool', :'profile', :'scores', :'uid')->>'draftHash';",
        brand=brand, uid=uid, profile=json.dumps(fixture["profile"]),
        scores=json.dumps(fixture["score_rows"])).decode().strip()
    done = api("/rest/v1/rpc/approve_brand_intelligence_draft", token, "POST",
               {"p_brand_id": brand, "p_expected_draft_hash": draft_hash})
    assert done["ok"], done
    return fixture["profile"]


def check_quantities_and_brand_dna(a, b, profile):
    """What the person asked for is planned, and the brand's approved profile comes with it."""
    def lines(**request):
        plan = draft(a, "Maaji", **request)["plan"]
        return [row["quantity"] for row in plan["deliverablesResult"]["deliverables"]], plan

    both = ["instagram_feed", "instagram_reel"]
    assert lines(imageCount=10)[0] == [10]
    assert lines(channels=both, imageCount=30, videoCount=5)[0] == [30, 5]
    counts, plan = lines(imageCount=30, videoCount=5)
    assert counts == [30] and any("5 videos requested" in gap for gap in plan["missingInputs"])
    assert any("10 \u00d7 instagram_feed" in warning for warning in lines()[1]["warnings"])
    for wrong in (-5, 0, 501, 2.5):
        draft(a, "Maaji", True, imageCount=wrong)

    without = draft(a, "Maaji")
    assert without["brandDna"] is None and "no approved Brand DNA" in without["note"]
    answer = draft(b, "Bravo")
    assert answer["brandDna"]["targetAudience"] == profile["targetAudience"]["value"]
    assert answer["brandDna"]["mood"] == profile["visualIdentity"]["mood"] and "note" not in answer
    assert "SYNTHETIC QA" not in json.dumps(answer), "evidence left the database"
    assert draft(a, "Bravo", True) == "Your company has no brand with that name."

    # The person stays in the chat: a draft never links to another page.
    linked = json.dumps(draft(a, "Maaji", channels=both, imageCount=30))
    assert "sendLink" not in linked and "/oauth/" not in linked, linked


def check_drafting():
    """Run with the tool switched on: real sign-in, membership, RLS and reference library."""
    uid, a_token = company("draft-a", ["Maaji", "Twice", "Twice"])
    _, b_token = company("draft-b", ["Bravo"])
    _, nobody = signup("draft-none")
    app = register(CALLBACK)
    session = consent(app, b_token)
    a, b, lone = approve(app, a_token), session["access_token"], approve(app, nobody)

    profile = approve_brand_dna(b_token)
    before = business_data()
    result = tools_once_drafting(a)
    tool = next(row for row in result["tools"] if row["name"] == "draft_shoot_plan")
    assert tool["annotations"]["readOnlyHint"] is True
    assert sorted(tool["inputSchema"]["required"]) == ["brand", "channels"]
    # The shot library matches these exactly: the assistant is told its words, and no others pass.
    fields = tool["inputSchema"]["properties"]
    # Costs are in cents and the ceiling is not; unsaid, $5,000 was sent as 500000.
    assert "not cents" in fields["budgetCeiling"]["description"]
    # Every assistant reads this, also a private copy whose own instructions are older.
    assert "again for each change" in tool["description"]
    # Told only in the tool's own text, a ceiling came without its currency four times on staging.
    assert "currency USD" in fields["budgetCeiling"]["description"]
    assert "Required whenever budgetCeiling" in fields["currency"]["description"]
    assert "ask them that one question" in fields["channels"]["description"], "a channel nobody named would be guessed"
    miami = {"location": "Miami", "imageCount": 12, "shootDays": 1, "budgetCeiling": 4000}
    miami |= {"channels": ["website"], "currency": "USD"}
    for images in (12, 8):  # A change is a new draft that keeps what the person said before.
        asked = draft(a, "Maaji", **{**miami, "imageCount": images})["plan"]
        assert asked["budgetCeiling"] == 4000, "the ceiling was lost"
        assert asked["deliverablesResult"]["totalAssets"] == images
    assert "clothing" in fields["productCategory"]["enum"]
    assert "full_body" in fields["modelType"]["enum"]
    draft(a, "Maaji", True, productCategory="Swimwear / fashion")
    draft(a, "Maaji", True, modelType="2 models")
    worded = draft(a, "Maaji", productCategory="clothing", modelType="full_body")["plan"]
    assert worded["shotListResult"]["shots"], "library words find no shots"

    def budget(minor, **more):
        return {"currency": "USD", "budgetCeiling": 5000,
                "expenses": [{"label": "Crew", "amountMinor": minor}], **more}

    for minor, over in ((480_000, False), (500_000, False), (550_000, True)):
        answer = draft(a, "Maaji", brief="Summer swimwear campaign", **budget(minor))
        plan = answer["plan"]
        assert answer["brand"] == "Maaji" and answer["saved"] is False
        assert plan["shotListResult"]["shots"], "no shots from the reference library"
        assert plan["budgetResult"]["total"] == minor / 100
        assert any("above ceiling" in gap for gap in plan["missingInputs"]) == over
        # What an assistant supplies is never the person's confirmation.
        assert plan["status"] == "needs_input"
        assert plan["budgetResult"]["expensesSource"] == "model"
        costs = answer["costs"]
        assert costs["lines"] == [f"Crew: USD {minor / 100:,.2f}"]
        assert costs["total"] == f"USD {minor / 100:,.2f}"
        assert ("overBudget" in costs) == over

    check_quantities_and_brand_dna(a, b, profile)
    assert "more than one" in draft(a, "Twice", True)
    unknown = draft(a, "Nobody's brand", True)
    assert draft(b, "Maaji", True) == unknown, "another company's brand must look unknown"
    assert draft(a, "Bravo", True) == unknown
    assert draft(b, "Bravo")["brand"] == "Bravo"
    assert "membership" in draft(lone, "Maaji", True)
    for forged in ({"org_id": str(uuid.uuid4())}, {"brandDnaSummary": "Approved"},
                   {"channels": ["billboard"]}):
        draft(a, "Maaji", True, **forged)
    assert "needs its currency, such as 4000 USD" in draft(a, "Maaji", True, budgetCeiling=5000)
    assert draft(a, "Maaji", True, scheduleStartDate="2027-06-02", scheduleEndDate="2027-06-01"
                 ) == "Schedule end date cannot precede start date"
    mixed = draft(a, "Maaji", **budget(480_000, rates={"crewDayRate": 100}))["plan"]["budgetResult"]
    assert "total" not in mixed and mixed["status"] == "needs_input", "two budget methods at once"
    code, _, _ = mcp(None, "tools/call", {"name": "draft_shoot_plan", "arguments": {}})
    assert code == 401, f"no token: HTTP {code}"
    code, _, _ = mcp(a_token, "tools/call", {"name": "draft_shoot_plan", "arguments": {}})
    assert code == 401, f"ordinary sign-in token: HTTP {code}"

    with ThreadPoolExecutor(8) as pool:
        names = list(pool.map(lambda pair: draft(*pair)["brand"], [(a, "Maaji"), (b, "Bravo")] * 10))
    assert names == ["Maaji", "Bravo"] * 10, "Cross-company answer"

    # A person stays connected for longer than one token lasts.
    fresh = grant(grant_type="refresh_token", refresh_token=session["refresh_token"],
                  client_id=app)["access_token"]
    assert fresh != b and draft(fresh, "Bravo")["brand"] == "Bravo", "refreshed sign-in"
    assert business_data() == before, "drafting changed a business record"

    # A session that ends halfway reads an empty library: a failure, not a plan without shots.
    psql("""alter table shoot.shot_type_references rename to kept;
        create table shoot.shot_type_references (like shoot.kept);""")
    empty = draft(a, "Maaji", True)
    psql("""drop table shoot.shot_type_references;
        alter table shoot.kept rename to shot_type_references;""")
    assert empty == "Unable to draft this plan. Try again later."
    assert draft(a, "Maaji")["plan"]["shotListResult"]["shots"], "library restored"

    remove_member(uid)
    assert "membership" in draft(a, "Maaji", True), "removed member still drafts"
    print("PASS: drafting tool switched on: requested quantities, approved Brand DNA, "
          "budget at, under and over the ceiling, two companies, "
          "removed member, forged input and tokens, refreshed sign-in, empty library, no writes.")


ORIGIN = "http://127.0.0.1:59330"  # the form's own page


def send(token, body, origin=ORIGIN, method="POST"):
    """What the review page will do: the person's own sign-in, straight to the consent service."""
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if origin:
        headers["Origin"] = origin
    code, answer, raw = http("http://127.0.0.1:59330/oauth/shoot-plans", headers,
                             json.dumps(body).encode() if method == "POST" else None, method)
    allowed = answer.get("Access-Control-Allow-Origin")
    assert allowed == (ORIGIN if origin == ORIGIN else None), "cross-origin access"
    return code, json.loads(raw) if raw else None


def plan_request(brand, minor=480_000, **changes):
    text = {name: "Confirmed " + name for name in (
        "shootName", "objective", "location", "lighting", "setBackground", "talent", "crew",
        "studio", "equipment")}
    return {"brandId": brand, "idempotencyKey": str(uuid.uuid4()), "request": {
        "channels": ["shopify"], "shootType": "ecommerce_pdp", "mediaType": "photo",
        "scheduleStartDate": "2027-06-01", "scheduleEndDate": "2027-06-02", "currency": "USD",
        "budgetCeiling": 5000, "expenses": [{"label": "Crew", "amountMinor": minor}],
        **text, **changes}}


def rpc(name, token, **data):
    return api("/rest/v1/rpc/" + name, token, "POST", data)


def check_direct_calls(uid, person, other, brand):
    """The database function is public, so calling it directly must not skip the service's checks."""
    def direct(token, payload, signing_key=None):
        text = json.dumps(payload)
        signature = hmac.new(signing_key.encode(), text.encode(), "sha256").hexdigest() \
            if signing_key else "0" * 64
        return rpc("submit_shoot_plan_proposal", token, p_payload=text, p_signature=signature)

    signing_key = sys.argv[4]
    forged = plan_request(brand) | {"actorId": uid, "plan": {"status": "complete"}}
    # Off: even a correct signature is refused, and the service cannot store either.
    assert direct(person, forged, signing_key)["code"] == "DISABLED"
    assert send(person, plan_request(brand))[0] == 503
    psql("select vault.create_secret(:'key', 'shoot_plan_signing_key');", key=signing_key)
    assert direct(person, forged)["code"] == "UNSIGNED"
    assert direct(person, forged, "x" * 64)["code"] == "UNSIGNED"
    assert direct(other, forged, signing_key)["code"] == "FORBIDDEN", "sent as someone else"
    code, _, _ = http(BASE + "/rest/v1/rpc/submit_shoot_plan_proposal",
                      {"apikey": key, "Content-Type": "application/json"},
                      b'{"p_payload":"{}","p_signature":""}', "POST")
    assert code in (401, 403, 404), f"no sign-in: HTTP {code}"


def check_send_and_save():
    """The person sends a plan, then approves and saves exactly what was stored."""
    uid, person = company("send-a", ["Maaji"])
    _, other = company("send-b", ["Bravo"])
    brand = api("/rest/v1/brands?select=id", person)[0]["id"]
    check_direct_calls(uid, person, other, brand)

    body = plan_request(brand, 500_000)
    with ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(lambda _: send(person, body), range(4)))
    assert answers[0][0] == 200, answers[0]
    assert all(answer == answers[0] for answer in answers), "a repeated send made a second proposal"
    sent = answers[0][1]
    psql("update shoot.shot_type_references set description = description || ' (new)';")
    assert send(person, body) == answers[0], "a retry must survive a change to the library"
    changed = body | {"request": body["request"] | {"location": "Elsewhere"}}
    assert send(person, changed) == (409, {"code": "IDEMPOTENCY_CONFLICT"})

    approval = {"p_approval_id": sent["approvalId"]}
    stored = rpc("get_shoot_plan_approval", person, **approval)
    assert stored["status"] == "pending" and stored["hashMatches"] and stored["isCurrent"]
    assert stored["plan"]["budgetResult"]["total"] == 5000
    assert stored["plan"]["budgetResult"]["expensesSource"] == "operator"
    assert stored["plan"]["request"] == body["request"] and stored["plan"]["brandDna"] is None
    assert rpc("save_approved_shoot", person, **approval)["code"] == "NOT_APPROVED"
    assert rpc("get_shoot_plan_approval", other, **approval)["code"] == "FORBIDDEN"

    decision = {**approval, "p_revision": sent["revision"], "p_plan_hash": sent["planHash"],
                "p_decision": "approved", "p_idempotency_key": "send"}
    app_token = approve(register(CALLBACK), person)
    assert rpc("decide_shoot_plan_revision", app_token, **decision)["code"] == "FORBIDDEN"
    assert rpc("decide_shoot_plan_revision", person, **decision)["ok"]
    saved, again = (rpc("save_approved_shoot", person, **approval) for _ in range(2))
    assert saved["ok"] and again["replayed"] and saved["shootId"] == again["shootId"]
    shoot = rpc("get_saved_shoot", person, p_shoot_id=saved["shootId"])
    assert shoot["shoot"]["estimated_budget"] == 5000 and shoot["shots"]
    return uid, person, other, app_token, brand


def check_change(person, brand):
    """What "Change this plan" does: send the new version, then close the earlier one."""
    def sent(images, minor=480_000):
        code, answer = send(person, plan_request(brand, minor, imageCount=images))
        assert code == 200, answer
        return answer

    def decide(plan, decision, note=None):
        return rpc("decide_shoot_plan_revision", person, p_approval_id=plan["approvalId"],
                   p_revision=plan["revision"], p_plan_hash=plan["planHash"], p_decision=decision,
                   p_idempotency_key="review-" + decision, p_note=note)

    first = sent(30)
    # Two changes to the same plan at once: exactly one closes it, the other is withdrawn.
    versions = [sent(20), sent(24)]
    with ThreadPoolExecutor(2) as pool:
        closed = list(pool.map(lambda new: decide(
            first, "changes_requested", "Replaced by " + new["approvalId"]), versions))
    assert sorted(answer["ok"] for answer in closed) == [False, True], closed
    kept, late = versions if closed[0]["ok"] else versions[::-1]
    assert decide(late, "cancelled")["ok"]
    for old in (first, late):
        assert not decide(old, "approved")["ok"], "an earlier version was approved"
        assert rpc("save_approved_shoot", person,
                   p_approval_id=old["approvalId"])["code"] == "NOT_APPROVED"
    assert decide({**kept, "planHash": first["planHash"]}, "approved")["code"] == "STALE_REVISION"
    assert decide(kept, "approved")["ok"]
    with ThreadPoolExecutor(4) as pool:
        saves = list(pool.map(lambda _: rpc(
            "save_approved_shoot", person, p_approval_id=kept["approvalId"]), range(4)))
    assert len({save["shootId"] for save in saves}) == 1, "one approval saved two shoots"
    shoot = rpc("get_saved_shoot", person, p_shoot_id=saves[0]["shootId"])
    images = 20 if kept is versions[0] else 24
    assert sum(row["quantity"] for row in shoot["deliverables"]) == images


def check_send_refusals(uid, person, other, app_token, brand):
    code, answer = send(person, plan_request(brand, 550_000))
    assert code == 422 and any("above ceiling" in gap for gap in answer["problems"]), answer
    code, answer = send(person, plan_request(brand, location=None))
    assert code == 422 and answer["code"] == "INVALID_INPUT", answer
    incomplete = plan_request(brand)
    del incomplete["request"]["location"]
    assert send(person, incomplete)[1] == {"code": "INCOMPLETE_PLAN", "problems": ["location"]}
    for forged in ({"status": "complete"}, {"brandDnaSummary": "Approved"},
                   {"budgetResult": {"status": "ok", "total": 1}}):
        assert send(person, plan_request(brand, **forged))[1]["code"] == "INVALID_INPUT"
    assert send(person, plan_request(brand) | {"plan": {}})[0] == 422
    code, _, _ = http("http://127.0.0.1:59330/oauth/shoot-plans",
                      {"Origin": ORIGIN, "Authorization": "Bearer " + person},
                      b" " * (300 * 1024), "POST")
    assert code == 413, f"oversized request: HTTP {code}"

    for token, status in ((app_token, 403), (other, 403), (None, 401), ("not-a-token", 401)):
        assert send(token, plan_request(brand))[0] == status, "wrong caller was not refused"
    assert send(person, plan_request(str(uuid.uuid4())))[0] == 403
    for origin in (None, "https://example.test", "null"):
        assert send(person, plan_request(brand), origin)[0] == 403, f"origin {origin}"
    assert send(None, None, method="OPTIONS")[0] == 204
    assert send(person, None, method="GET")[0] == 405

    viewer, viewer_token = signup("send-viewer")
    psql("insert into public.org_members(org_id, user_id, role) "
         "select org_id, :'uid', 'viewer' from public.brands where id = :'brand';",
         uid=viewer, brand=brand)
    assert send(viewer_token, plan_request(brand))[0] == 403, "a viewer sent a plan"

    check_change(person, brand)
    # One went through before that, three in it; the hour allows twenty.
    codes = [send(person, plan_request(brand))[0] for _ in range(17)]
    assert codes == [200] * 16 + [429], codes
    remove_member(uid)
    assert send(person, plan_request(brand))[0] == 403, "a removed member sent a plan"
    api("/auth/v1/logout?scope=global", person, "POST", expected=(204,))
    assert send(person, plan_request(brand))[0] == 401, "a signed-out person sent a plan"
    print("PASS: send for review on the real consent image: direct database calls, repeat, approve, save and read back, "
          "change by two people at once, "
          "ceiling, forged input, app token, viewer, other company, removed member, origins, limit.")


def check_booking():
    """A Bot finds and drafts; only the signed-in person sends, approves and records the answer."""
    _, person = company("booking-a", [])
    _, other = company("booking-b", [])
    app = register(CALLBACK)
    bot, other_bot = approve(app, person), approve(app, other)

    def tool(token, name, expect_error=False, **arguments):
        code, _, result = mcp(token, "tools/call", {"name": name, "arguments": arguments})
        assert code == 200, f"{name}: HTTP {code}"
        assert bool(result.get("isError")) == expect_error, result["content"][0]["text"][:300]
        return result["content"][0]["text"] if expect_error else result["structuredContent"]

    day = (date.today() + timedelta(days=30)).isoformat()
    when = {"date": day, "startTime": "10:00", "endTime": "16:00"}
    assert tool(bot, "find_studios", **when)["studios"] == []
    hours = [{"weekday": n, "opens": "09:00", "closes": "18:00"} for n in range(1, 8)]
    studio = rpc("save_booking_space", person, p_name="North", p_time_zone="America/New_York",
                 p_hours=hours)["resourceId"]
    assert tool(bot, "find_studios", **when)["studios"] == [
        {"name": "North", "timeZone": "America/New_York", "free": True}]
    late = tool(bot, "draft_studio_booking", studio="North", **{**when, "endTime": "20:00"})
    assert late["free"] is False and "sendLink" not in late
    assert "no studio" in tool(other_bot, "draft_studio_booking", True, studio="North", **when)
    tool(bot, "find_studios", True, **{**when, "endTime": "09:00"})
    tool(bot, "find_studios", True, **{**when, "date": "Friday"})

    before = psql("select count(*) from booking.requests;")
    # A price nobody gave is left out, for the person to fill in.
    bare = tool(bot, "draft_studio_booking", studio="north", **when)
    assert "price" not in bare and "price" not in urllib.parse.urlsplit(bare["sendLink"]).fragment
    draft = tool(bot, "draft_studio_booking", studio="North", price=450.5, currency="USD",
                 priceValidUntil=day, **when)
    link = urllib.parse.urlsplit(draft["sendLink"])
    assert draft["saved"] is False and link.path == "/oauth/booking" and not link.query
    form = dict(urllib.parse.parse_qsl(link.fragment))
    assert form == {"studio": studio, "date": day, "start": "10:00", "end": "16:00",
                    "price": "450.5", "currency": "USD", "priceUntil": day}
    assert psql("select count(*) from booking.requests;") == before, "drafting saved a request"

    def space(token, starts, ends):
        return rpc("find_booking_spaces", token, p_date=day, p_starts=starts, p_ends=ends)["spaces"][0]

    slot = space(person, form["start"], form["end"])
    request = {"p_resource_id": studio, "p_starts_at": slot["startsAt"], "p_ends_at": slot["endsAt"],
               "p_price_minor": 45050, "p_currency": "USD", "p_idempotency_key": str(uuid.uuid4()),
               "p_price_expires_at": space(person, "00:00", "24:00")["endsAt"]}
    assert rpc("submit_booking_request", bot, **request)["code"] == "FORBIDDEN"
    sent = rpc("submit_booking_request", person, **request)
    assert sent["ok"] and tool(bot, "find_studios", **when)["studios"][0]["free"], "sending held it"
    waiting = rpc("list_pending_booking_requests", person)["requests"]
    assert [row["requestId"] for row in waiting] == [sent["requestId"]]
    assert rpc("list_pending_booking_requests", other)["requests"] == [], "another company's request"
    # A changed link cannot reach another company's studio.
    assert rpc("submit_booking_request", other, **request)["code"] == "NOT_FOUND"
    decision = {"p_request_id": sent["requestId"], "p_revision": 1, "p_decision": "approved",
                "p_proposal_hash": sent["proposalHash"], "p_idempotency_key": "smoke:approved"}
    assert rpc("decide_booking_request", bot, **decision)["code"] == "FORBIDDEN"
    assert rpc("decide_booking_request", person, **decision)["status"] == "held"
    assert tool(bot, "find_studios", **when)["studios"][0]["free"] is False
    answer = {"p_request_id": sent["requestId"], "p_revision": 1, "p_response": "accepted",
              "p_evidence_ref": "Email from Ana", "p_idempotency_key": "smoke:accepted"}
    assert rpc("record_booking_response", bot, **answer)["code"] == "FORBIDDEN"
    assert rpc("record_booking_response", person, **answer)["status"] == "confirmed"

    # A name is found as people say it. One that is only close is offered, never picked.
    ids = {name: rpc("save_booking_space", other, p_name=name, p_time_zone="America/Bogota",
                     p_hours=hours)["resourceId"]
           for name in ("iPix  Studio", "North Fashion Studio", "North Loft", "Estúdio Medellín",
                        "Salón Uno", "Salón  Uno", *(f"Set {n}" for n in range(11)))}
    for said, name in (("iPix  Studio", "iPix  Studio"), ("ipix studio", "iPix  Studio"),
                       ("  IPIX   Studio ", "iPix  Studio"),
                       ("north fashion studio", "North Fashion Studio"),
                       # The same letters typed as "o" and a separate accent.
                       (unicodedata.normalize("NFD", "salón uno"), "Salón Uno")):
        found = tool(other_bot, "draft_studio_booking", studio=said, **when)
        assert found["studio"] == name, f"{said!r}: {found}"
        assert dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(found["sendLink"]).fragment))["studio"] == ids[name]
    for said, names in (("North", ["North Fashion Studio", "North Loft"]),
                        ("Estudio Medellin", ["Estúdio Medellín"])):
        found = tool(other_bot, "draft_studio_booking", studio=said, **when)
        assert found["choices"] == names and not {"sendLink", "more"} & found.keys(), f"{said!r}: {found}"
    many = tool(other_bot, "draft_studio_booking", studio="set", **when)
    assert len(many["choices"]) == 10 and many["more"] is True, f"studios left out in silence: {many}"
    assert "no studio" in tool(other_bot, "draft_studio_booking", True, studio="South", **when)
    assert "no studio" in tool(bot, "draft_studio_booking", True, studio="ipix studio", **when)
    print("PASS: studio booking: a Bot finds and drafts for its own company and saves nothing; "
          "the person sends, approves and confirms; the Bot is refused each time.")


def refused(token, why):
    code, headers, _ = mcp(token, "tools/list")
    assert code == 401, f"{why}: HTTP {code}, expected 401"
    assert "resource_metadata=" in headers.get("WWW-Authenticate", ""), f"{why}: no challenge"


def submit(token, expected, data, origin=ORIGIN):
    headers = {"Content-Type": "application/json", "Origin": origin}
    if token:
        headers["Authorization"] = "Bearer " + token
    code, _, raw = http(ORIGIN + "/oauth/brand-intake", headers,
                        json.dumps(data).encode(), "POST")
    assert code == expected, f"intake HTTP {code}, expected {expected}"
    return json.loads(raw)


def check_selected_brand(brand, org, other_org, editor_token, owner_token, other_token):
    selected = brand | {"id": str(uuid.uuid4()), "organizationId": org}
    assert submit(editor_token, 200, selected) == {"id": selected["id"]}
    assert submit(editor_token, 200, selected) == {"id": selected["id"]}
    selected_path = "/rest/v1/brands?id=eq." + selected["id"]
    assert api(selected_path, other_token) == []
    selected_rows = api(selected_path, owner_token)
    assert len(selected_rows) == 1 and selected_rows[0]["org_id"] == org
    submit(editor_token, 403, selected | {"organizationId": other_org})
    return selected


def check_brand_intake():
    """Independent real personal and OAuth sessions, with local-only membership fixtures."""
    owner, ta = company("intake-owner", [])
    _, tb = company("intake-other", [])
    editor, te = signup("intake-editor")
    viewer, tv = signup("intake-viewer")
    org = api("/rest/v1/org_members?select=org_id", ta)[0]["org_id"]
    psql("""insert into public.org_members(org_id,user_id,role)
        values (:'org', :'editor', 'editor'), (:'org', :'viewer', 'viewer');""",
        org=org, editor=editor, viewer=viewer)
    app = approve(register(CALLBACK), ta)
    brand = {"id": str(uuid.uuid4()), "name": "QA intake", "website": "https://maaji.com.co/"}
    assert submit(ta, 200, brand) == {"id": brand["id"]}
    assert submit(ta, 200, brand) == {"id": brand["id"]}
    path = "/rest/v1/brands?id=eq." + brand["id"]
    rows = api(path, ta)
    assert len(rows) == 1 and rows[0]["user_id"] == owner
    assert api(path, tb) == []
    submit(tb, 409, brand)
    submit(ta, 409, brand | {"name": "Changed"})
    editor_brand = brand | {"id": str(uuid.uuid4())}
    assert submit(te, 200, editor_brand) == {"id": editor_brand["id"]}
    assert api("/rest/v1/brands?id=eq." + editor_brand["id"], ta)[0]["user_id"] == editor
    denied = brand | {"id": str(uuid.uuid4())}
    submit(tv, 403, denied)
    submit(app, 403, denied)
    other_org = api("/rest/v1/org_members?select=org_id", tb)[0]["org_id"]
    submit(ta, 403, denied | {"organizationId": other_org})
    selected = check_selected_brand(brand, org, other_org, te, ta, tb)
    remove_member(editor)
    submit(te, 403, selected)
    submit(te, 403, denied)
    submit(None, 401, denied)
    submit("invalid", 401, denied)
    submit(ta, 422, denied | {"website": "http://127.0.0.1"})
    submit(ta, 422, denied | {"org_id": str(uuid.uuid4())})
    submit(ta, 403, denied, "https://untrusted.example")
    for token, actor, target_org in ((tv, viewer, org), (te, editor, org),
                                      (app, owner, org), (ta, owner, other_org)):
        api("/rest/v1/brands", token, "POST",
            {"id": denied["id"], "user_id": actor, "org_id": target_org,
             "name": "Denied direct write", "brand_url": brand["website"]},
            expected=(401, 403))
    assert api("/rest/v1/brands?id=eq." + denied["id"], ta) == []
    assert api("/rest/v1/brands?id=eq." + denied["id"], tb) == []
    assert api(path, ta) == rows
    print("PASS: real consent intake owner/editor, viewer/app/removed denial, retry, conflict and isolation")


if len(sys.argv) == 5 and sys.argv[4] == "brand-intake":
    check_brand_intake()
    raise SystemExit
APPROVALS = "http://127.0.0.1:59330/internal/openbot-approvals"


def openbot(statement, **values):
    """In the stand-in for OpenBot's own database, as its administrator."""
    return psql(statement, database="openbot", user="supabase_admin", **values)


def allowed(person, arguments, **changes):
    """One Allow once that OpenBot is carrying out now, as v1.4.5 stores it before it calls an app."""
    row = {"id": str(uuid.uuid4()), "person": person, "tool": "mcp/ipix-brands/save_shoot_plan",
           "status": "consumed", "decision": "allow_once", "age": "1 second", "done": False,
           "answered_by": person, "decided_by": "person", "behalf": False, **changes}
    openbot("""
        insert into approval_requests (id, owner_user_id, run_id, tool_call_id, action_digest, action,
          status, decision, result, decided_at, consumed_at, completed_at)
        values (:'id', :'person', 'run', :'id', 'digest',
          jsonb_build_object('toolRef', :'tool'::text, 'args', :'args'::jsonb), :'status',
          nullif(:'decision', ''), case when :'done' = 'True' then '{}'::jsonb end,
          now() - :'age'::interval,
          case when :'status' in ('consumed', 'completed') then now() - :'age'::interval end,
          case when :'done' = 'True' then now() end);
        insert into audit_events (actor_user_id, event_type, target_type, target_id, payload, created_at)
        values (:'answered_by', 'approval.person_decided', 'approval', :'id',
          jsonb_build_object('decidedBy', :'decided_by'::text, 'decision', :'decision'::text)
            || case when :'behalf' = 'True' then '{"onBehalfOf": "x"}'::jsonb else '{}'::jsonb end,
          now() - :'age'::interval);""", args=json.dumps(arguments), **row)
    return row["id"]


def finished(approval):
    openbot("update approval_requests set status = 'completed', result = '{}', completed_at = now() "
            "where id = :'id';", id=approval)


def check_openbot_approval():
    """Allow once on OpenBot's card saves one shoot, with exactly the allowed values. Nothing else can."""
    uid, person = company("card-a", ["Maaji"])
    other_uid, other = company("card-b", ["Bravo"])
    app = register(CALLBACK)
    bot, other_bot = approve(app, person), approve(app, other)
    brand = api("/rest/v1/brands?select=id", person)[0]["id"]
    me, them = "ob-" + secrets.token_hex(8), "ob-" + secrets.token_hex(8)

    def plan(name="Maaji Summer", brand_name="Maaji", **changes):
        flat = {**plan_request(brand)["request"], "shootName": name, "imageCount": 20, "expenses": ["Crew: 4800"],
                "total": "USD 4,800.00", **changes}
        labels = {
            "shoot": {"shootName": "Shoot title", "objective": "Objective", "channels": "Channels",
                      "shootType": "Shoot type", "mediaType": "Photo or video",
                      "imageCount": "Number of images"},
            "production": {"scheduleStartDate": "First day", "scheduleEndDate": "Last day", "location": "Location",
                           "lighting": "Lighting", "setBackground": "Background", "studio": "Studio",
                           "talent": "Talent", "crew": "Crew", "equipment": "Equipment"},
            "costs": {"currency": "Currency", "budgetCeiling": "Budget ceiling", "expenses": "Costs"}}
        assert set(flat) == {"total"}.union(*labels.values())
        return {"brand": brand_name, "total": flat["total"], **{
            section: "\n".join(f"{label}: {value}" for key, label in names.items() if flat[key] is not None
                               for value in (flat[key] if isinstance(flat[key], list) else [flat[key]]))
            for section, names in labels.items()}}

    def save(token, arguments):
        code, _, result = mcp(token, "tools/call", {"name": "save_shoot_plan", "arguments": arguments})
        assert code == 200, f"save_shoot_plan: HTTP {code}"
        if result.get("isError"):
            return result["content"][0]["text"]
        return result["structuredContent"]

    def shoots():
        return int(psql("select count(*) from shoot.shoots s join public.brands b on b.id = s.brand_id "
                        "where b.name in ('Maaji', 'Bravo') and s.name like 'Maaji %';"))

    def refused_for_want_of_approval(token, arguments, why):
        answer = save(token, arguments)
        assert isinstance(answer, str) and "no approval" in answer, f"SECURITY: {why}: {answer!r}"
        assert shoots() == expected, f"SECURITY: {why} wrote a shoot"

    listed = next(row for row in mcp(bot, "tools/list")[2]["tools"] if row["name"] == "save_shoot_plan")
    assert listed["annotations"]["destructiveHint"] is True, "OpenBot would not ask by itself"
    expected = shoots()

    # The endpoint answers only the mcp function's key, and the reader's login only its one question.
    question = json.dumps({"userId": uid, "googleId": None, "tool": "ipix-brands/save_shoot_plan"}).encode()
    for headers in ({}, {"x-ipix-approvals-key": "x" * 64}):
        assert http(APPROVALS, headers, question, "POST")[0] == 401
    assert http(APPROVALS, {"x-ipix-approvals-key": sys.argv[4]}, b"{}", "POST")[0] == 400
    for table in ("approval_requests", "audit_events", "accounts"):
        assert openbot("select has_any_column_privilege('ipix_approval_reader', :'t', 'select');",
                       t=table).strip() == b"f", f"the reader can open {table}"

    # Their OpenBot account is not known by email, only by the account they signed in with.
    allowed(me, plan())
    refused_for_want_of_approval(bot, plan(), "an OpenBot person nobody linked")
    openbot("insert into accounts values (:'a', :'uid', 'okta', :'me'), (:'b', :'other', 'okta', :'them');",
            a=me, b=them, uid=uid, other=other_uid, me=me, them=them)
    assert "DISABLED" in save(bot, plan()), "saved before the database held its key"
    psql("select vault.create_secret(:'key', 'openbot_approval_signing_key');", key=sys.argv[4])
    openbot("delete from approval_requests;")

    # None of these is this person's own Allow once, being used now, for exactly these values.
    for why, who, arguments, changes in (
        ("a leftover approval of another plan", me, plan("Maaji Other Plan"), {}),
        ("a budget changed after approval", me, plan(budgetCeiling=9000), {}),
        ("a cost changed after approval", me, plan(expenses=["Crew: 1"]), {}),
        ("a value left off the card", me, plan(talent=None), {}),
        ("another person's approval", them, plan(), {}),
        ("a card still waiting", me, plan(), {"status": "pending", "decision": ""}),
        ("a card allowed but not started", me, plan(), {"status": "approved"}),
        ("Deny", me, plan(), {"status": "denied", "decision": "deny"}),
        ("an approval already finished", me, plan(), {"status": "completed", "done": True}),
        ("an approval with a result", me, plan(), {"done": True}),
        ("an old approval", me, plan(), {"age": "3 minutes"}),
        ("Always allow", me, plan(), {"decision": "allow_always"}),
        ("Allow for this conversation", me, plan(), {"decision": "allow_conversation"}),
        ("a rule's decision", me, plan(), {"decided_by": "policy"}),
        ("somebody else's answer", me, plan(), {"answered_by": them, "behalf": True}),
        ("another tool", me, plan(), {"tool": "mcp/ipix-brands/draft_shoot_plan"}),
        ("a lookalike app", me, plan(), {"tool": "mcp/lookalike/save_shoot_plan"}),
    ):
        allowed(who, arguments, **changes)
        refused_for_want_of_approval(bot, plan(), why)
        openbot("delete from approval_requests;")

    # Exactly the allowed values: one shoot, in the person's name.
    once = allowed(me, plan())
    saved = save(bot, plan())
    assert isinstance(saved, dict) and saved["saved"] and saved["shootName"] == "Maaji Summer", saved
    assert saved["costs"]["total"] == "USD 4,800.00"
    expected += 1
    shoot = rpc("get_saved_shoot", person, p_shoot_id=saved["shootId"])
    assert shoot["shoot"]["name"] == "Maaji Summer" and shoot["shots"]
    assert "code" in rpc("get_saved_shoot", other, p_shoot_id=saved["shootId"])
    proof = psql("select a.decided_by, a.staged_by, a.status, a.workflow_run_id "
                 "from shoot.shoots s join shoot.shoot_plan_approvals a on a.id = s.approval_id "
                 "where s.id = :'id';", id=saved["shootId"]).decode().strip()
    assert proof == f"{uid}|{uid}|approved|openbot:{once}", proof

    # A lost answer tried again, several times at once, returns the same shoot.
    with ThreadPoolExecutor(4) as pool:
        again = list(pool.map(lambda _: save(bot, plan())["shootId"], range(4)))
    assert set(again) == {saved["shootId"]} and shoots() == expected
    refused_for_want_of_approval(bot, plan("Maaji Changed"), "a used approval with other values")
    finished(once)
    # A second card for the same plan says no second shoot was made, and does not make the ten minutes longer.
    assert "note" not in saved
    second = allowed(me, plan())
    twice = save(bot, plan())
    assert twice["shootId"] == saved["shootId"] and "no second one" in twice["note"], twice
    assert shoots() == expected
    assert psql("select count(*) || '|' || count(distinct used_at) from ipix_private.openbot_approvals "
                "where approval_id in (:'a', :'b');", a=once, b=second).strip() == b"2|1"
    finished(second)
    refused_for_want_of_approval(bot, plan(), "a finished approval")

    # Two cards allowed together save their own plans, never each other's; calls at once save each once.
    allowed(me, plan("Maaji First"))
    allowed(me, plan("Maaji Second"))
    with ThreadPoolExecutor(6) as pool:
        both = list(pool.map(lambda n: save(bot, plan(n)), ["Maaji First", "Maaji Second"] * 3))
    expected += 2
    assert [row["shootName"] for row in both] == ["Maaji First", "Maaji Second"] * 3
    assert len({row["shootId"] for row in both}) == 2 and shoots() == expected

    # The chat's own path: a draft over budget offers no save, the edited one offers exactly what to
    # allow, and an edit after Allow once needs a new one.
    words = plan_request(brand)["request"] | {
              "shootName": "Maaji Medellin", "productNames": [f"Swimsuit {n}" for n in range(1, 11)],
              "productCategory": "clothing", "modelType": "full_body", "shootDays": 1,
              "scheduleEndDate": "2027-06-01", "location": "Medellin", "mediaType": "both", "imageCount": 30, "videoCount": 5, "talent": "Two female models",
              "budgetCeiling": 5000, "currency": "USD"}

    def priced(crew, models, **changes):
        given = words | {"channels": ["instagram_feed", "tiktok"], "expenses": [
            {"label": "Crew", "amountMinor": crew}, {"label": "Models", "amountMinor": models}]} | changes
        return draft(bot, "Maaji", **{k: v for k, v in given.items() if v is not None})

    dear = priced(350_000, 200_000)
    assert "save" not in dear and "by USD 500.00" in dear["costs"]["overBudget"], dear["costs"]
    assert "save" not in priced(300_000, 180_050, channels=["shopify"]), "offered a plan that cannot be saved"
    # Complete and within budget, but longer than the card shows: the Bot is told which part to shorten.
    for part, changes in (("shoot", {"brief": "Sun. " * 390, "objective": "Sell. " * 60}),
                          ("production", {"lighting": "Soft. " * 200, "scheduleNotes": "Early. " * 200})):
        long = priced(300_000, 180_050, **changes)
        assert "save" not in long and f"too long: {part}. " in long["note"], long.get("note")
    # Amounts nobody gave would be saved without being on the card.
    unstated = priced(300_000, 180_050, videoCount=None)
    assert "save" not in unstated and "nobody said how many of these they want: tiktok" in unstated["note"], \
        unstated.get("note")
    ready = priced(300_000, 180_050)["save"]
    # Text with every value's name beside it: OpenBot's card drops the names inside a group.
    assert ready["total"] == "USD 4,800.50", ready
    assert ready["costs"].endswith("Budget ceiling: 5000\nCosts: Crew: 3000\nCosts: Models: 1800.5"), ready
    assert "\nTalent: Two female models\n" in ready["production"] and ready["shoot"].count("Swimsuit") == 10
    assert "Number of images: 30\nNumber of videos: 5" in ready["shoot"]
    # Priced by the planner alone, from the crew size and studio type the person fills in on the form.
    miami = {"channels": ["instagram_feed", "instagram_story", "pinterest", "website"], "shootName": "Maaji Miami",
             "productNames": [f"Swimsuit {n}" for n in range(1, 7)], "scheduleStartDate": "2027-06-01",
             "scheduleEndDate": "2027-06-01", "location": "Miami", "imageCount": 12, "budgetCeiling": 4000,
             "currency": "USD", "productCount": 6, "modelCount": 1}
    asked = draft(bot, "Maaji", **miami)
    assert "save" not in asked and {"crewCount", "studioType"} <= set(asked["plan"]["budgetResult"]["missingInputs"])
    miami |= {"crewCount": 3, "studioType": "rental"}
    over = draft(bot, "Maaji", **miami)
    assert "save" not in over and "by USD 230.00" in over["costs"]["overBudget"], over["costs"]
    miami["budgetCeiling"] = 4500
    # What is still missing is said in the form's own words, and giving it is enough to save.
    given = {"objective": "Launch the summer line", "mediaType": "photo", "lighting": "Natural light",
             "setBackground": "Beach", "talent": "One model", "crew": "Photographer, stylist, assistant",
             "studio": "Rental studio", "equipment": "Reflectors"}
    unfinished = draft(bot, "Maaji", **miami)
    assert "save" not in unfinished and unfinished["neededToSave"] == [
        "Objective", "Photo or video", "Lighting", "Background", "Talent", "Crew", "Studio", "Equipment"], unfinished
    raised = draft(bot, "Maaji", **miami, **given)
    assert "neededToSave" not in raised
    assert raised["save"]["total"] == "USD 4,230.00", raised.get("note")
    assert "Number of products: 6\nNumber of models: 1" in raised["save"]["shoot"], raised["save"]
    allowed(me, raised["save"])
    estimated = save(bot, raised["save"])
    assert isinstance(estimated, dict) and estimated["saved"], estimated
    expected += 1
    refused_for_want_of_approval(bot, ready, "a draft nobody allowed")
    allowed(me, ready)
    edited = priced(300_000, 190_000)["save"]
    refused_for_want_of_approval(bot, edited, "a plan edited after Allow once")
    kept = save(bot, ready)
    assert isinstance(kept, dict) and kept["costs"]["total"] == "USD 4,800.50", kept
    expected += 1
    assert shoots() == expected

    # Google sign-in: the Google account both sides hold.
    openbot("delete from accounts where user_id = :'me'; insert into accounts values (:'me', 'g-77', 'google', :'me');", me=me)
    allowed(me, plan("Maaji Google"))
    refused_for_want_of_approval(bot, plan("Maaji Google"), "a Google account this person does not hold")
    psql("insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, "
         "updated_at) values ('g-77', :'uid', '{\"sub\": \"g-77\"}', 'google', now(), now(), now());", uid=uid)
    assert save(bot, plan("Maaji Google"))["saved"]
    expected += 1

    # An approval does not reach another company, an incomplete plan, one above its ceiling, or one a
    # card cannot show in full.
    allowed(them, plan())
    assert save(other_bot, plan()) == "Your company has no brand with that name."
    usual = plan("Maaji Usual", imageCount=None)
    allowed(me, usual)
    assert "nobody said how many" in save(bot, usual), "saved amounts the card did not show"
    incomplete = plan("Maaji Incomplete", location=None)
    allowed(me, incomplete)
    assert "location" in save(bot, incomplete)
    over = plan("Maaji Over", expenses=["Crew: 5500"], total="USD 5,500.00")
    allowed(me, over)
    assert "above ceiling" in save(bot, over)
    wrong = plan("Maaji Total", total="USD 480.00")
    allowed(me, wrong)
    assert "is not this plan's total" in save(bot, wrong), "the card showed another total"
    for extra in ("\nNote: the client agreed", "\nTalent: One more model", "\n", "\r",
                  "\N{LINE SEPARATOR}Talent: One more model", "\N{RIGHT-TO-LEFT OVERRIDE}x", "\N{ZERO WIDTH SPACE}"):
        odd = plan("Maaji Odd") | {"shoot": plan("Maaji Odd")["shoot"] + extra}
        allowed(me, odd)
        assert "not as draft_shoot_plan wrote them" in save(bot, odd), "the card said more than is saved"
    long = plan("Maaji Long", objective="x" * 2001)
    allowed(me, long)
    refused = save(bot, long)
    assert isinstance(refused, str) and shoots() == expected, "saved what a card cuts short"

    # Straight to the database with the app's token, or with the person's own.
    payload = {"actorId": uid, "brandId": brand, "tool": "ipix-brands/save_shoot_plan",
               "approval": {"id": str(uuid.uuid4()), "usedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())},
               "request": {"shootName": "Forged"}, "plan": {"status": "complete"}}

    def direct(token, body, signed_with):
        text = json.dumps(body)
        return rpc("save_openbot_approved_shoot", token, p_payload=text, p_signature=hmac.new(
            signed_with.encode(), text.encode(), "sha256").hexdigest())["code"]

    assert direct(bot, payload, "x" * 64) == "UNSIGNED"
    assert direct(person, payload, sys.argv[4]) == "FORBIDDEN", "an approval without OpenBot"
    assert direct(other_bot, payload, sys.argv[4]) == "FORBIDDEN", "sent as someone else"
    assert direct(other_bot, payload | {"actorId": other_uid}, sys.argv[4]) == "FORBIDDEN", "another company"
    assert direct(bot, payload | {"approval": {}}, sys.argv[4]) == "NO_APPROVAL"
    assert direct(bot, payload | {"approval": payload["approval"] | {"usedAt": "2026-01-01T00:00:00Z"}},
                  sys.argv[4]) == "NO_APPROVAL"
    assert direct(bot, payload | {"approval": payload["approval"] | {"id": once}}, sys.argv[4]) == "NO_APPROVAL"
    # A plan that cannot be saved leaves nothing behind.
    assert direct(bot, payload, sys.argv[4]) == "INVALID_PLAN"
    assert psql("select count(*) from shoot.shoot_plan_approvals where plan = '{\"status\": \"complete\"}';"
                ).strip() == b"0"
    # The app's token still cannot use the ordinary functions, here or after a save.
    assert rpc("save_approved_shoot", bot, p_approval_id=str(uuid.uuid4()))["code"] == "FORBIDDEN"

    # Role and session are the ones at the moment of saving, not at the moment of approving.
    last = plan("Maaji Last")
    allowed(me, last)
    psql("update public.org_members set role = 'viewer' where user_id = :'uid';", uid=uid)
    assert "owner or editor" in save(bot, last)
    psql("update public.org_members set role = 'owner' where user_id = :'uid';", uid=uid)
    assert save(bot, last)["saved"], "control: the same approval works for an owner"
    expected += 1
    ended = plan("Maaji Ended")
    allowed(me, ended)
    api("/auth/v1/logout?scope=global", person, "POST", expected=(204,))
    assert mcp(bot, "tools/call", {"name": "save_shoot_plan", "arguments": ended})[0] == 401
    assert shoots() == expected
    print("PASS: Allow once on OpenBot's card saves exactly the allowed plan, once. Another plan, changed "
          "values, Deny, a rule, an old, used or someone else's approval, another company, a viewer, an "
          "ended session and forged calls save none.")


def check_saving_off():
    """Drafting on, saving off: a draft links nowhere, so it has to say why it cannot be saved."""
    _, person = company("saving-off", ["Maaji"])
    bot = approve(register(CALLBACK), person)
    offered = {tool["name"] for tool in tools_once_drafting(bot, 4)["tools"]}
    assert "save_shoot_plan" not in offered, offered
    answer = draft(bot, "Maaji")
    assert "save" not in answer and "neededToSave" not in answer
    assert "Saving from the chat is not switched on" in answer["note"], answer["note"]
    print("PASS: with saving switched off, a draft says it cannot be saved.")


if sys.argv[3:] == ["saving-off"]:
    check_saving_off()
    raise SystemExit
if len(sys.argv) > 3:
    check_drafting()
    check_send_refusals(*check_send_and_save())
    check_booking()
    check_openbot_approval()
    raise SystemExit

# The first request boots the function and fetches its packages.
for _ in range(60):
    try:
        if http(MCP + "/oauth-protected-resource")[0] == 200:
            break
    except OSError:  # refused or timed out while still starting
        pass
    time.sleep(2)
else:
    raise SystemExit("MCP function did not start")

_, majji = company("company-a", ["Majji", "Alpha"])
_, other = company("company-b", ["Bravo"])
_, nobody = signup("no-company")

app = register(CALLBACK)
a, b, lone = approve(app, majji), approve(app, other), approve(app, nobody)

code, _, result = mcp(a, "initialize", {
    "protocolVersion": "2025-06-18", "capabilities": {},
    "clientInfo": {"name": "smoke", "version": "1"}})
assert code == 200 and result["serverInfo"]["name"] == "ipix-brand", "initialize"
code, _, result = mcp(a, "tools/list")
assert code == 200 and [tool["name"] for tool in result["tools"]] == ["show_brand_profile"]
assert result["tools"][0]["annotations"]["readOnlyHint"] is True
code, _, off = mcp(a, "tools/call", {
    "name": "draft_shoot_plan", "arguments": {"brand": "Majji", "channels": ["instagram_feed"]}})
assert not off or off.get("isError"), "the drafting tool answered while switched off"

first = brands(a)
assert set(first["structuredContent"]) <= {"brands", "note"}
assert json.loads(first["content"][0]["text"]) == first["structuredContent"]
assert [row["name"] for row in first["structuredContent"]["brands"]] == ["Alpha", "Majji"]
assert set(first["structuredContent"]["brands"][0]) == {
    "name", "brand_url", "instagram_handle", "intake_status", "approved_profile_at",
    "approved_profile_version"}
assert [row["name"] for row in brands(b)["structuredContent"]["brands"]] == ["Bravo"]
none = brands(lone)
assert none["isError"] and "membership" in none["content"][0]["text"]

with ThreadPoolExecutor(8) as pool:
    answers = list(pool.map(lambda token: (token, brands(token)), [a, b] * 15))
for token, answer in answers:
    names = [row["name"] for row in answer["structuredContent"]["brands"]]
    assert names == (["Alpha", "Majji"] if token == a else ["Bravo"]), "Cross-company answer"

refused(None, "no token")
refused("not-a-token", "junk token")
refused(majji, "ordinary sign-in token")
refused(a[:-4] + ("AAAA" if a[-4:] != "AAAA" else "BBBB"), "altered signature")
unlisted = register("http://127.0.0.1:3010/elsewhere")
# approve() always returns to CALLBACK, so an unlisted app is built from a listed token.
refused(resign(a, client_id=unlisted, aud="authenticated"), "app the hook does not address")
assert mcp(resign(a), "tools/list")[0] == 200, "control: a re-signed token must still work"
refused(resign(a, aud=["authenticated", "https://example.test/mcp"]), "another audience")
refused(resign(a, exp=int(time.time()) - 600, iat=int(time.time()) - 4200), "expired token")

# Larger than the SDK's 4 MB request limit, from a signed-in caller.
code = mcp(a, "tools/list", pad=5 * 1024 * 1024)[0]
assert code == 413, f"oversized request: HTTP {code}, expected 413"
assert brands(a) == first, "Function did not recover after the oversized request"

api("/auth/v1/logout?scope=global", other, "POST", expected=(204,))
refused(b, "signed-out session")

print("PASS: brand MCP on real Auth, hook, RLS and Edge Runtime: tools, two companies, "
      "concurrency, refused tokens, request limit.")
