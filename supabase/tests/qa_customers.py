"""Persistent synthetic QA for native browser tests; never use a hosted target."""
import json
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path

BASE = "http://127.0.0.1:56521"
root = Path(sys.argv[1])
assert root.name == "ipixqa1505native" and root.parent.name == ".logs"
assert not root.is_symlink()
status = json.loads((root / "status.json").read_text())
assert status["API_URL"].rstrip("/") == BASE
key = status.get("PUBLISHABLE_KEY") or status.get("ANON_KEY")
assert key


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def request(path, token=None, method="GET", data=None, expected=(200,)):
    headers = {"apikey": key, "Content-Type": "application/json", "Prefer": "return=minimal"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(BASE + path, headers=headers, method=method,
                                 data=None if data is None else json.dumps(data).encode())
    try:
        with opener.open(req, timeout=15) as response:
            code, body = response.status, response.read()
    except urllib.error.HTTPError as error:
        code, body = error.code, error.read()
    assert code in expected, f"{method} {path.split('?')[0]} HTTP {code}"
    return code, json.loads(body) if body else None


password_file = root / "fixture-password"
assert not password_file.is_symlink()
account_exists = json.loads((root / "account-exists.json").read_text())
assert len(account_exists) == 2 and all(isinstance(value, bool) for value in account_exists)
if not password_file.exists():
    assert not any(account_exists), "Existing QA accounts lack the original fixture password; restore it or use a fresh isolated fixture."
    password_file.write_text(secrets.token_urlsafe(24))
    password_file.chmod(0o600)
password = password_file.read_text().strip()
fixtures = [
    ("ipi1084-owner-a@ipix.test", "10840000-0000-4000-8000-00000000000a", "10840000-0000-4000-8000-0000000000aa"),
    ("ipi1084-orgb@ipix.test", "10840000-0000-4000-8000-00000000000b", "10840000-0000-4000-8000-0000000000bb"),
]
sessions = []
for index, (email, org, brand) in enumerate(fixtures):
    body = {"email": email, "password": password}
    code, session = request("/auth/v1/token?grant_type=password", method="POST", data=body, expected=(200, 400))
    if code == 400:
        assert session.get("error_code") == "invalid_credentials", "Unexpected Auth error"
        assert not account_exists[index], "Existing QA account has invalid credentials; refusing signup or reset."
        request("/auth/v1/signup", method="POST", data=body, expected=(200, 201))
        _, session = request("/auth/v1/token?grant_type=password", method="POST", data=body)
    token, uid = session["access_token"], session["user"]["id"]
    assert session["user"]["email"] == email
    _, profile = request("/rest/v1/profiles?select=id", token)
    assert profile == [{"id": uid}]
    _, organizations = request("/rest/v1/organizations?select=id,owner_id&id=eq." + org, token)
    if not organizations:
        request("/rest/v1/organizations", token, "POST",
                {"id": org, "name": f"QA agency {index}", "slug": f"qa-agency-{index}",
                 "type": "agency", "owner_id": uid}, (201,))
    # Provision the specific own brand before testing any cross-tenant visibility.
    _, own_brand = request("/rest/v1/brands?select=id&id=eq." + brand, token)
    if not own_brand:
        request("/rest/v1/brands", token, "POST",
                {"id": brand, "name": f"QA brand {index}", "org_id": org, "user_id": uid}, (201,))
    sessions.append((token, uid, org, brand))

# Both tenants now exist. Test both directions against the same complete dataset.
assert len({session[1] for session in sessions}) == 2
for index, (token, uid, org, brand) in enumerate(sessions):
    _, foreign_uid, foreign_org, foreign_brand = sessions[1-index]
    _, profile = request("/rest/v1/profiles?select=id", token)
    assert profile == [{"id": uid}]
    _, organizations = request("/rest/v1/organizations?select=id,owner_id", token)
    assert organizations == [{"id": org, "owner_id": uid}]
    _, membership = request("/rest/v1/org_members?select=org_id,user_id,role", token)
    assert membership == [{"org_id": org, "user_id": uid, "role": "owner"}]
    _, brands = request("/rest/v1/brands?select=id", token)
    assert brands == [{"id": brand}]
    for path in (
        "/rest/v1/profiles?select=id&id=eq." + foreign_uid,
        "/rest/v1/organizations?select=id&id=eq." + foreign_org,
        "/rest/v1/org_members?select=user_id&user_id=eq." + foreign_uid,
        "/rest/v1/brands?select=id&id=eq." + foreign_brand,
    ):
        _, foreign = request(path, token)
        assert foreign == [], "Foreign fixture exposed"
    request("/rest/v1/brands?select=id", expected=(401, 403))
print("PASS: two genuine reusable QA sign-ins, own profiles/organizations/brands and cross-tenant/anon denials.")
