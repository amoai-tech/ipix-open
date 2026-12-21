"""Render a reviewed 16-image metadata import; never connect to a database.

Usage: python3 -I scripts/ipix-reference-media-import.py PRIVATE_JSON > PRIVATE_SQL
The SQL must be reviewed and executed by the IPI-1532 release owner.
"""
from base64 import b64encode
from datetime import datetime
import json
from pathlib import Path
import re
import sys

FIELDS = {
    "reference_key", "cloudinary_asset_id", "public_id", "version", "format",
    "resource_type", "delivery_type", "provenance_source", "source_approved_at",
}


def validate_identity(row):
    if not re.fullmatch(r"[a-z0-9_]+", row["reference_key"]):
        raise ValueError("Invalid reference key")
    if not re.fullmatch(r"[0-9a-f]{32}", row["cloudinary_asset_id"]):
        raise ValueError("Invalid asset ID")
    if not re.fullmatch(r"[a-zA-Z0-9_./-]{1,255}", row["public_id"]):
        raise ValueError("Invalid public ID")
    version = row["version"]
    if not isinstance(version, int) or isinstance(version, bool) or not 0 < version < 2**63:
        raise ValueError("Invalid asset version")


def validate_delivery(row):
    if row["resource_type"] != "image" or row["delivery_type"] != "authenticated":
        raise ValueError("Only authenticated image delivery is allowed")
    if row["format"] not in {"jpg", "jpeg", "png", "webp", "avif"}:
        raise ValueError("Unsupported image format")


def validate_provenance(row):
    if not row["provenance_source"].strip():
        raise ValueError("Missing provenance")
    approved_at = datetime.fromisoformat(row["source_approved_at"].replace("Z", "+00:00"))
    if approved_at.tzinfo is None:
        raise ValueError("Missing source approval timestamp timezone")


def validate_row(row):
    if not isinstance(row, dict) or set(row) != FIELDS:
        raise ValueError("Unexpected reference media fields")
    if not all(isinstance(row[f], str) for f in FIELDS - {"version"}):
        raise ValueError("Invalid reference media field type")
    validate_identity(row)
    validate_delivery(row)
    validate_provenance(row)


def validate(rows):
    if not isinstance(rows, list) or len(rows) != 16:
        raise ValueError("Expected exactly 16 reviewed reference images")
    for row in rows:
        validate_row(row)
    for field in ("reference_key", "cloudinary_asset_id", "public_id"):
        if len({row[field] for row in rows}) != len(rows):
            raise ValueError("Duplicate reference media identity")
    return json.dumps(sorted(rows, key=lambda row: row["reference_key"]), ensure_ascii=True)


# Static SQL: psql quotes the base64 payload as a SQL literal, then PostgreSQL
# decodes it as JSON data. No user-controlled text is interpolated into SQL.
# Use psql -X -v ON_ERROR_STOP=1 --single-transaction -f PRIVATE_SQL.
IMPORT_SQL = r"""-- Reviewed IPI-1520 reference media import; keep real asset locators private.
select set_config('ipix.reference_media_payload',
  convert_from(decode(:'media_payload', 'base64'), 'UTF8'), true) as media_payload_loaded
\gset
\unset media_payload
\unset media_payload_loaded
do $media_import$
declare
  expected jsonb := current_setting('ipix.reference_media_payload')::jsonb;
  actual_count integer;
begin
  perform set_config('lock_timeout','5s',true);
  lock table shoot.shot_type_reference_media in share row exclusive mode;
  if (select count(*) from jsonb_to_recordset(expected) as r(reference_key text)
      join shoot.shot_type_references s using (reference_key)) <> 16 then
    raise exception 'Reference media import missing target reference key';
  end if;
  insert into shoot.shot_type_reference_media (
    reference_id, cloudinary_asset_id, public_id, version, format,
    resource_type, delivery_type, provenance_source, source_approved_at
  )
  select s.id, r.cloudinary_asset_id, r.public_id, r.version, r.format,
    r.resource_type, r.delivery_type, r.provenance_source, r.source_approved_at
  from jsonb_to_recordset(expected) as r(
    reference_key text, cloudinary_asset_id text, public_id text, version bigint,
    format text, resource_type text, delivery_type text, provenance_source text,
    source_approved_at timestamptz
  ) join shoot.shot_type_references s using (reference_key)
  on conflict (reference_id) do nothing;

  select count(*) into actual_count from shoot.shot_type_reference_media;
  if actual_count <> 16 or exists (
    select r.reference_key, r.cloudinary_asset_id, r.public_id, r.version, r.format,
      r.resource_type, r.delivery_type, r.provenance_source, r.source_approved_at
    from jsonb_to_recordset(expected) as r(
      reference_key text, cloudinary_asset_id text, public_id text, version bigint,
      format text, resource_type text, delivery_type text, provenance_source text,
      source_approved_at timestamptz
    )
    except all
    select s.reference_key, m.cloudinary_asset_id, m.public_id, m.version, m.format,
      m.resource_type, m.delivery_type, m.provenance_source, m.source_approved_at
    from shoot.shot_type_reference_media m
    join shoot.shot_type_references s on s.id=m.reference_id
  ) then
    raise exception 'Reference media import differs from reviewed catalog';
  end if;
end
$media_import$;
"""


def render(rows):
    # Base64 contains no psql metacharacters, quotes or whitespace. Only the
    # variable assignment is dynamic; the executable SQL is always identical.
    encoded = b64encode(validate(rows).encode("utf-8")).decode("ascii")
    return "\n".join((r"\set media_payload " + encoded, IMPORT_SQL))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: ipix-reference-media-import.py PRIVATE_JSON")
    print(render(json.loads(Path(sys.argv[1]).read_text())), end="")
