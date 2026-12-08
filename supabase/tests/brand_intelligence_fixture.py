"""Emit only synthetic local QA fixtures; no hosted connections or credentials."""
import base64
import json
from pathlib import Path

data = (Path(__file__).parent / "fixtures/brand_intelligence.json").read_text()
fixtures = json.loads(data)["fixtures"]
assert [row["fixture_key"] for row in fixtures] == ["fashion", "beauty", "jewelry", "home"]
assert all(row["synthetic"] is True and ".example.invalid/" in row["profile"]["sourceUrl"] for row in fixtures)
encoded = base64.b64encode(data.encode()).decode()
print("begin;")
print(f"select set_config('ipix.brand_qa',convert_from(decode('{encoded}','base64'),'UTF8'),true) is not null;")
print((Path(__file__).parent / "brand_intelligence_fixture.sql").read_text())
