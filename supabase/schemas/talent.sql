-- IPI-1522, IPI-1594. Models, performers and their consent. Reservations live in booking.sql.
create schema talent;

create table talent.talent_profiles (
  org_id uuid not null,
  resource_id uuid not null,
  kind text not null default 'person' check (kind = 'person'),
  bio text,
  primary key (org_id,resource_id),
  foreign key (org_id,resource_id,kind) references booking.resources(org_id,id,kind)
);
comment on table talent.talent_profiles is 'Optional private casting profile for a person.';

create table talent.source_consents (
  org_id uuid not null,
  id uuid default gen_random_uuid() not null,
  resource_id uuid not null,
  source_ref text not null check (btrim(source_ref) <> ''),
  review_status text not null default 'pending' check (review_status in ('pending','accepted','rejected')),
  scope text not null check (btrim(scope) <> ''),
  granted_at timestamptz,
  evidence_ref text,
  expires_at timestamptz,
  revoked_at timestamptz,
  primary key (org_id,id),
  foreign key (org_id,resource_id) references talent.talent_profiles(org_id,resource_id),
  check (granted_at is null or (review_status = 'accepted' and
    nullif(btrim(evidence_ref),'') is not null and expires_at is not null and
    isfinite(expires_at) and expires_at > granted_at)),
  check (revoked_at is null or (granted_at is not null and revoked_at >= granted_at))
);
comment on table talent.source_consents is 'Provenance alone grants no permission. Require unexpired, unrevoked evidence for the specific scope.';
create index source_consents_profile_idx on talent.source_consents(org_id,resource_id,scope);

-- No client policies. Access through reviewed functions only.
alter table talent.talent_profiles enable row level security;
alter table talent.source_consents enable row level security;
revoke all on schema talent from public, anon, authenticated, service_role;
revoke all on all tables in schema talent from public, anon, authenticated, service_role;
