-- Adds one table and two functions; changes no existing table, row or function.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
-- IPI-1611. Each Allow once on OpenBot's own card that saved something, so it counts once. The mcp
-- function has read the approval, with its exact values, from OpenBot before it signs a request here.
create table ipix_private.openbot_approvals (
  approval_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null,
  request_hash text not null,
  result jsonb not null,
  used_at timestamptz not null default now()
);
create index openbot_approvals_request_idx on ipix_private.openbot_approvals(user_id, request_hash);
alter table ipix_private.openbot_approvals enable row level security;
revoke all on table ipix_private.openbot_approvals from public, anon, authenticated, service_role;

-- Saves the plan a person allowed on OpenBot's card: stage, approve and save, or nothing at all.
-- The mcp function works the plan out and signs it, so an app's token alone reaches nothing here.
create function ipix_private.save_openbot_approved_shoot(p_payload text, p_signature text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_claims text := (select auth.jwt())::text;
  v_secret text;
  v_payload jsonb;
  v_brand uuid;
  v_hash text;
  v_approval text;
  v_used_at timestamptz;
  v_used ipix_private.openbot_approvals%rowtype;
  v_step jsonb;
  v_result jsonb;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  -- Only OpenBot's own registered connection.
  if not exists (
    select 1 from auth.oauth_clients c
      join ipix_private.mcp_oauth_clients m on m.redirect_uri = c.redirect_uris
     where c.id::text = v_claims::jsonb->>'client_id' and c.deleted_at is null
  ) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s
   where s.name = 'openbot_approval_signing_key';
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
  if v_payload->>'actorId' is distinct from v_actor::text then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if v_payload->'request' is null or v_payload->>'tool' is null
     or v_payload #>> '{plan,status}' is distinct from 'complete' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  v_brand := (v_payload->>'brandId')::uuid;
  if coalesce(ipix_private.shoot_actor_role(v_brand, v_actor), '') not in ('owner','editor') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  v_approval := v_payload #>> '{approval,id}';
  v_used_at := (v_payload #>> '{approval,usedAt}')::timestamptz;
  if coalesce(v_approval, '') = '' or v_used_at is null
     or v_used_at not between now() - interval '2 minutes' and now() + interval '10 seconds' then
    return jsonb_build_object('ok', false, 'code', 'NO_APPROVAL');
  end if;

  -- One at a time per person, so two calls cannot use one approval or save one plan twice.
  perform pg_advisory_xact_lock(hashtextextended('openbot_approval:' || v_actor::text, 0));
  v_hash := encode(extensions.digest(
    jsonb_build_array(v_payload->>'tool', v_brand, v_payload->'request')::text, 'sha256'), 'hex');
  select a.* into v_used from ipix_private.openbot_approvals a where a.approval_id = v_approval;
  if found and (v_used.user_id is distinct from v_actor or v_used.request_hash is distinct from v_hash) then
    return jsonb_build_object('ok', false, 'code', 'NO_APPROVAL');
  end if;
  -- The same values again soon after are a retry: answer with what was saved.
  select a.* into v_used from ipix_private.openbot_approvals a
   where a.user_id = v_actor and a.request_hash = v_hash and a.used_at > now() - interval '10 minutes'
   order by a.used_at desc limit 1;
  if found then
    insert into ipix_private.openbot_approvals (approval_id, user_id, tool, request_hash, result, used_at)
    values (v_approval, v_actor, v_payload->>'tool', v_hash, v_used.result, v_used.used_at)
    on conflict (approval_id) do nothing;
    return v_used.result || jsonb_build_object('replayed', true);
  end if;

  begin
    -- The three functions below refuse an app's token. Here the person's own approval stands in for
    -- it, so they see the person's session without the app, until this block ends.
    perform set_config('request.jwt.claims', (v_claims::jsonb - 'client_id')::text, true);
    v_step := ipix_private.stage_shoot_plan_revision(v_brand, 'openbot:' || v_approval,
      v_payload->'plan', v_actor, null, now() + interval '1 hour');
    if (v_step->>'ok')::boolean then
      v_step := ipix_private.decide_shoot_plan_revision((v_step->>'approvalId')::uuid,
        (v_step->>'revision')::integer, v_step->>'planHash', 'approved',
        'openbot:' || v_approval);
    end if;
    if (v_step->>'ok')::boolean then
      v_result := jsonb_build_object('approvalId', v_step->>'approvalId');
      v_step := ipix_private.save_approved_shoot((v_step->>'approvalId')::uuid);
    end if;
    if (v_step->>'ok')::boolean is not true then
      raise exception using errcode = 'P0001', message = v_step->>'code';
    end if;
    perform set_config('request.jwt.claims', v_claims, true);
  exception when raise_exception then
    -- Nothing was kept, the approval included.
    return jsonb_build_object('ok', false, 'code', sqlerrm);
  end;
  v_result := v_result || jsonb_build_object('ok', true, 'shootId', v_step->>'shootId', 'replayed', false);
  insert into ipix_private.openbot_approvals (approval_id, user_id, tool, request_hash, result)
  values (v_approval, v_actor, v_payload->>'tool', v_hash, v_result);
  return v_result;
end;
$$;

create function public.save_openbot_approved_shoot(p_payload text, p_signature text) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.save_openbot_approved_shoot(p_payload, p_signature)
$$;

-- Written out in full: hosted default privileges may differ from the generator's.
revoke all on function ipix_private.save_openbot_approved_shoot(text,text) from public, anon, authenticated, service_role;
grant execute on function ipix_private.save_openbot_approved_shoot(text,text) to authenticated;
revoke all on function public.save_openbot_approved_shoot(text,text) from public, anon, authenticated, service_role;
grant execute on function public.save_openbot_approved_shoot(text,text) to authenticated;

commit;
