-- Release ordering: apply after 20261207180045_core_reference_media.sql.
-- Brand Intelligence is additive; it does not replace the media release.
-- Bound migration lock waits on existing brands and Auth tables.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local check_function_bodies = off;

create table "public"."brand_intake_drafts" (
  "id"              uuid                     not null default gen_random_uuid(),
  "brand_id"        uuid                     not null,
  "revision"        integer                  not null,
  "workflow_run_id" text                     not null,
  "draft_hash"      text                     not null,
  "draft_profile"   jsonb                    not null,
  "draft_scores"    jsonb                    not null,
  "staged_by"       uuid,
  "created_at"      timestamp with time zone not null default now(),
  constraint "brand_intake_drafts_brand_id_draft_hash_key" unique
    (brand_id, draft_hash),
  constraint "brand_intake_drafts_brand_id_id_key" unique (brand_id, id),
  constraint "brand_intake_drafts_brand_id_revision_key" unique
    (brand_id, revision),
  constraint "brand_intake_drafts_draft_hash_check"
    check ((draft_hash ~ '^[0-9a-f]{64}$'::text)),
  constraint "brand_intake_drafts_draft_profile_check"
    check ((jsonb_typeof(draft_profile) = 'object'::text)),
  constraint "brand_intake_drafts_draft_scores_check"
    check ((jsonb_typeof(draft_scores) = 'array'::text)),
  constraint "brand_intake_drafts_pkey" primary key (id),
  constraint "brand_intake_drafts_revision_check" check ((revision > 0)),
  constraint "brand_intake_drafts_workflow_run_id_check"
    check
    (((length(btrim(workflow_run_id)) >= 1) AND (length(btrim(workflow_run_id))
    <= 256)))
);

alter table "public"."brand_intake_drafts"
  enable row level security;

revoke all
  on table "public"."brand_intake_drafts"
  from "anon", "authenticated", "service_role";

create table "public"."brand_profile_approvals" (
  "id"         uuid                     not null default gen_random_uuid(),
  "brand_id"   uuid                     not null,
  "draft_id"   uuid                     not null,
  "decision"   text                     not null,
  "decided_by" uuid,
  "decided_at" timestamp with time zone not null default now(),
  constraint "brand_profile_approvals_brand_id_id_key" unique (brand_id, id),
  constraint "brand_profile_approvals_decision_check"
    check ((decision = ANY (ARRAY['approved'::text, 'rejected'::text]))),
  constraint "brand_profile_approvals_draft_id_key" unique (draft_id),
  constraint "brand_profile_approvals_pkey" primary key (id)
);

alter table "public"."brand_profile_approvals"
  enable row level security;

revoke all
  on table "public"."brand_profile_approvals"
  from "anon", "authenticated", "service_role";

create table "public"."brand_scores" (
  "brand_id"      uuid    not null,
  "approval_id"   uuid    not null,
  "score_type"    text    not null,
  "score"         numeric not null,
  "score_version" integer not null,
  "source"        text    not null,
  "details"       jsonb   not null,
  constraint "brand_scores_details_check"
    check ((jsonb_typeof(details) = 'object'::text)),
  constraint "brand_scores_pkey" primary key (brand_id, score_type),
  constraint "brand_scores_score_check"
    check (((score >= (0)::numeric) AND (score <= (100)::numeric))),
  constraint "brand_scores_score_type_check"
    check
    ((score_type = ANY (ARRAY['visual'::text, 'audience'::text,
    'consistency'::text,
    'commerce_readiness'::text,
    'brand_clarity'::text,
    'content_strength'::text,
    'social_presence'::text,
    'digital_experience'::text,
    'sustainability_signal'::text, 'photography_readiness'::text]))),
  constraint "brand_scores_score_version_check" check ((score_version > 0)),
  constraint "brand_scores_source_check"
    check
    ((source = ANY (ARRAY['edge_fn'::text, 'mastra_agent'::text, 'manual'::text,
    'benchmarked'::text, 'firecrawl'::text])))
);

alter table "public"."brand_scores"
  enable row level security;

revoke all
  on table "public"."brand_scores"
  from "anon", "authenticated", "service_role";

create or replace function ipix_private.decide_brand_intelligence_draft (
  p_brand_id            uuid,
  p_expected_draft_hash text,
  p_decision            text
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_draft public.brand_intake_drafts%rowtype;
  v_final public.brand_profile_approvals%rowtype;
  v_approval uuid;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok',false,'code','UNAUTHENTICATED');
  end if;
  -- Hold the session row so a concurrent revocation cannot commit between the check and the decision.
  perform 1 from auth.sessions s
    where s.user_id = v_actor
      and s.id = case
        when (auth.jwt()->>'session_id') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then (auth.jwt()->>'session_id')::uuid
        else null
      end
      and (s.not_after is null or s.not_after > now())
    for share;
  if not found then
    return jsonb_build_object('ok',false,'code','UNAUTHENTICATED');
  end if;
  -- Approving and rejecting are the person's own acts, never an app's token.
  if (auth.jwt()->>'client_id') is not null then
    return jsonb_build_object('ok',false,'code','FORBIDDEN');
  end if;
  if p_decision is null or p_decision not in ('approved','rejected')
    or coalesce(p_expected_draft_hash,'') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok',false,'code','INVALID_INPUT');
  end if;
  v_role := ipix_private.shoot_actor_role(p_brand_id,v_actor);
  if coalesce(v_role,'') not in ('owner','editor') then
    return jsonb_build_object('ok',false,'code','FORBIDDEN');
  end if;
  -- Same brand lock as staging: no later draft can supersede a decision mid-write.
  perform 1 from public.brands where id=p_brand_id for update;
  if not found then return jsonb_build_object('ok',false,'code','NOT_FOUND'); end if;
  select * into v_draft from public.brand_intake_drafts
    where brand_id=p_brand_id and draft_hash=p_expected_draft_hash;
  if not found then return jsonb_build_object('ok',false,'code','STALE_DRAFT'); end if;
  select * into v_final from public.brand_profile_approvals where draft_id=v_draft.id;
  if found then
    if v_final.decision<>p_decision then
      return jsonb_build_object('ok',false,'code','DECISION_FINALIZED');
    end if;
    return jsonb_build_object('ok',true,'code','ALREADY_' || upper(p_decision),'approvalId',v_final.id,
      'revision',v_draft.revision,'draftHash',v_draft.draft_hash);
  end if;
  if exists (select 1 from public.brand_intake_drafts where brand_id=p_brand_id and revision>v_draft.revision) then
    return jsonb_build_object('ok',false,'code','STALE_DRAFT');
  end if;
  if ipix_private.valid_brand_draft(v_draft.draft_profile,v_draft.draft_scores) is not true then
    return jsonb_build_object('ok',false,'code','INVALID_DRAFT');
  end if;
  -- A human may reject an incomplete candidate. Approval requires every required claim.
  if p_decision = 'approved'
    and jsonb_array_length(coalesce(v_draft.draft_profile->'missingClaims','[]'::jsonb)) > 0 then
    return jsonb_build_object('ok',false,'code','INCOMPLETE_DRAFT');
  end if;
  insert into public.brand_profile_approvals(brand_id,draft_id,decision,decided_by)
    values(p_brand_id,v_draft.id,p_decision,v_actor) returning id into v_approval;
  if p_decision='approved' then
    update public.brands set ai_profile=v_draft.draft_profile, approved_profile_at=now(),
      approved_by=v_actor,approved_profile_version=v_draft.revision,approved_draft_hash=v_draft.draft_hash,
      intake_status='ready' where id=p_brand_id;
    delete from public.brand_scores where brand_id=p_brand_id;
    insert into public.brand_scores(brand_id,approval_id,score_type,score,score_version,source,details)
      select p_brand_id,v_approval,r->>'score_type',(r->>'score')::numeric,(r->>'score_version')::numeric::integer,r->>'source',r->'details'
      from jsonb_array_elements(v_draft.draft_scores) as s(r);
  else
    update public.brands set intake_status=(case when approved_profile_at is null then 'brand_created' else 'ready' end)::public.brand_intake_status
      where id=p_brand_id;
  end if;
  return jsonb_build_object('ok',true,'code',upper(p_decision),'approvalId',v_approval,
    'revision',v_draft.revision,'draftHash',v_draft.draft_hash);
end;
$function$;

create or replace function ipix_private.get_approved_brand_intelligence (
  p_brand_id uuid
)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path to ''
  AS $function$
declare
  v_brand public.brands%rowtype;
  v_scores jsonb;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok',false,'code','UNAUTHENTICATED');
  end if;
  select * into v_brand from public.brands b where b.id=p_brand_id
    and ipix_private.membership_role(b.org_id) is not null;
  if not found then return jsonb_build_object('ok',false,'code','NOT_FOUND'); end if;
  if v_brand.approved_profile_at is null then
    return jsonb_build_object('ok',true,'profile',null,'scores','[]'::jsonb,'revision',null,'hash',null);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('score_type',score_type,'score',score,
      'score_version',score_version,'source',source,'details',details) order by score_type),'[]'::jsonb)
    into v_scores from public.brand_scores where brand_id=p_brand_id;
  return jsonb_build_object('ok',true,'profile',v_brand.ai_profile,'scores',v_scores,
    'revision',v_brand.approved_profile_version,'hash',v_brand.approved_draft_hash);
end;
$function$;

create or replace function ipix_private.get_brand_draft_snapshot (
  p_brand_id uuid
)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path to ''
  AS $function$
declare
  v_draft public.brand_intake_drafts%rowtype;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok',false,'code','UNAUTHENTICATED');
  end if;
  if not exists (select 1 from public.brands b where b.id=p_brand_id
      and ipix_private.membership_role(b.org_id) is not null) then
    return jsonb_build_object('ok',false,'code','NOT_FOUND');
  end if;
  select * into v_draft from public.brand_intake_drafts where brand_id=p_brand_id order by revision desc limit 1;
  if not found or exists (select 1 from public.brand_profile_approvals where draft_id=v_draft.id) then
    return jsonb_build_object('ok',true,'draft',null,'hash',null,'revision',null);
  end if;
  return jsonb_build_object('ok',true,'draft',v_draft.draft_profile || jsonb_build_object('_draft_scores',v_draft.draft_scores,'_workflow_run_id',v_draft.workflow_run_id),
    'hash',v_draft.draft_hash,'revision',v_draft.revision);
end;
$function$;

create or replace function ipix_private.stage_brand_intelligence_draft (
  p_brand_id        uuid,
  p_workflow_run_id text,
  p_profile         jsonb,
  p_scores          jsonb,
  p_staged_by       uuid
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_role text;
  v_hash text;
  v_revision integer;
  v_id uuid;
  v_existing public.brand_intake_drafts%rowtype;
  v_decision text;
begin
  if p_brand_id is null or p_staged_by is null
    or length(coalesce(p_workflow_run_id,'')) not between 1 and 256 or coalesce(p_workflow_run_id,'') !~ '[^[:space:]]'
    or length(p_workflow_run_id) > 256
  then return jsonb_build_object('ok',false,'code','INVALID_INPUT'); end if;
  if ipix_private.valid_brand_draft(p_profile,p_scores) is not true then
    return jsonb_build_object('ok',false,'code','INVALID_DRAFT');
  end if;
  v_role := ipix_private.shoot_actor_role(p_brand_id,p_staged_by);
  if coalesce(v_role,'') not in ('owner','editor') then
    return jsonb_build_object('ok',false,'code','FORBIDDEN');
  end if;
  -- Lock run identity and the brand before allocating a revision.
  perform pg_advisory_xact_lock(hashtextextended('brand-intelligence:' || p_workflow_run_id,0));
  perform 1 from public.brands where id=p_brand_id for update;
  if not found then return jsonb_build_object('ok',false,'code','NOT_FOUND'); end if;
  if exists (select 1 from public.brand_intake_drafts
      where workflow_run_id=p_workflow_run_id and brand_id<>p_brand_id) then
    return jsonb_build_object('ok',false,'code','REVISION_CONFLICT');
  end if;
  v_hash := encode(extensions.digest(jsonb_build_object('profile',p_profile,'scores',p_scores,'workflowRunId',p_workflow_run_id)::text,'sha256'),'hex');
  select * into v_existing from public.brand_intake_drafts where brand_id=p_brand_id and draft_hash=v_hash;
  if found then
    -- An idempotent retry is pending only if it is still the latest undecided draft.
    if exists (select 1 from public.brand_intake_drafts
        where brand_id=p_brand_id and revision>v_existing.revision) then
      return jsonb_build_object('ok',false,'code','STALE_DRAFT');
    end if;
    select decision into v_decision from public.brand_profile_approvals where draft_id=v_existing.id;
    if found then
      return jsonb_build_object('ok',false,'code','DECISION_FINALIZED','decision',v_decision);
    end if;
    return jsonb_build_object('ok',true,'code','ALREADY_STAGED','draftId',v_existing.id,'revision',v_existing.revision,'draftHash',v_hash);
  end if;
  select coalesce(max(revision),0)+1 into v_revision from public.brand_intake_drafts where brand_id=p_brand_id;
  insert into public.brand_intake_drafts(brand_id,revision,workflow_run_id,draft_hash,draft_profile,draft_scores,staged_by)
    values(p_brand_id,v_revision,p_workflow_run_id,v_hash,p_profile,p_scores,p_staged_by) returning id into v_id;
  update public.brands set intake_status='draft_ready' where id=p_brand_id;
  return jsonb_build_object('ok',true,'code','STAGED','draftId',v_id,'revision',v_revision,'draftHash',v_hash);
end;
$function$;

create or replace function ipix_private.valid_brand_draft (
  p_profile jsonb,
  p_scores  jsonb
)
  returns boolean
  language plpgsql
  immutable
  set search_path to ''
  AS $function$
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
$function$;

create or replace function ipix_private.valid_brand_evidence (
  p_evidence jsonb
)
  returns boolean
  language plpgsql
  immutable
  set search_path to ''
  AS $function$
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
$function$;

create or replace function public.approve_brand_intelligence_draft (
  p_brand_id            uuid,
  p_expected_draft_hash text
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.decide_brand_intelligence_draft(p_brand_id,p_expected_draft_hash,'approved')
$function$;

revoke all
  on function "public"."approve_brand_intelligence_draft"(uuid, text)
  from public, "anon", "service_role";

create or replace function public.get_approved_brand_intelligence (
  p_brand_id uuid
)
  returns jsonb
  language sql
  stable
  set search_path to ''
  AS $function$
  select ipix_private.get_approved_brand_intelligence(p_brand_id)
$function$;

revoke all
  on function "public"."get_approved_brand_intelligence"(uuid)
  from public, "anon", "service_role";

create or replace function public.get_brand_draft_snapshot (
  p_brand_id uuid
)
  returns jsonb
  language sql
  stable
  set search_path to ''
  AS $function$
  select ipix_private.get_brand_draft_snapshot(p_brand_id)
$function$;

revoke all
  on function "public"."get_brand_draft_snapshot"(uuid)
  from public, "anon", "service_role";

create or replace function public.reject_brand_intelligence_draft (
  p_brand_id            uuid,
  p_expected_draft_hash text
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.decide_brand_intelligence_draft(p_brand_id,p_expected_draft_hash,'rejected')
$function$;

revoke all
  on function "public"."reject_brand_intelligence_draft"(uuid, text)
  from public, "anon", "service_role";

create or replace function public.stage_brand_intelligence_draft (
  p_brand_id        uuid,
  p_workflow_run_id text,
  p_profile         jsonb,
  p_scores          jsonb,
  p_staged_by       uuid
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.stage_brand_intelligence_draft(p_brand_id,p_workflow_run_id,p_profile,p_scores,p_staged_by)
$function$;

revoke all
  on function
    "public"."stage_brand_intelligence_draft"(uuid, text, jsonb, jsonb, uuid)
  from public, "anon", "authenticated";

alter table "public"."brand_intake_drafts"
  add constraint "brand_intake_drafts_brand_id_fkey" foreign key (brand_id)
    references public.brands(id) on delete restrict;

alter table "public"."brand_intake_drafts"
  add constraint "brand_intake_drafts_staged_by_fkey" foreign key (staged_by)
    references auth.users(id) on delete set null;

alter table "public"."brand_profile_approvals"
  add constraint "brand_profile_approvals_brand_id_draft_id_fkey"
    foreign key (brand_id, draft_id)
    references public.brand_intake_drafts(brand_id, id) on delete restrict;

alter table "public"."brand_profile_approvals"
  add constraint "brand_profile_approvals_decided_by_fkey"
    foreign key (decided_by) references auth.users(id) on delete set null;

alter table "public"."brand_scores"
  add constraint "brand_scores_brand_id_approval_id_fkey"
    foreign key (brand_id, approval_id)
    references public.brand_profile_approvals(brand_id, id) on delete restrict;

create index brand_intake_drafts_actor_idx on public.brand_intake_drafts
  using btree (staged_by);

create index brand_intake_drafts_run_idx on public.brand_intake_drafts
  using btree (workflow_run_id);

create index brand_profile_approvals_actor_idx on public.brand_profile_approvals
  using btree (decided_by);

create index brand_scores_approval_idx on public.brand_scores
  using btree (brand_id, approval_id);

comment on table "public"."brand_intake_drafts" is 'Immutable staged Brand DNA artifacts; only trusted server staging may insert.';

comment on table "public"."brand_profile_approvals" is 'One final human decision per exact staged brand revision; ownership derives from immutable brand organization.';

comment on table "public"."brand_scores" is 'Current approved score evidence; historical scores remain in immutable reviewed draft artifacts.';

revoke all
  on function "ipix_private"."decide_brand_intelligence_draft"(uuid, text, text)
  from public;

grant execute
  on function "ipix_private"."decide_brand_intelligence_draft"(uuid, text, text)
  to "authenticated";

revoke all
  on function "ipix_private"."get_approved_brand_intelligence"(uuid)
  from public;

grant execute
  on function "ipix_private"."get_approved_brand_intelligence"(uuid)
  to "authenticated";

revoke all
  on function "ipix_private"."get_brand_draft_snapshot"(uuid)
  from public;

grant execute
  on function "ipix_private"."get_brand_draft_snapshot"(uuid)
  to "authenticated";

revoke all
  on function
    "ipix_private"."stage_brand_intelligence_draft"(uuid, text, jsonb, jsonb,
    uuid)
  from public;

grant execute
  on function
    "ipix_private"."stage_brand_intelligence_draft"(uuid, text, jsonb, jsonb,
    uuid)
  to "service_role";

revoke all
  on function "ipix_private"."valid_brand_draft"(jsonb, jsonb)
  from public;

revoke all on function "ipix_private"."valid_brand_evidence"(jsonb) from public;

grant execute
  on function "public"."approve_brand_intelligence_draft"(uuid, text)
  to "authenticated";

revoke all
  on function "public"."approve_brand_intelligence_draft"(uuid, text)
  from "postgres";

grant execute
  on function "public"."approve_brand_intelligence_draft"(uuid, text)
  to "postgres";

grant execute
  on function "public"."get_approved_brand_intelligence"(uuid)
  to "authenticated";

revoke all
  on function "public"."get_approved_brand_intelligence"(uuid)
  from "postgres";

grant execute
  on function "public"."get_approved_brand_intelligence"(uuid)
  to "postgres";

grant execute
  on function "public"."get_brand_draft_snapshot"(uuid)
  to "authenticated";

revoke all on function "public"."get_brand_draft_snapshot"(uuid) from "postgres";

grant execute
  on function "public"."get_brand_draft_snapshot"(uuid)
  to "postgres";

grant execute
  on function "public"."reject_brand_intelligence_draft"(uuid, text)
  to "authenticated";

revoke all
  on function "public"."reject_brand_intelligence_draft"(uuid, text)
  from "postgres";

grant execute
  on function "public"."reject_brand_intelligence_draft"(uuid, text)
  to "postgres";

revoke all
  on function
    "public"."stage_brand_intelligence_draft"(uuid, text, jsonb, jsonb, uuid)
  from "postgres";

grant execute
  on function
    "public"."stage_brand_intelligence_draft"(uuid, text, jsonb, jsonb, uuid)
  to "postgres";

grant execute
  on function
    "public"."stage_brand_intelligence_draft"(uuid, text, jsonb, jsonb, uuid)
  to "service_role";

revoke all on table "public"."brand_intake_drafts" from "postgres";

grant delete, insert, maintain, references, select, trigger, truncate, update
  on table "public"."brand_intake_drafts"
  to "postgres";

revoke all on table "public"."brand_profile_approvals" from "postgres";

grant delete, insert, maintain, references, select, trigger, truncate, update
  on table "public"."brand_profile_approvals"
  to "postgres";

revoke all on table "public"."brand_scores" from "postgres";

grant delete, insert, maintain, references, select, trigger, truncate, update
  on table "public"."brand_scores"
  to "postgres";

comment on function ipix_private.valid_brand_draft(jsonb,jsonb) is 'Allows explicit missing required claims at staging; approval requires missingClaims to be empty.';
comment on function ipix_private.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid) is 'Trusted server staging only. p_staged_by must be the verified actor; never accept it from a browser or model.';
comment on function ipix_private.decide_brand_intelligence_draft(uuid,text,text) is 'Human approval or rejection only. Approval requires a complete draft; rejection may close an incomplete candidate.';

-- Explicit ACL contract also holds under different target default privileges.
revoke all on table public.brand_intake_drafts, public.brand_profile_approvals, public.brand_scores from public, anon, authenticated, service_role;
revoke all on function ipix_private.valid_brand_evidence(jsonb), ipix_private.valid_brand_draft(jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function ipix_private.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid), public.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid) from public,anon,authenticated,service_role;
revoke all on function ipix_private.get_brand_draft_snapshot(uuid),public.get_brand_draft_snapshot(uuid),ipix_private.decide_brand_intelligence_draft(uuid,text,text),public.approve_brand_intelligence_draft(uuid,text),public.reject_brand_intelligence_draft(uuid,text),ipix_private.get_approved_brand_intelligence(uuid),public.get_approved_brand_intelligence(uuid) from public,anon,authenticated,service_role;
grant execute on function ipix_private.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid),public.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid) to service_role;
grant execute on function ipix_private.get_brand_draft_snapshot(uuid),public.get_brand_draft_snapshot(uuid),ipix_private.decide_brand_intelligence_draft(uuid,text,text),public.approve_brand_intelligence_draft(uuid,text),public.reject_brand_intelligence_draft(uuid,text),ipix_private.get_approved_brand_intelligence(uuid),public.get_approved_brand_intelligence(uuid) to authenticated;
