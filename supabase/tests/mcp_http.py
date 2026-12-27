"""Call the real brand MCP function on the disposable local stack, never hosted.

Real Auth, OAuth approval, audience hook, RLS and Edge Runtime. Tokens are never printed.
"""
import base64
import hashlib
import json
import secrets
import shutil
import subprocess  # nosec B404 - only openssl, with fixed arguments, on a local test key
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = "http://127.0.0.1:56321"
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


def tools_once_drafting(token):
    """The function restarts with the tool on."""
    for _ in range(60):
        try:
            code, _, result = mcp(token, "tools/list")
            if code == 200 and len(result["tools"]) == 2:
                return result
        except OSError:
            pass
        time.sleep(2)
    raise SystemExit("Drafting tool did not appear")


def psql(statement, **values):
    """In the disposable database container this run started."""
    docker = shutil.which("docker")
    assert docker, "docker is required"
    named = [part for name, value in values.items() for part in ("-v", f"{name}={value}")]
    # Fixed command, no shell: the container name comes from the smoke script, not a person.
    command = [docker, "exec", "-i", sys.argv[3], "psql", "-qAtU", "postgres", "-d", "postgres",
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
    assert draft(a, "Maaji", True, budgetCeiling=5000) == "Specify a currency for the ceiling"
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

    psql("delete from public.org_members where user_id = :'uid';", uid=uid)
    assert "membership" in draft(a, "Maaji", True), "removed member still drafts"
    print("PASS: drafting tool switched on: requested quantities, approved Brand DNA, "
          "budget at, under and over the ceiling, two companies, "
          "removed member, forged input and tokens, refreshed sign-in, empty library, no writes.")


def refused(token, why):
    code, headers, _ = mcp(token, "tools/list")
    assert code == 401, f"{why}: HTTP {code}, expected 401"
    assert "resource_metadata=" in headers.get("WWW-Authenticate", ""), f"{why}: no challenge"


if len(sys.argv) > 3:
    check_drafting()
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
