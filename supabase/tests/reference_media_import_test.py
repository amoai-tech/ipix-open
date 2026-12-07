"""Regression tests for the offline renderer; no database or cloud connection."""
from base64 import b64decode
from copy import deepcopy
import json
from pathlib import Path
import runpy
import unittest

ROOT = Path(__file__).resolve().parents[2]
MODULE = runpy.run_path(str(ROOT / "scripts/ipix-reference-media-import.py"))
ROWS = json.loads((ROOT / "supabase/tests/fixtures/reference_media.json").read_text())


class ImportTests(unittest.TestCase):
    def test_invalid_fields(self):
        for field, value in (
            ("delivery_type", "upload"), ("version", 0), ("version", True),
            ("version", 1.5), ("reference_key", "bad key"),
            ("cloudinary_asset_id", ROWS[1]["cloudinary_asset_id"]),
            ("public_id", "https://fake.example"),
            ("source_approved_at", "2026-12-07"),
        ):
            with self.subTest(field=field, value=value):
                rows = deepcopy(ROWS)
                rows[0][field] = value
                with self.assertRaises(ValueError):
                    MODULE["render"](rows)

    def test_data_cannot_change_sql(self):
        rows = deepcopy(ROWS)
        rows[0]["provenance_source"] = "Quote ' $media_import$ ; select 1;\n\\! echo unexpected"
        assignment, sql = MODULE["render"](rows).split("\n", 1)
        self.assertEqual(sql, MODULE["IMPORT_SQL"])
        self.assertRegex(assignment, r"^\\set media_payload [A-Za-z0-9+/=]+$")
        decoded = json.loads(b64decode(assignment.split()[-1], validate=True))
        self.assertEqual(decoded, sorted(rows, key=lambda row: row["reference_key"]))


if __name__ == "__main__":
    unittest.main()
