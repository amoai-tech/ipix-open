-- Adds two tables and four functions; changes no existing table, row or function.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
-- IPI-1611. A person's Allow once on OpenBot's own card, sent here by OpenBot as it happens, so an
-- app's token can carry out exactly one approved action. Everything else an app sends stays refused.

-- Which Supabase account an OpenBot person is: from the email Supabase itself verified at sign-in.
create table ipix_private.openbot_people (
  openbot_user_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade
);
create index openbot_people_user_idx on ipix_private.openbot_people(user_id);

create table ipix_private.openbot_approvals (
  approval_id text primary key,
  openbot_user_id text not null,
  tool text not null,
  decided_at timestamptz not null,
  used_at timestamptz,
  request_hash text,
  result jsonb,
  constraint openbot_approvals_use check ((used_at is null) = (request_hash is null) and (used_at is null) = (result is null))
);
create index openbot_approvals_person_idx on ipix_private.openbot_approvals(openbot_user_id, tool);

alter table ipix_private.openbot_people enable row level security;
alter table ipix_private.openbot_approvals enable row level security;
revoke all on table ipix_private.openbot_people from public, anon, authenticated, service_role;
revoke all on table ipix_private.openbot_approvals from public, anon, authenticated, service_role;

-- Called only by the mcp function, after it has checked the key OpenBot sends its records with.
create function ipix_private.record_openbot_activity(p_people jsonb, p_approvals jsonb)
returns void language sql volatile security definer set search_path = '' as $$
  insert into ipix_private.openbot_people (openbot_user_id, user_id)
  select distinct on (p.id) p.id, u.id
    from jsonb_to_recordset(p_people) as p(id text, email text)
    join auth.users u on lower(u.email) = lower(p.email)
   where p.id is not null and u.email_confirmed_at is not null and u.is_anonymous is false
   order by p.id
  on conflict (openbot_user_id) do update set user_id = excluded.user_id;
  insert into ipix_private.openbot_approvals (approval_id, openbot_user_id, tool, decided_at)
  select a.id, a.person, a.tool, a.decided_at
    from jsonb_to_recordset(p_approvals) as a(id text, person text, tool text, decided_at timestamptz)
  on conflict (approval_id) do nothing;
$$;

create function public.record_openbot_activity(p_people jsonb, p_approvals jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.record_openbot_activity(p_people, p_approvals)
$$;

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
  v_approval ipix_private.openbot_approvals%rowtype;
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
  if not exists (select 1 from ipix_private.openbot_people p where p.user_id = v_actor) then
    return jsonb_build_object('ok', false, 'code', 'UNKNOWN_PERSON');
  end if;

  -- One at a time per person, so two calls cannot take one approval or save one plan twice.
  perform pg_advisory_xact_lock(hashtextextended('openbot_approval:' || v_actor::text, 0));
  v_hash := encode(extensions.digest(
    jsonb_build_array(v_payload->>'tool', v_brand, v_payload->'request')::text, 'sha256'), 'hex');
  -- The same request again soon after is a retry: answer it with what was saved.
  select a.result into v_result
    from ipix_private.openbot_approvals a
    join ipix_private.openbot_people p on p.openbot_user_id = a.openbot_user_id
   where p.user_id = v_actor and a.request_hash = v_hash and a.used_at > now() - interval '10 minutes'
   order by a.used_at desc limit 1;
  if found then
    return v_result || jsonb_build_object('replayed', true);
  end if;
  select a.* into v_approval
    from ipix_private.openbot_approvals a
    join ipix_private.openbot_people p on p.openbot_user_id = a.openbot_user_id
   where p.user_id = v_actor and a.tool = v_payload->>'tool' and a.used_at is null
     and a.decided_at between now() - interval '2 minutes' and now() + interval '10 seconds'
   order by a.decided_at limit 1 for update of a;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NO_APPROVAL');
  end if;

  begin
    -- The three functions below refuse an app's token. Here the person's own approval stands in for
    -- it, so they see the person's session without the app, until this block ends.
    perform set_config('request.jwt.claims', (v_claims::jsonb - 'client_id')::text, true);
    v_step := ipix_private.stage_shoot_plan_revision(v_brand, 'openbot:' || v_approval.approval_id,
      v_payload->'plan', v_actor, null, now() + interval '1 hour');
    if (v_step->>'ok')::boolean then
      v_step := ipix_private.decide_shoot_plan_revision((v_step->>'approvalId')::uuid,
        (v_step->>'revision')::integer, v_step->>'planHash', 'approved',
        'openbot:' || v_approval.approval_id);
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
  update ipix_private.openbot_approvals set used_at = now(), request_hash = v_hash, result = v_result
   where approval_id = v_approval.approval_id;
  return v_result;
end;
$$;

create function public.save_openbot_approved_shoot(p_payload text, p_signature text) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.save_openbot_approved_shoot(p_payload, p_signature)
$$;

-- Written out in full: hosted default privileges may differ from the generator's.
revoke all on function ipix_private.record_openbot_activity(jsonb,jsonb) from public, anon, authenticated, service_role;
grant execute on function ipix_private.record_openbot_activity(jsonb,jsonb) to service_role;
revoke all on function public.record_openbot_activity(jsonb,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_openbot_activity(jsonb,jsonb) to service_role;
revoke all on function ipix_private.save_openbot_approved_shoot(text,text) from public, anon, authenticated, service_role;
grant execute on function ipix_private.save_openbot_approved_shoot(text,text) to authenticated;
revoke all on function public.save_openbot_approved_shoot(text,text) from public, anon, authenticated, service_role;
grant execute on function public.save_openbot_approved_shoot(text,text) to authenticated;

commit;
