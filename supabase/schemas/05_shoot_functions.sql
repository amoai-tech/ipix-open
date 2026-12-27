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

-- The person's own way to send a plan for review, through the consent service that works the plan out.
-- That service signs what it sends with a key held in Vault, so a direct call cannot skip its checks.
-- While Vault holds no key, nobody can submit.
create function ipix_private.submit_shoot_plan_proposal(
  p_payload text,
  p_signature text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_secret text;
  v_payload jsonb;
  v_request jsonb;
  v_plan jsonb;
  v_brand uuid;
  v_key text;
  v_run text;
  v_first shoot.shoot_plan_approvals%rowtype;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  -- Sending for review is the person's own act, never an app's token.
  if (auth.jwt()->>'client_id') is not null then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s
   where s.name = 'shoot_plan_signing_key';
  if coalesce(char_length(v_secret), 0) < 32 then
    return jsonb_build_object('ok', false, 'code', 'DISABLED');
  end if;
  if p_payload is null or octet_length(p_payload) > 1500000 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if encode(extensions.hmac(p_payload, v_secret, 'sha256'), 'hex') is distinct from p_signature then
    return jsonb_build_object('ok', false, 'code', 'UNSIGNED');
  end if;
  v_payload := p_payload::jsonb;
  v_request := v_payload->'request';
  v_plan := v_payload->'plan';
  -- Signed for one person: nobody else can send it.
  if v_payload->>'actorId' is distinct from v_actor::text then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if v_payload->>'idempotencyKey' is null
     or v_request is null
     or v_plan->>'status' is distinct from 'complete' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  v_brand := (v_payload->>'brandId')::uuid;
  if coalesce(ipix_private.shoot_actor_role(v_brand, v_actor), '') not in ('owner','editor') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

  -- One submission at a time per person, so a repeat and the hourly limit cannot race.
  perform pg_advisory_xact_lock(hashtextextended('submit_shoot_plan:' || v_actor::text, 0));
  -- The run names the key and the request, so a retry still matches after the plan's sources change.
  v_key := 'submit:' || encode(extensions.digest(
    jsonb_build_array(v_actor, v_brand, v_payload->>'idempotencyKey')::text, 'sha256'), 'hex') || ':';
  v_run := v_key || encode(extensions.digest(v_request::text, 'sha256'), 'hex');
  select * into v_first from shoot.shoot_plan_approvals a
   where a.workflow_run_id = v_run and a.revision = 1;
  if found then
    return jsonb_build_object('ok', true, 'replayed', true, 'approvalId', v_first.id,
      'revision', v_first.revision, 'planHash', v_first.plan_hash, 'status', v_first.status);
  end if;
  if exists (select 1 from shoot.shoot_plan_approvals a
       where a.staged_by = v_actor and starts_with(a.workflow_run_id, v_key)) then
    return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_CONFLICT');
  end if;
  if (select count(*) from shoot.shoot_plan_approvals a
       where a.staged_by = v_actor and starts_with(a.workflow_run_id, 'submit:')
         and a.created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED');
  end if;
  return ipix_private.stage_shoot_plan_revision(
    v_brand, v_run, v_plan, v_actor, null, now() + interval '7 days'
  ) || jsonb_build_object('replayed', false);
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
  -- Approving and saving are the person's own acts, never an app's token.
  if (auth.jwt()->>'client_id') is not null then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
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
  v_existing_actor uuid;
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
  -- Approving and saving are the person's own acts, never an app's token.
  if (auth.jwt()->>'client_id') is not null then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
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
  select s.id, s.created_by into v_existing_id, v_existing_actor
    from shoot.shoots s
   where s.approval_id = v_approval.id;
  if found then
    -- A retry belongs to whoever saved; an unknown saver fails closed.
    if v_existing_actor is distinct from v_actor then
      return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
    end if;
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

create function ipix_private.validate_itemized_shoot_budget()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_budget jsonb := new.budget_breakdown;
  v_plan jsonb := new.approved_plan;
  v_expenses jsonb;
  v_expense jsonb;
  v_assumption jsonb;
  v_label text;
  v_amount_text text;
  v_amount numeric;
  v_total_text text;
  v_total numeric;
  v_sum numeric := 0;
  v_currency text;
  v_ceiling numeric;
begin
  -- The ceiling binds every saved plan. A budget with no finished total cannot
  -- show that it is within the ceiling, so it is refused too.
  if v_plan ? 'budgetCeiling' then
    if v_budget->>'status' is distinct from 'ok'
       or jsonb_typeof(v_plan->'budgetCeiling') is distinct from 'number'
       or jsonb_typeof(v_budget->'total') is distinct from 'number' then
      raise exception 'Budget ceiling or total is invalid' using errcode='23514';
    end if;
    v_ceiling := (v_plan->>'budgetCeiling')::numeric;
    if v_ceiling <= 0 or (v_budget->>'total')::numeric > v_ceiling then
      raise exception 'Budget total exceeds ceiling' using errcode='23514';
    end if;
  end if;

  if jsonb_typeof(v_budget) is distinct from 'object'
     or not (v_budget ? 'expenses') then
    return new;
  end if;

  v_expenses := v_budget->'expenses';
  if jsonb_typeof(v_expenses) is distinct from 'array'
     or jsonb_array_length(v_expenses) < 1
     or jsonb_array_length(v_expenses) > 100 then
    raise exception 'Itemized budget expenses are invalid' using errcode='23514';
  end if;
  if v_budget->>'status' is distinct from 'ok' then
    raise exception 'Itemized budget is not complete' using errcode='23514';
  end if;
  if jsonb_typeof(v_budget->'missingInputs') is distinct from 'array'
     or jsonb_array_length(v_budget->'missingInputs') > 0 then
    raise exception 'Itemized budget has missing inputs' using errcode='23514';
  end if;
  -- The server states who supplied the expenses; a missing statement is not proof.
  if v_budget->>'expensesSource' is distinct from 'operator' then
    raise exception 'Itemized expenses require operator review' using errcode='23514';
  end if;
  if jsonb_typeof(v_budget->'assumptions') is distinct from 'array' then
    raise exception 'Itemized budget assumptions are invalid' using errcode='23514';
  end if;
  for v_assumption in select value from jsonb_array_elements(v_budget->'assumptions') loop
    if v_assumption->>'key' = 'expenses' and v_assumption->>'source' = 'model' then
      raise exception 'Itemized expenses require operator review' using errcode='23514';
    end if;
  end loop;
  if jsonb_typeof(v_budget->'currency') is distinct from 'string' then
    raise exception 'Itemized budget currency is invalid' using errcode='23514';
  end if;
  v_currency := v_budget->>'currency';
  if v_currency not in ('USD','EUR','GBP','CAD','AUD') then
    raise exception 'Itemized budget currency is invalid' using errcode='23514';
  end if;

  for v_expense in select value from jsonb_array_elements(v_expenses) loop
    if jsonb_typeof(v_expense) is distinct from 'object'
       or jsonb_typeof(v_expense->'label') is distinct from 'string'
       or jsonb_typeof(v_expense->'amountMinor') is distinct from 'number' then
      raise exception 'Itemized budget expense is invalid' using errcode='23514';
    end if;
    v_label := btrim(v_expense->>'label');
    if char_length(v_label) < 1 or char_length(v_label) > 120 then
      raise exception 'Itemized budget expense label is invalid' using errcode='23514';
    end if;
    v_amount_text := v_expense->>'amountMinor';
    if v_amount_text is null or v_amount_text !~ '^[0-9]+$' then
      raise exception 'Itemized budget amountMinor is invalid' using errcode='23514';
    end if;
    v_amount := v_amount_text::numeric;
    if v_amount > 100000000 then
      raise exception 'Itemized budget amountMinor is out of range' using errcode='23514';
    end if;
    v_sum := v_sum + v_amount;
  end loop;

  if jsonb_typeof(v_budget->'total') is distinct from 'number' then
    raise exception 'Itemized budget total is invalid' using errcode='23514';
  end if;
  v_total_text := v_budget->>'total';
  if v_total_text is null or v_total_text !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception 'Itemized budget total is invalid' using errcode='23514';
  end if;
  v_total := v_total_text::numeric;
  if v_total <> v_sum / 100 then
    raise exception 'Itemized budget total must match expenses' using errcode='23514';
  end if;
  if v_total > 99999999.99 then
    raise exception 'Itemized budget total is out of range' using errcode='23514';
  end if;

  return new;
end
$$;
create trigger shoots_itemized_budget_check
before insert or update of budget_breakdown, approved_plan on shoot.shoots
for each row execute function ipix_private.validate_itemized_shoot_budget();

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
