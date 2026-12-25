set local check_function_bodies = off;

create or replace function ipix_private.decide_shoot_plan_revision (
  p_approval_id     uuid,
  p_revision        integer,
  p_plan_hash       text,
  p_decision        text,
  p_idempotency_key text,
  p_note            text    default null::text
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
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
$function$;

create or replace function ipix_private.save_approved_shoot (
  p_approval_id uuid
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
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
$function$;

create policy "No app brand creates" on "public"."brands"
  as restrictive
  for insert
  to "authenticated"
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));

create policy "No app brand edits" on "public"."brands"
  as restrictive
  for update
  to "authenticated"
  using ((( select (auth.jwt() ->> 'client_id'::text)) is null))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));

create policy "No app member edits" on "public"."org_members"
  as restrictive
  for update
  to "authenticated"
  using ((( select (auth.jwt() ->> 'client_id'::text)) is null))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));

create policy "No app member removals" on "public"."org_members"
  as restrictive
  for delete
  to "authenticated"
  using ((( select (auth.jwt() ->> 'client_id'::text)) is null));

create policy "No app organization creates" on "public"."organizations"
  as restrictive
  for insert
  to "authenticated"
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));

create policy "No app organization edits" on "public"."organizations"
  as restrictive
  for update
  to "authenticated"
  using ((( select (auth.jwt() ->> 'client_id'::text)) is null))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));

create policy "No app profile edits" on "public"."profiles"
  as restrictive
  for update
  to "authenticated"
  using ((( select (auth.jwt() ->> 'client_id'::text)) is null))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
