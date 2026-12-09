-- IPI-1518: immutable research revisions, exact human decisions and current scores.
-- No legacy customer data, crawler jobs or generic approval engine.
create table public.brand_intake_drafts (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete restrict,
  revision integer not null check (revision > 0),
  workflow_run_id text not null check (length(btrim(workflow_run_id)) between 1 and 256),
  draft_hash text not null check (draft_hash ~ '^[0-9a-f]{64}$'),
  draft_profile jsonb not null check (jsonb_typeof(draft_profile) = 'object'),
  draft_scores jsonb not null check (jsonb_typeof(draft_scores) = 'array'),
  staged_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (brand_id, revision),
  unique (brand_id, draft_hash),
  unique (brand_id, id)
);
create index brand_intake_drafts_run_idx on public.brand_intake_drafts(workflow_run_id);
create index brand_intake_drafts_actor_idx on public.brand_intake_drafts(staged_by);

create table public.brand_profile_approvals (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null,
  draft_id uuid not null unique,
  decision text not null check (decision in ('approved', 'rejected')),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz not null default now(),
  foreign key (brand_id, draft_id) references public.brand_intake_drafts(brand_id, id) on delete restrict,
  unique (brand_id, id)
);
create index brand_profile_approvals_actor_idx on public.brand_profile_approvals(decided_by);

create table public.brand_scores (
  brand_id uuid not null,
  approval_id uuid not null,
  score_type text not null check (score_type in ('visual', 'audience', 'consistency', 'commerce_readiness', 'brand_clarity', 'content_strength', 'social_presence', 'digital_experience', 'sustainability_signal', 'photography_readiness')),
  score numeric not null check (score between 0 and 100),
  score_version integer not null check (score_version > 0),
  source text not null check (source in ('edge_fn', 'mastra_agent', 'manual', 'benchmarked', 'firecrawl')),
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  primary key (brand_id, score_type),
  foreign key (brand_id, approval_id) references public.brand_profile_approvals(brand_id, id) on delete restrict
);
create index brand_scores_approval_idx on public.brand_scores(brand_id, approval_id);

comment on table public.brand_intake_drafts is 'Immutable staged Brand DNA artifacts; only trusted server staging may insert.';
comment on table public.brand_profile_approvals is 'One final human decision per exact staged brand revision; ownership derives from immutable brand organization.';
comment on table public.brand_scores is 'Current approved score evidence; historical scores remain in immutable reviewed draft artifacts.';

alter table public.brand_intake_drafts enable row level security;
alter table public.brand_profile_approvals enable row level security;
alter table public.brand_scores enable row level security;
revoke all on table public.brand_intake_drafts, public.brand_profile_approvals, public.brand_scores from public, anon, authenticated, service_role;

-- Validate evidence syntax, not its truth or permission to fetch a URL.
create function ipix_private.valid_brand_evidence(p_evidence jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  item jsonb;
begin
  if jsonb_typeof(p_evidence) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_evidence) not between 1 and 10 then return false; end if;
  for item in select value from jsonb_array_elements(p_evidence) loop
    if jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item->'sourceUrl') is distinct from 'string'
      or coalesce(item->>'sourceUrl','') !~ '^https?://(\[[0-9a-fA-F:]+\]|[^[:space:]/?#:]+)(:[0-9]{1,5})?[^[:space:]]*$'
      or length(item->>'sourceUrl') > 2048
      or jsonb_typeof(item->'quote') is distinct from 'string'
      or length(coalesce(item->>'quote','')) not between 1 and 500 or coalesce(item->>'quote','') !~ '[^[:space:]]'
    then return false; end if;
  end loop;
  return true;
end;
$$;

-- ADAPT pinned Brand DNA v2 contract. Enforce metric uniqueness and exact
-- agreement between profile scores and rows again at the database boundary.
create function ipix_private.valid_brand_draft(p_profile jsonb, p_scores jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  claim_key text;
  claim jsonb;
  metric text;
  row_data jsonb;
  seen text[] := array[]::text[];
  missing_claims jsonb;
  missing_item jsonb;
  missing_keys text[] := array[]::text[];
  required_claims text[] := array['tagline','category','targetAudience'];
  required_metrics text[] := array['visual','audience','consistency','commerce_readiness'];
  metrics text[] := required_metrics || array['brand_clarity','content_strength','social_presence','digital_experience','sustainability_signal','photography_readiness'];
begin
  if jsonb_typeof(p_profile) is distinct from 'object'
    or jsonb_typeof(p_scores) is distinct from 'array'
    or octet_length(p_profile::text) > 262144 or octet_length(p_scores::text) > 65536
    or p_profile->'schemaVersion' is distinct from '2'::jsonb
    or jsonb_typeof(p_profile->'name') is distinct from 'string'
    or length(coalesce(p_profile->>'name','')) not between 1 and 255 or coalesce(p_profile->>'name','') !~ '[^[:space:]]'
    or jsonb_typeof(p_profile->'sourceUrl') is distinct from 'string'
    or coalesce(p_profile->>'sourceUrl','') !~ '^https?://(\[[0-9a-fA-F:]+\]|[^[:space:]/?#:]+)(:[0-9]{1,5})?[^[:space:]]*$'
    or length(p_profile->>'sourceUrl') > 2048
    or jsonb_typeof(p_profile->'visualIdentity') is distinct from 'object'
    or jsonb_typeof(p_profile->'visualIdentity'->'colors') is distinct from 'array'
    or jsonb_typeof(p_profile->'visualIdentity'->'mood') is distinct from 'string'
    or jsonb_typeof(p_profile->'scores') is distinct from 'object'
    or p_profile ?| array['_draft_scores','_lifecycle','_workflow_run_id']
  then return false; end if;
  -- Explicit missing required claims are allowed at staging. Approval requires none.
  missing_claims := coalesce(p_profile->'missingClaims','[]'::jsonb);
  if jsonb_typeof(missing_claims) is distinct from 'array'
    or jsonb_array_length(missing_claims) > cardinality(required_claims)
  then return false; end if;
  for missing_item in select value from jsonb_array_elements(missing_claims) loop
    if jsonb_typeof(missing_item) is distinct from 'object'
      or jsonb_typeof(missing_item->'claim') is distinct from 'string'
      or coalesce(missing_item->>'claim','') not in ('tagline','category','targetAudience')
      or missing_item->>'claim' = any(missing_keys)
      or jsonb_typeof(missing_item->'reason') is distinct from 'string'
      or length(coalesce(missing_item->>'reason','')) not between 1 and 500 or coalesce(missing_item->>'reason','') !~ '[^[:space:]]'
    then return false; end if;
    missing_keys := array_append(missing_keys, missing_item->>'claim');
  end loop;
  if exists (select 1 from jsonb_array_elements(p_profile->'visualIdentity'->'colors') as c(value) where jsonb_typeof(c.value) <> 'string')
    or jsonb_array_length(p_scores) not between 4 and 10
  then return false; end if;

  foreach claim_key in array array['tagline','category','targetAudience','overview','brandVoice','mission','vision','uvp','positioning','brandPersonality'] loop
    claim := p_profile->claim_key;
    if claim is null then
      if claim_key = any(required_claims) and not (claim_key = any(missing_keys)) then return false; end if;
      continue;
    end if;
    if claim_key = any(missing_keys) then return false; end if;
    if jsonb_typeof(claim) is distinct from 'object'
      or jsonb_typeof(claim->'value') is distinct from 'string'
      or length(coalesce(claim->>'value','')) not between 1 and 2000 or coalesce(claim->>'value','') !~ '[^[:space:]]'
      or ipix_private.valid_brand_evidence(claim->'evidence') is not true
    then return false; end if;
  end loop;

  for row_data in select value from jsonb_array_elements(p_scores) loop
    metric := row_data->>'score_type';
    if jsonb_typeof(row_data) is distinct from 'object'
      or metric is null or not (metric = any(metrics)) or metric = any(seen)
      or jsonb_typeof(row_data->'score') is distinct from 'number'
      or jsonb_typeof(row_data->'score_version') is distinct from 'number'
      or coalesce(row_data->>'source','') not in ('edge_fn','mastra_agent','manual','benchmarked','firecrawl')
      or jsonb_typeof(row_data->'details') is distinct from 'object'
      or ipix_private.valid_brand_evidence(row_data->'details'->'evidence') is not true
      or p_profile->'scores'->metric is distinct from row_data->'score'
    then return false; end if;
    if (row_data->>'score')::numeric not between 0 and 100
      or (row_data->>'score_version')::numeric not between 1 and 2147483647
      or (row_data->>'score_version')::numeric <> trunc((row_data->>'score_version')::numeric)
    then return false; end if;
    seen := array_append(seen, metric);
  end loop;
  if not (required_metrics <@ seen) then return false; end if;
  if exists (select 1 from jsonb_object_keys(p_profile->'scores') as k(key)
      where not (k.key = any(seen))) then return false; end if;
  return true;
end;
$$;
comment on function ipix_private.valid_brand_draft(jsonb,jsonb) is 'Allows explicit missing required claims at staging; approval requires missingClaims to be empty.';
revoke all on function ipix_private.valid_brand_evidence(jsonb), ipix_private.valid_brand_draft(jsonb,jsonb) from public, anon, authenticated, service_role;
