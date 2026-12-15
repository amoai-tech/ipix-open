-- IPI-1517: six private shoot tables adapted from the pinned catalog.
-- No legacy rows, media, product or asset dependencies.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
create schema shoot;
revoke all on schema shoot from public, anon, authenticated, service_role;
create extension if not exists pgcrypto with schema extensions;

create type shoot.channel as enum ('instagram_feed', 'instagram_story', 'instagram_reel', 'tiktok', 'pinterest', 'amazon', 'shopify', 'facebook', 'youtube', 'website');

create type shoot.shoot_status as enum ('planning', 'active', 'post_production', 'complete', 'archived');

create type shoot.shoot_type as enum ('lifestyle_beach', 'lifestyle_city', 'lifestyle_interior', 'studio_white', 'studio_ecommerce', 'editorial_vogue', 'editorial_campaign', 'video_motion');

create type shoot.shot_status as enum ('pending', 'captured', 'approved');

create table shoot.shoot_plan_approvals (
  id uuid default gen_random_uuid() not null,
  brand_id uuid not null,
  workflow_run_id text not null,
  agent_thread_id text,
  revision integer not null,
  plan jsonb not null,
  plan_hash text not null,
  status text default 'pending'::text not null,
  staged_by uuid,
  decided_by uuid,
  decided_at timestamp with time zone,
  decision_note text,
  idempotency_key text,
  request_hash text,
  result_payload jsonb,
  expires_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  constraint shoot_plan_approvals_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE CASCADE,
  constraint shoot_plan_approvals_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint shoot_plan_approvals_pkey PRIMARY KEY (id),
  constraint shoot_plan_approvals_plan_hash_check CHECK ((plan_hash <> ''::text)),
  constraint shoot_plan_approvals_revision_check CHECK ((revision > 0)),
  constraint shoot_plan_approvals_staged_by_fkey FOREIGN KEY (staged_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint shoot_plan_approvals_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'changes_requested'::text, 'cancelled'::text]))),
  constraint shoot_plan_approvals_workflow_run_id_revision_key UNIQUE (workflow_run_id, revision),
  constraint approval_brand_identity unique (id,brand_id),
  constraint approval_plan_object check (jsonb_typeof(plan) = 'object')
);

create table shoot.shot_type_references (
  id uuid default gen_random_uuid() not null,
  category text not null,
  subcategory text not null,
  angle text not null,
  description text not null,
  channel_fit text[] not null,
  model_type text,
  background text,
  tags text[] default '{}'::text[],
  created_at timestamp with time zone default now(),
  reference_key text not null,
  constraint shot_type_references_pkey PRIMARY KEY (id),
  constraint shot_type_references_reference_key_format CHECK ((reference_key ~ '^[a-z0-9_]+$'::text)),
  constraint shot_type_references_reference_key_key UNIQUE (reference_key)
);

create table shoot.shoots (
  id uuid default gen_random_uuid() not null,
  brand_id uuid not null,
  name text not null,
  type shoot.shoot_type not null,
  status shoot.shoot_status default 'planning'::shoot.shoot_status not null,
  start_date date,
  end_date date,
  location text,
  brief text,
  mood_board_urls text[],
  target_channels shoot.channel[],
  dna_score integer,
  estimated_budget numeric(10,2),
  actual_cost numeric(10,2),
  currency text default 'USD'::text not null,
  budget_breakdown jsonb,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  approval_id uuid,
  approval_revision integer,
  approval_plan_hash text,
  approved_plan jsonb,
  planned_shoot_type text,
  constraint shoots_approval_id_fkey FOREIGN KEY (approval_id) REFERENCES shoot.shoot_plan_approvals(id) ON DELETE RESTRICT,
  constraint shoots_approval_id_key UNIQUE (approval_id),
  constraint shoots_approval_provenance_complete CHECK ((((approval_id IS NULL) AND (approval_revision IS NULL) AND (approval_plan_hash IS NULL) AND (approved_plan IS NULL) AND (planned_shoot_type IS NULL)) OR ((approval_id IS NOT NULL) AND (approval_revision IS NOT NULL) AND (approval_plan_hash IS NOT NULL) AND (approved_plan IS NOT NULL) AND (planned_shoot_type IS NOT NULL)))),
  constraint shoots_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE CASCADE,
  constraint shoots_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint shoots_dna_score_check CHECK (((dna_score >= 0) AND (dna_score <= 100))),
  constraint shoots_pkey PRIMARY KEY (id),
  constraint shoots_approval_brand_fkey foreign key (approval_id,brand_id) references shoot.shoot_plan_approvals(id,brand_id) on delete restrict,
  constraint shoots_approved_only check (approval_id is not null),
  constraint shoots_date_order check (start_date is null or end_date is null or start_date <= end_date)
);

create table shoot.shoot_deliverables (
  id uuid default gen_random_uuid() not null,
  shoot_id uuid not null,
  channel shoot.channel not null,
  format text,
  quantity integer not null,
  aspect_ratio text,
  status text default 'planned'::text not null,
  origin text default 'ai_approved'::text not null,
  created_at timestamp with time zone default now() not null,
  constraint shoot_deliverables_origin_check CHECK ((origin = ANY (ARRAY['manual'::text, 'ai_approved'::text]))),
  constraint shoot_deliverables_pkey PRIMARY KEY (id),
  constraint shoot_deliverables_quantity_check CHECK ((quantity > 0)),
  constraint shoot_deliverables_shoot_id_fkey FOREIGN KEY (shoot_id) REFERENCES shoot.shoots(id) ON DELETE CASCADE,
  constraint shoot_deliverables_status_check CHECK ((status = ANY (ARRAY['planned'::text, 'covered'::text, 'delivered'::text]))),
  constraint shoot_deliverables_shoot_identity unique (id,shoot_id)
);

create table shoot.shot_list (
  id uuid default gen_random_uuid() not null,
  shoot_id uuid not null,
  description text not null,
  channel shoot.channel,
  aspect_ratio text,
  style_notes text,
  priority text default 'medium'::text,
  status shoot.shot_status default 'pending'::shoot.shot_status not null,
  "order" integer default 0 not null,
  origin text default 'manual'::text not null,
  created_at timestamp with time zone default now() not null,
  angle text,
  lighting text,
  reference_id uuid,
  constraint shot_list_origin_check CHECK ((origin = ANY (ARRAY['manual'::text, 'ai_approved'::text]))),
  constraint shot_list_pkey PRIMARY KEY (id),
  constraint shot_list_reference_id_fkey FOREIGN KEY (reference_id) REFERENCES shoot.shot_type_references(id) ON DELETE RESTRICT,
  constraint shot_list_shoot_id_fkey FOREIGN KEY (shoot_id) REFERENCES shoot.shoots(id) ON DELETE CASCADE,
  constraint shot_list_shoot_identity unique (id,shoot_id)
);

create table shoot.shot_deliverable_links (
  shot_id uuid not null,
  deliverable_id uuid not null,
  shoot_id uuid not null,
  constraint shot_deliverable_links_pkey PRIMARY KEY (shot_id, deliverable_id),
  constraint links_shot_same_shoot foreign key (shot_id,shoot_id) references shoot.shot_list(id,shoot_id) on delete cascade,
  constraint links_deliverable_same_shoot foreign key (deliverable_id,shoot_id) references shoot.shoot_deliverables(id,shoot_id) on delete cascade
);

create index approvals_brand_idx on shoot.shoot_plan_approvals(brand_id);

create index approvals_staged_idx on shoot.shoot_plan_approvals(staged_by);

create index approvals_decided_idx on shoot.shoot_plan_approvals(decided_by);

create index shoots_brand_idx on shoot.shoots(brand_id);

create index shoots_creator_idx on shoot.shoots(created_by);

create index deliverables_shoot_idx on shoot.shoot_deliverables(shoot_id);

create index shots_shoot_idx on shoot.shot_list(shoot_id);

create index shots_reference_idx on shoot.shot_list(reference_id);

create index links_deliverable_idx on shoot.shot_deliverable_links(deliverable_id,shoot_id);

-- Readback filters links by shoot, not by either child foreign key.
create index links_shoot_idx on shoot.shot_deliverable_links(shoot_id);
-- Caller-bound session check: compare the claim to a real session for the same user.
create function ipix_private.has_current_shoot_session()
returns boolean language sql stable security invoker set search_path = '' as $$
  select (select ipix_private.is_permanent_user()) is true
    and exists (select 1 from auth.sessions s
      where s.user_id=(select auth.uid())
        and s.id = case
          when (auth.jwt()->>'session_id') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          then (auth.jwt()->>'session_id')::uuid
          else null
        end
        and (s.not_after is null or s.not_after > now()))
$$;
revoke all on function ipix_private.has_current_shoot_session() from public,anon,authenticated,service_role;

-- ADAPT pinned IPI-1084 / IPI-1083 RPC bodies; private privileged implementation
-- with an explicit invoker API. No direct table grants; the role check is
-- inside the transaction and locks current membership before consequential writes.
create function ipix_private.shoot_actor_role(p_brand uuid, p_actor uuid)
returns text language sql volatile security invoker set search_path = '' as $$
  select m.role from public.brands b
  join public.org_members m on m.org_id=b.org_id
  join auth.users u on u.id=m.user_id
  join public.profiles p on p.id=u.id
  where b.id=p_brand and m.user_id=p_actor and u.is_anonymous is false
    and u.email is not null and u.email<>''
  for share of m,u
$$;
revoke all on function ipix_private.shoot_actor_role(uuid,uuid) from public,anon,authenticated,service_role;
create function ipix_private.stage_shoot_plan_revision(
  p_brand_id uuid,
  p_workflow_run_id text,
  p_plan jsonb,
  p_staged_by uuid,
  p_agent_thread_id text default null,
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_plan_hash text;
  v_role text;
  v_revision integer;
  v_id uuid;
begin
  if p_brand_id is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'brand is required');
  end if;
  if p_workflow_run_id is null or btrim(p_workflow_run_id) = '' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'workflow run is required');
  end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'plan must be a jsonb object');
  end if;
  if not exists (select 1 from public.brands b where b.id = p_brand_id) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'detail', 'brand not found');
  end if;
  if p_staged_by is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'staged_by is not a known user');
  end if;

  -- Serialise staging and deciding for one planner run: decide_shoot_plan_revision
  -- takes the same transaction-scoped key, which makes the superseded-revision
  -- check and the decision write atomic with respect to a concurrent stage and
  -- keeps max(revision) + 1 race-free. Released automatically on commit/rollback.
  perform pg_advisory_xact_lock(hashtextextended(p_workflow_run_id, 0));

  -- The trusted server supplies the verified actor; recheck the actual membership.
  v_role := ipix_private.shoot_actor_role(p_brand_id, p_staged_by);
  if v_role is null or v_role not in ('owner','editor') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if exists (select 1 from shoot.shoot_plan_approvals a
      where a.workflow_run_id=p_workflow_run_id and a.brand_id<>p_brand_id) then
    return jsonb_build_object('ok', false, 'code', 'REVISION_CONFLICT');
  end if;
  v_plan_hash := encode(extensions.digest(p_plan::text, 'sha256'), 'hex');

  select coalesce(max(a.revision), 0) + 1
    into v_revision
    from shoot.shoot_plan_approvals a
   where a.workflow_run_id = p_workflow_run_id;

  insert into shoot.shoot_plan_approvals (
    brand_id, workflow_run_id, agent_thread_id, revision, plan, plan_hash, status, staged_by, expires_at
  )
  values (
    p_brand_id, p_workflow_run_id, p_agent_thread_id, v_revision, p_plan, v_plan_hash, 'pending', p_staged_by, p_expires_at
  )
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'approvalId', v_id,
    'revision', v_revision,
    'planHash', v_plan_hash,
    'status', 'pending'
  );
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'REVISION_CONFLICT', 'detail', 'a revision was staged concurrently; retry');
  when foreign_key_violation then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'staged_by is not a known user');
  when data_exception then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
end;
$$;

create function ipix_private.decide_shoot_plan_revision(
  p_approval_id uuid,
  p_revision integer,
  p_plan_hash text,
  p_decision text,
  p_idempotency_key text,
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_request_hash text;
  v_row shoot.shoot_plan_approvals%rowtype;
  v_response jsonb;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  if p_approval_id is null or p_revision is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'approval and revision are required');
  end if;
  if p_plan_hash is null or btrim(p_plan_hash) = '' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'the exact reviewed plan hash is required');
  end if;
  if p_idempotency_key is null or btrim(p_idempotency_key) = '' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'idempotency key is required');
  end if;
  if p_decision is null
     or p_decision not in ('approved', 'rejected', 'changes_requested', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'decision must be approved, rejected, changes_requested or cancelled');
  end if;

  select * into v_row
    from shoot.shoot_plan_approvals a
   where a.id = p_approval_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  -- Same transaction-scoped run key as stage_shoot_plan_revision (row lock first, then
  -- this key — staging takes only this key, so there is no lock cycle). Together
  -- they make the superseded-revision check below and the decision write atomic: a
  -- concurrent stage either commits before this check runs, or waits until this
  -- decision has committed.
  perform pg_advisory_xact_lock(hashtextextended(v_row.workflow_run_id, 0));

  -- Deciding a plan review is an editor/owner action: a viewer membership is
  -- not sufficient authority to approve or reject an AI plan.
  if not exists (
    select 1 from public.brands b
     where b.id = v_row.brand_id and ipix_private.shoot_actor_role(b.id, v_actor) in ('owner','editor')
  ) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'detail', 'only an owner or editor of the brand org may decide');
  end if;

  v_request_hash := encode(
    extensions.digest(
      jsonb_build_array(p_approval_id, p_revision, p_plan_hash, p_decision, p_note)::text,
      'sha256'
    ),
    'hex'
  );

  -- Replay is scoped to the deciding operator: the same idempotency key from a
  -- different actor is a conflict, never someone else's replayed payload.
  if v_row.idempotency_key is not null and v_row.idempotency_key = p_idempotency_key then
    if v_row.decided_by = v_actor and v_row.request_hash = v_request_hash then
      return jsonb_set(coalesce(v_row.result_payload, '{}'::jsonb), '{replayed}', 'true'::jsonb);
    end if;
    return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_CONFLICT');
  end if;

  -- Only the newest staged revision may be decided. Staging a newer revision
  -- supersedes every earlier one, so an approval can never be recorded against a
  -- plan the operator is no longer looking at.
  if exists (
    select 1 from shoot.shoot_plan_approvals newer
     where newer.workflow_run_id = v_row.workflow_run_id
       and newer.revision > v_row.revision
  ) then
    return jsonb_build_object(
      'ok', false,
      'code', 'SUPERSEDED_REVISION',
      'detail', 'a newer revision has been staged; decide the current revision instead',
      'currentRevision', (
        select max(newer.revision) from shoot.shoot_plan_approvals newer
         where newer.workflow_run_id = v_row.workflow_run_id
      )
    );
  end if;

  if v_row.revision <> p_revision or v_row.plan_hash <> p_plan_hash then
    return jsonb_build_object(
      'ok', false,
      'code', 'STALE_REVISION',
      'detail', 'the reviewed revision is no longer current; reload before deciding',
      'currentRevision', v_row.revision,
      'currentPlanHash', v_row.plan_hash,
      'status', v_row.status
    );
  end if;

  if v_row.status <> 'pending' then
    return jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_DECIDED',
      'detail', 'this revision already has a decision',
      'status', v_row.status,
      'decidedAt', v_row.decided_at,
      'decidedBy', v_row.decided_by
    );
  end if;

  if v_row.expires_at is not null and v_row.expires_at < now() then
    return jsonb_build_object('ok', false, 'code', 'EXPIRED', 'detail', 'this revision expired before a decision');
  end if;

  v_response := jsonb_build_object(
    'ok', true,
    'replayed', false,
    'approvalId', v_row.id,
    'revision', v_row.revision,
    'planHash', v_row.plan_hash,
    'decision', p_decision,
    'status', p_decision,
    'decidedAt', now(),
    'decidedBy', v_actor
  );

  update shoot.shoot_plan_approvals
     set status = p_decision,
         decided_by = v_actor,
         decided_at = now(),
         decision_note = p_note,
         idempotency_key = p_idempotency_key,
         request_hash = v_request_hash,
         result_payload = v_response
   where id = v_row.id;

  return v_response;
exception
  when data_exception then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
end;
$$;

create function ipix_private.get_shoot_plan_approval(
  p_approval_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row shoot.shoot_plan_approvals%rowtype;
  v_recomputed text;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  if p_approval_id is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'approval is required');
  end if;

  select * into v_row from shoot.shoot_plan_approvals a where a.id = p_approval_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  if not exists (
    select 1 from public.brands b
     where b.id = v_row.brand_id and ipix_private.membership_role(b.org_id) is not null
  ) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

  v_recomputed := encode(extensions.digest(v_row.plan::text, 'sha256'), 'hex');

  return jsonb_build_object(
    'ok', true,
    'approvalId', v_row.id,
    'brandId', v_row.brand_id,
    'workflowRunId', v_row.workflow_run_id,
    'agentThreadId', v_row.agent_thread_id,
    'revision', v_row.revision,
    'planHash', v_row.plan_hash,
    'hashMatches', v_recomputed = v_row.plan_hash,
    'isCurrent', v_row.revision = (
      select max(newer.revision) from shoot.shoot_plan_approvals newer
       where newer.workflow_run_id = v_row.workflow_run_id
    ),
    'status', v_row.status,
    'plan', v_row.plan,
    'decisionNote', v_row.decision_note,
    'decidedAt', v_row.decided_at,
    'decidedBy', v_row.decided_by,
    'expiresAt', v_row.expires_at,
    'createdAt', v_row.created_at
  );
end;
$$;

create function ipix_private.get_shoot_plan_approval_proof(
  p_approval_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row shoot.shoot_plan_approvals%rowtype;
  v_recomputed text;
begin
  if p_approval_id is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'approval is required');
  end if;

  select * into v_row from shoot.shoot_plan_approvals a where a.id = p_approval_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  -- hashMatches is recomputed from the stored bytes on every read, so the
  -- workflow proves the decision was made against the artifact it staged rather
  -- than trusting anything carried in the resume payload.
  v_recomputed := encode(extensions.digest(v_row.plan::text, 'sha256'), 'hex');

  return jsonb_build_object(
    'ok', true,
    'approvalId', v_row.id,
    'brandId', v_row.brand_id,
    'workflowRunId', v_row.workflow_run_id,
    'revision', v_row.revision,
    'planHash', v_row.plan_hash,
    'status', v_row.status,
    'decision', v_row.status,
    'hashMatches', v_recomputed = v_row.plan_hash,
    'isCurrent', v_row.revision = (
      select max(newer.revision) from shoot.shoot_plan_approvals newer
       where newer.workflow_run_id = v_row.workflow_run_id
    )
  );
end;
$$;

create function ipix_private.save_approved_shoot(p_approval_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_approval shoot.shoot_plan_approvals%rowtype;
  v_plan jsonb;
  v_recomputed_hash text;
  v_existing_id uuid;
  v_shoot_id uuid;
  v_item jsonb;
  v_name text;
  v_brief text;
  v_planned_type text;
  v_storage_type shoot.shoot_type;
  v_location text;
  v_start_date date;
  v_end_date date;
  v_budget numeric;
  v_currency text;
  v_channels text[];
  v_deliverable_ids uuid[] := array[]::uuid[];
  v_deliverable_id uuid;
  v_shot_id uuid;
  v_link text;
  v_link_index integer;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  if p_approval_id is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;

  select * into v_approval
    from shoot.shoot_plan_approvals a
   where a.id = p_approval_id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_approval.workflow_run_id, 0)
  );

  if not exists (
    select 1 from public.brands b
     where b.id = v_approval.brand_id
       and ipix_private.shoot_actor_role(b.id, v_actor) in ('owner','editor')
  ) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

  v_recomputed_hash := encode(extensions.digest(v_approval.plan::text, 'sha256'), 'hex');
  if v_recomputed_hash is distinct from v_approval.plan_hash then
    return jsonb_build_object('ok', false, 'code', 'HASH_MISMATCH');
  end if;
  if v_approval.status is distinct from 'approved' then
    return jsonb_build_object('ok', false, 'code', 'NOT_APPROVED');
  end if;
  select s.id into v_existing_id
    from shoot.shoots s
   where s.approval_id = v_approval.id;
  if found then
    return jsonb_build_object('ok', true, 'shootId', v_existing_id, 'replayed', true);
  end if;

  if exists (
    select 1 from shoot.shoot_plan_approvals newer
     where newer.workflow_run_id = v_approval.workflow_run_id
       and newer.revision > v_approval.revision
  ) then
    return jsonb_build_object('ok', false, 'code', 'SUPERSEDED_REVISION');
  end if;

  v_plan := v_approval.plan;
  if jsonb_typeof(v_plan #> '{deliverablesResult,deliverables}') is distinct from 'array'
     or jsonb_typeof(v_plan #> '{shotListResult,shots}') is distinct from 'array' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PLAN');
  end if;
  if jsonb_array_length(v_plan #> '{deliverablesResult,deliverables}') = 0
     or jsonb_array_length(v_plan #> '{shotListResult,shots}') = 0 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PLAN');
  end if;
  v_name := nullif(btrim(v_plan #>> '{shootName,value}'), '');
  if v_plan #>> '{shootName,status}' is distinct from 'confirmed' or v_name is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PLAN', 'detail', 'confirmed shootName is required');
  end if;
  v_brief := case when v_plan #>> '{brief,status}' = 'confirmed' then v_plan #>> '{brief,value}' else null end;
  v_location := case when v_plan #>> '{location,status}' = 'confirmed' then v_plan #>> '{location,value}' else null end;
  if v_plan #>> '{schedule,status}' = 'confirmed' then
    v_start_date := nullif(v_plan #>> '{schedule,value,startDate}', '')::date;
    v_end_date := nullif(v_plan #>> '{schedule,value,endDate}', '')::date;
  end if;

  v_planned_type := v_plan #>> '{shootTypeResult,shootType}';
  v_storage_type := case v_planned_type
    when 'ecommerce_pdp' then 'studio_ecommerce'::shoot.shoot_type
    when 'packshot' then 'studio_ecommerce'::shoot.shoot_type
    when 'editorial' then 'editorial_vogue'::shoot.shoot_type
    when 'campaign' then 'editorial_campaign'::shoot.shoot_type
    when 'lookbook' then 'editorial_campaign'::shoot.shoot_type
    when 'ugc_style' then 'video_motion'::shoot.shoot_type
    else null
  end;
  if v_storage_type is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PLAN', 'detail', 'recognized shoot type is required');
  end if;

  if v_plan->'channels' is null
     or jsonb_typeof(v_plan->'channels') is distinct from 'array'
     or jsonb_array_length(v_plan->'channels') = 0 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PLAN', 'detail', 'channels are required');
  end if;
  select array_agg(value order by ordinality) into v_channels
  from jsonb_array_elements_text(v_plan->'channels') with ordinality as c(value, ordinality);

  if v_plan #>> '{budgetResult,status}' = 'ok' then
    v_budget := nullif(v_plan #>> '{budgetResult,total}', '')::numeric;
    v_currency := nullif(v_plan #>> '{budgetResult,currency}', '');
  end if;

  insert into shoot.shoots (
    brand_id, name, type, brief, target_channels, estimated_budget, currency,
    budget_breakdown, created_by, status, location, start_date, end_date,
    approval_id, approval_revision, approval_plan_hash, approved_plan, planned_shoot_type
  ) values (
    v_approval.brand_id, v_name, v_storage_type, v_brief, v_channels::shoot.channel[], v_budget,
    coalesce(v_currency, 'USD'), v_plan->'budgetResult', v_actor, 'planning', v_location,
    v_start_date, v_end_date, v_approval.id, v_approval.revision, v_approval.plan_hash,
    v_plan, v_planned_type
  ) returning id into v_shoot_id;

  if jsonb_typeof(v_plan #> '{deliverablesResult,deliverables}') = 'array' then
    for v_item in
      select value
      from jsonb_array_elements(v_plan #> '{deliverablesResult,deliverables}')
    loop
      insert into shoot.shoot_deliverables (
        shoot_id, channel, format, quantity, aspect_ratio, origin
      ) values (
        v_shoot_id,
        (v_item->>'channel')::shoot.channel,
        nullif(v_item->>'format', ''),
        (v_item->>'quantity')::integer,
        case
          when coalesce(v_item->>'format', '') ~ '^[0-9]+:[0-9]+'
          then split_part(v_item->>'format', ' ', 1)
          else null
        end,
        'ai_approved'
      ) returning id into v_deliverable_id;
      v_deliverable_ids := array_append(v_deliverable_ids, v_deliverable_id);
    end loop;
  end if;

  if jsonb_typeof(v_plan #> '{shotListResult,shots}') = 'array' then
    for v_item in select value from jsonb_array_elements(v_plan #> '{shotListResult,shots}')
    loop
      insert into shoot.shot_list (
        shoot_id, description, style_notes, "order", origin, status, angle, lighting, reference_id
      ) values (
        v_shoot_id,
        v_item->>'description',
        nullif(v_item->>'notes', ''),
        coalesce((v_item->>'shotNumber')::integer, 0),
        'ai_approved',
        'pending',
        nullif(v_item->>'angle', ''),
        nullif(v_item->>'lighting', ''),
        nullif(v_item->>'referenceId', '')::uuid
      ) returning id into v_shot_id;

      if jsonb_typeof(v_item->'deliverableIds') = 'array' then
        for v_link in select value from jsonb_array_elements_text(v_item->'deliverableIds')
        loop
          if v_link !~ '^d-[0-9]+$' then
            raise exception 'invalid deliverable link id' using errcode = '22023';
          end if;
          v_link_index := substring(v_link from 3)::integer + 1;
          if v_link_index < 1 or v_link_index > coalesce(array_length(v_deliverable_ids, 1), 0) then
            raise exception 'deliverable link index out of range' using errcode = '22023';
          end if;
          insert into shoot.shot_deliverable_links (shot_id, deliverable_id, shoot_id)
          values (v_shot_id, v_deliverable_ids[v_link_index], v_shoot_id)
          on conflict do nothing;
        end loop;
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'shootId', v_shoot_id, 'replayed', false);
exception
  when invalid_text_representation or data_exception or not_null_violation or check_violation or foreign_key_violation then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PLAN');
end;
$$;

-- Candidate narrow readback; deliberately not the legacy full-media RPC.
create function ipix_private.get_saved_shoot(p_shoot_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select ipix_private.has_current_shoot_session()) is not true
    then jsonb_build_object('ok',false,'code','UNAUTHENTICATED')
    else coalesce((
    select jsonb_build_object('ok',true,'shoot',to_jsonb(s),
      'deliverables',coalesce((select jsonb_agg(to_jsonb(d) order by d.id)
        from shoot.shoot_deliverables d where d.shoot_id=s.id),'[]'::jsonb),
      'shots',coalesce((select jsonb_agg(to_jsonb(l) order by l."order",l.id)
        from shoot.shot_list l where l.shoot_id=s.id),'[]'::jsonb),
      'links',coalesce((select jsonb_agg(to_jsonb(x) order by x.shot_id,x.deliverable_id)
        from shoot.shot_deliverable_links x where x.shoot_id=s.id),'[]'::jsonb))
    from shoot.shoots s join public.brands b on b.id=s.brand_id
    where s.id=p_shoot_id and ipix_private.membership_role(b.org_id) is not null
  ),jsonb_build_object('ok',false,'code','NOT_FOUND')) end
$$;

-- Text-only Planner references; no media/preview claim. No production seed.
create function ipix_private.list_shoot_references()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select ipix_private.has_current_shoot_session()) is true
    and exists (select 1 from public.org_members m where m.user_id=auth.uid())
    then coalesce((select jsonb_agg(to_jsonb(r) order by r.category,r.subcategory,r.angle,r.id)
      from (select id,reference_key,category,subcategory,angle,description,channel_fit,model_type,background,tags
        from shoot.shot_type_references order by category,subcategory,angle,id limit 500) r),'[]'::jsonb)
    else '[]'::jsonb end
$$;

create function ipix_private.protect_shoot_revision()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if (new.id,new.brand_id,new.workflow_run_id,new.revision,new.plan,new.plan_hash,new.agent_thread_id,new.expires_at)
     is distinct from (old.id,old.brand_id,old.workflow_run_id,old.revision,old.plan,old.plan_hash,old.agent_thread_id,old.expires_at) then
    raise exception 'Approval identity is immutable' using errcode='23514';
  end if;
  return new;
end
$$;
create trigger approval_revision_immutable before update on shoot.shoot_plan_approvals
for each row execute function ipix_private.protect_shoot_revision();
create trigger approval_touch before update on shoot.shoot_plan_approvals
for each row execute function ipix_private.touch_updated_at();

create function ipix_private.protect_saved_shoot()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if (new.id,new.brand_id,new.approval_id,new.approval_revision,new.approval_plan_hash,new.approved_plan,new.planned_shoot_type)
     is distinct from (old.id,old.brand_id,old.approval_id,old.approval_revision,old.approval_plan_hash,old.approved_plan,old.planned_shoot_type) then
    raise exception 'Saved shoot identity is immutable' using errcode='23514';
  end if;
  return new;
end
$$;
create trigger saved_shoot_identity before update on shoot.shoots
for each row execute function ipix_private.protect_saved_shoot();
create trigger saved_shoot_touch before update on shoot.shoots
for each row execute function ipix_private.touch_updated_at();
create function ipix_private.protect_reference_key()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if (new.id,new.reference_key) is distinct from (old.id,old.reference_key) then
    raise exception 'Reference identity is immutable' using errcode='23514';
  end if;
  return new;
end
$$;
create trigger reference_identity before update on shoot.shot_type_references
for each row execute function ipix_private.protect_reference_key();
-- Private shoot relations are deny-by-default; no API role can directly read or write them.
-- All authorized access is through the narrowly scoped RPCs below.

grant usage on schema ipix_private to service_role;

alter table shoot.shoot_plan_approvals enable row level security;

revoke all on table shoot.shoot_plan_approvals from public, anon, authenticated, service_role;

alter table shoot.shoots enable row level security;

revoke all on table shoot.shoots from public, anon, authenticated, service_role;

alter table shoot.shoot_deliverables enable row level security;

revoke all on table shoot.shoot_deliverables from public, anon, authenticated, service_role;

alter table shoot.shot_type_references enable row level security;

revoke all on table shoot.shot_type_references from public, anon, authenticated, service_role;

alter table shoot.shot_list enable row level security;

revoke all on table shoot.shot_list from public, anon, authenticated, service_role;

alter table shoot.shot_deliverable_links enable row level security;

revoke all on table shoot.shot_deliverable_links from public, anon, authenticated, service_role;

revoke all on function ipix_private.protect_shoot_revision() from public,anon,authenticated,service_role;

revoke all on function ipix_private.protect_saved_shoot() from public,anon,authenticated,service_role;

revoke all on function ipix_private.protect_reference_key() from public,anon,authenticated,service_role;

create function public.stage_shoot_plan_revision(p_brand_id uuid, p_workflow_run_id text, p_plan jsonb, p_staged_by uuid, p_agent_thread_id text default null, p_expires_at timestamptz default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.stage_shoot_plan_revision(p_brand_id, p_workflow_run_id, p_plan, p_staged_by, p_agent_thread_id, p_expires_at)
$$;

revoke all on function ipix_private.stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) from public,anon,authenticated,service_role;

revoke all on function public.stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) from public,anon,authenticated,service_role;

grant execute on function ipix_private.stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) to service_role;

grant execute on function public.stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) to service_role;

create function public.decide_shoot_plan_revision(p_approval_id uuid, p_revision integer, p_plan_hash text, p_decision text, p_idempotency_key text, p_note text default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.decide_shoot_plan_revision(p_approval_id, p_revision, p_plan_hash, p_decision, p_idempotency_key, p_note)
$$;

revoke all on function ipix_private.decide_shoot_plan_revision(uuid,integer,text,text,text,text) from public,anon,authenticated,service_role;

revoke all on function public.decide_shoot_plan_revision(uuid,integer,text,text,text,text) from public,anon,authenticated,service_role;

grant execute on function ipix_private.decide_shoot_plan_revision(uuid,integer,text,text,text,text) to authenticated;

grant execute on function public.decide_shoot_plan_revision(uuid,integer,text,text,text,text) to authenticated;

create function public.get_shoot_plan_approval(p_approval_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.get_shoot_plan_approval(p_approval_id)
$$;

revoke all on function ipix_private.get_shoot_plan_approval(uuid) from public,anon,authenticated,service_role;

revoke all on function public.get_shoot_plan_approval(uuid) from public,anon,authenticated,service_role;

grant execute on function ipix_private.get_shoot_plan_approval(uuid) to authenticated;

grant execute on function public.get_shoot_plan_approval(uuid) to authenticated;

create function public.get_shoot_plan_approval_proof(p_approval_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.get_shoot_plan_approval_proof(p_approval_id)
$$;

revoke all on function ipix_private.get_shoot_plan_approval_proof(uuid) from public,anon,authenticated,service_role;

revoke all on function public.get_shoot_plan_approval_proof(uuid) from public,anon,authenticated,service_role;

grant execute on function ipix_private.get_shoot_plan_approval_proof(uuid) to service_role;

grant execute on function public.get_shoot_plan_approval_proof(uuid) to service_role;

create function public.save_approved_shoot(p_approval_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.save_approved_shoot(p_approval_id)
$$;

revoke all on function ipix_private.save_approved_shoot(uuid) from public,anon,authenticated,service_role;

revoke all on function public.save_approved_shoot(uuid) from public,anon,authenticated,service_role;

grant execute on function ipix_private.save_approved_shoot(uuid) to authenticated;

grant execute on function public.save_approved_shoot(uuid) to authenticated;

create function public.get_saved_shoot(p_shoot_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.get_saved_shoot(p_shoot_id)
$$;

revoke all on function ipix_private.get_saved_shoot(uuid) from public,anon,authenticated,service_role;

revoke all on function public.get_saved_shoot(uuid) from public,anon,authenticated,service_role;

grant execute on function ipix_private.get_saved_shoot(uuid) to authenticated;

grant execute on function public.get_saved_shoot(uuid) to authenticated;

create function public.list_shoot_references() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.list_shoot_references()
$$;

revoke all on function ipix_private.list_shoot_references() from public,anon,authenticated,service_role;

revoke all on function public.list_shoot_references() from public,anon,authenticated,service_role;

grant execute on function ipix_private.list_shoot_references() to authenticated;

grant execute on function public.list_shoot_references() to authenticated;
