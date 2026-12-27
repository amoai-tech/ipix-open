set local check_function_bodies = off;

create or replace function ipix_private.submit_shoot_plan_proposal (
  p_brand_id        uuid,
  p_request         jsonb,
  p_plan            jsonb,
  p_idempotency_key text
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_actor uuid := (select auth.uid());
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
  if p_brand_id is null
     or p_idempotency_key is null
     or char_length(btrim(p_idempotency_key)) not between 1 and 200
     or p_request is null
     or p_plan is null
     or p_plan->>'status' is distinct from 'complete'
     or octet_length(p_plan::text) > 1000000 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if coalesce(ipix_private.shoot_actor_role(p_brand_id, v_actor), '') not in ('owner','editor') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

  -- One submission at a time per person, so a repeat and the hourly limit cannot race.
  perform pg_advisory_xact_lock(hashtextextended('submit_shoot_plan:' || v_actor::text, 0));
  -- The run names the key and the request, so a retry still matches after the plan's sources change.
  v_key := 'submit:' || encode(extensions.digest(
    jsonb_build_array(v_actor, p_brand_id, p_idempotency_key)::text, 'sha256'), 'hex') || ':';
  v_run := v_key || encode(extensions.digest(p_request::text, 'sha256'), 'hex');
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
       where a.staged_by = v_actor and starts_with(a.workflow_run_id, 'submit:') and a.created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED');
  end if;
  return ipix_private.stage_shoot_plan_revision(
    p_brand_id, v_run, p_plan, v_actor, null, now() + interval '7 days'
  ) || jsonb_build_object('replayed', false);
end;
$function$;

create or replace function public.submit_shoot_plan_proposal (
  p_brand_id        uuid,
  p_request         jsonb,
  p_plan            jsonb,
  p_idempotency_key text
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.submit_shoot_plan_proposal(p_brand_id, p_request, p_plan, p_idempotency_key)
$function$;

revoke all
  on function "public"."submit_shoot_plan_proposal"(uuid, jsonb, jsonb, text)
  from public, "anon", "service_role";

revoke all
  on function
    "ipix_private"."submit_shoot_plan_proposal"(uuid, jsonb, jsonb, text)
  from public;

grant execute
  on function
    "ipix_private"."submit_shoot_plan_proposal"(uuid, jsonb, jsonb, text)
  to "authenticated";

grant execute
  on function "public"."submit_shoot_plan_proposal"(uuid, jsonb, jsonb, text)
  to "authenticated";

revoke all
  on function "public"."submit_shoot_plan_proposal"(uuid, jsonb, jsonb, text)
  from "postgres";

grant execute
  on function "public"."submit_shoot_plan_proposal"(uuid, jsonb, jsonb, text)
  to "postgres";
