set local check_function_bodies = off;

create or replace function ipix_private.submit_shoot_plan_proposal (
  p_payload   text,
  p_signature text
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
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
$function$;

create or replace function public.submit_shoot_plan_proposal (
  p_payload   text,
  p_signature text
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.submit_shoot_plan_proposal(p_payload, p_signature)
$function$;

revoke all
  on function "public"."submit_shoot_plan_proposal"(text, text)
  from public, "anon", "service_role";

revoke all
  on function "ipix_private"."submit_shoot_plan_proposal"(text, text)
  from public;

grant execute
  on function "ipix_private"."submit_shoot_plan_proposal"(text, text)
  to "authenticated";

grant execute
  on function "public"."submit_shoot_plan_proposal"(text, text)
  to "authenticated";

revoke all
  on function "public"."submit_shoot_plan_proposal"(text, text)
  from "postgres";

grant execute
  on function "public"."submit_shoot_plan_proposal"(text, text)
  to "postgres";
