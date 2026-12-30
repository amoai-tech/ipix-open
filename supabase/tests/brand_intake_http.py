"""Real local consent HTTP and PostgREST readback; no hosted targets."""
import json
import sys
import urllib.error
import urllib.request
import uuid
from pathlib import Path

BASE = "http://127.0.0.1:56321"
ORIGIN = "http://127.0.0.1:56330"
status = json.loads(Path(sys.argv[1]).read_text())
assert status["API_URL"].rstrip("/") == BASE
ta, tb, removed = json.loads(Path(sys.argv[2]).read_text())
key = status["PUBLISHABLE_KEY"]

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())

def call(url, token, expected, data=None, origin=ORIGIN):
    headers = {"apikey": key, "Content-Type": "application/json", "Origin": origin}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url, headers=headers,
        data=None if data is None else json.dumps(data).encode())
    try:
        with opener.open(req, timeout=15) as response:
            code, body = response.status, response.read()
    except urllib.error.HTTPError as error:
        code, body = error.code, error.read()
    assert code == expected, f"HTTP {code}, expected {expected}"
    return json.loads(body) if body else None

def submit(token, expected, data, origin=ORIGIN):
    return call(ORIGIN + "/oauth/brand-intake", token, expected, data, origin)

brand = {"id": str(uuid.uuid4()), "name": "QA intake", "website": "https://maaji.com.co/"}
assert submit(ta, 200, brand) == {"id": brand["id"]}
assert submit(ta, 200, brand) == {"id": brand["id"]}
path = BASE + "/rest/v1/brands?id=eq." + brand["id"]
rows = call(path, ta, 200)
assert len(rows) == 1 and rows[0]["name"] == brand["name"]
assert call(path, tb, 200) == []
submit(tb, 409, brand)
submit(ta, 409, brand | {"name": "Changed"})
submit(removed, 403, brand | {"id": str(uuid.uuid4())})
submit(None, 401, brand)
submit("invalid", 401, brand)
submit(ta, 422, brand | {"website": "http://127.0.0.1"})
submit(ta, 422, brand | {"org_id": str(uuid.uuid4())})
submit(ta, 403, brand, "https://untrusted.example")
assert call(path, ta, 200) == rows
print("PASS: real consent intake, retry, conflict, foreign tenant, removed member, invalid token, input and origin denial")
