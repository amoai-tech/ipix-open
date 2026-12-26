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
    return token


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def approve(client_id, user_token):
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
    grant = urllib.parse.parse_qs(urllib.parse.urlsplit(back).query)["code"][0]
    code, _, body = http(
        BASE + "/auth/v1/oauth/token",
        {"apikey": key, "Content-Type": "application/x-www-form-urlencoded"},
        urllib.parse.urlencode({
            "grant_type": "authorization_code", "code": grant, "client_id": client_id,
            "redirect_uri": CALLBACK, "code_verifier": verifier}).encode())
    assert code == 200, f"token: HTTP {code}"
    return json.loads(body)["access_token"]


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
    return code, response_headers, json.loads(text)["result"]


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


def refused(token, why):
    code, headers, _ = mcp(token, "tools/list")
    assert code == 401, f"{why}: HTTP {code}, expected 401"
    assert "resource_metadata=" in headers.get("WWW-Authenticate", ""), f"{why}: no challenge"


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

majji = company("company-a", ["Majji", "Alpha"])
other = company("company-b", ["Bravo"])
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
