-- IPI-1595. Price on the immutable proposal, one key per person and command, and the booking functions.
-- Generated from supabase/schemas; the Supabase CLI adds no transaction, so this file has its own.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local check_function_bodies = off;

alter table "booking"."request_revisions"
  add column "price_minor" bigint;

alter table "booking"."request_revisions"
  add column "currency" text;

alter table "booking"."request_revisions"
  add column "price_expires_at" timestamp with time zone;

create or replace function booking.is_available (
  p_org      uuid,
  p_resource uuid,
  p_span     tstzrange
)
  returns boolean
  language sql
  stable
  set search_path to ''
  AS $function$
  with evidence as (
    select 'rule' as source, a.availability,
      a.trusted and a.observed_at <= now() and now() < a.fresh_until as usable,
      booking.local_instant(d.day + a.local_start, r.time_zone, a.availability <> 'available') as starts_at,
      booking.local_instant(d.day + a.local_end, r.time_zone, a.availability = 'available') as ends_at
    from booking.resources r
    join booking.availability_rules a on a.org_id = r.org_id and a.resource_id = r.id
    cross join lateral (
      select (lower(p_span) at time zone r.time_zone)::date + n as day
      from generate_series(0, (upper(p_span) at time zone r.time_zone)::date
        - (lower(p_span) at time zone r.time_zone)::date) n
    ) d
    where r.org_id = p_org and r.id = p_resource and a.iso_weekday = extract(isodow from d.day)
    union all
    select 'exception', x.availability,
      x.trusted and x.observed_at <= now() and now() < x.fresh_until, x.starts_at, x.ends_at
    from booking.availability_exceptions x
    where x.org_id = p_org and x.resource_id = p_resource
      and tstzrange(x.starts_at, x.ends_at) && p_span
  ), spans as (
    select source, availability, usable, tstzrange(starts_at, ends_at) as span
    from evidence where starts_at < ends_at
  )
  select coalesce((
    coalesce(range_agg(span) filter (where source = 'rule' and availability = 'available' and usable), '{}'::tstzmultirange)
    - coalesce(range_agg(span) filter (where source = 'rule' and availability <> 'available'), '{}'::tstzmultirange)
    + coalesce(range_agg(span) filter (where source = 'exception' and availability = 'available' and usable), '{}'::tstzmultirange)
    - coalesce(range_agg(span) filter (where source = 'exception' and availability <> 'available'), '{}'::tstzmultirange)
  ) @> p_span, false)
  from spans
$function$;

create or replace function booking.local_instant (
  p_local    timestamp without time zone,
  p_zone     text,
  p_earliest boolean
)
  returns timestamp with time zone
  language sql
  stable
  set search_path to ''
  AS $function$
  select case when p_earliest and (
      (p_local at time zone p_zone) at time zone p_zone <> p_local
      or ((p_local at time zone p_zone) - interval '1 hour') at time zone p_zone = p_local)
    then (p_local at time zone p_zone) - interval '1 hour'
    else p_local at time zone p_zone end
$function$;

create or replace function booking.proposal_hash (
  p_revision booking.request_revisions
)
  returns text
  language sql
  stable
  set search_path to ''
  set "TimeZone" to 'UTC'
  AS $function$
  select encode(extensions.digest(to_jsonb(p_revision)::text, 'sha256'), 'hex')
$function$;

create or replace function ipix_private.begin_booking_command (
  p_key     text,
  p_request jsonb
)
  returns jsonb
  language plpgsql
  set search_path to ''
  AS $function$
declare
  v_actor uuid := (select auth.uid());
  v_org uuid;
  v_hash text := encode(extensions.digest(p_request::text, 'sha256'), 'hex');
  v_payload jsonb;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  if (auth.jwt()->>'client_id') is not null then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if p_key is null or btrim(p_key) = '' or char_length(p_key) > 200 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'idempotency key is required');
  end if;
  -- One booking command at a time per person, so a repeat cannot race its original.
  perform pg_advisory_xact_lock(hashtextextended('booking:' || v_actor::text, 0));
  select m.org_id into v_org from public.org_members m
  join auth.users u on u.id = m.user_id
  join public.profiles p on p.id = u.id
  where m.user_id = v_actor and m.role in ('owner','editor')
    and u.is_anonymous is false and u.email is not null and u.email <> ''
  for share of m,u;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select e.payload into v_payload from booking.events e
  where e.org_id = v_org and e.actor_id = v_actor and e.command_key = p_key;
  if found then
    if v_payload->>'requestHash' is distinct from v_hash then
      return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_CONFLICT');
    end if;
    return (v_payload->'result') || jsonb_build_object('replayed', true);
  end if;
  return jsonb_build_object('org', v_org, 'hash', v_hash);
end;
$function$;

create or replace function ipix_private.decide_booking_request (
  p_request_id      uuid,
  p_revision        integer,
  p_proposal_hash   text,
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
  v_begin jsonb;
  v_org uuid;
  v_group uuid;
  v_row booking.request_revisions%rowtype;
  v_requirement uuid;
  v_resource uuid;
  v_capacity integer;
  v_unit integer;
  v_occupied tstzrange;
  v_hold_until timestamptz;
  v_result jsonb;
begin
  v_begin := ipix_private.begin_booking_command(p_idempotency_key,
    jsonb_build_array('decide', p_request_id, p_revision, p_proposal_hash, p_decision, p_note));
  if v_begin ? 'ok' then
    return v_begin;
  end if;
  v_org := (v_begin->>'org')::uuid;
  if p_request_id is null or p_revision is null or p_proposal_hash is null
     or p_decision is null or p_decision not in ('approved','rejected') or char_length(p_note) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  select q.booking_group_id into v_group from booking.requests q
  where q.org_id = v_org and q.id = p_request_id for no key update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  -- The request lock above keeps this the newest revision until commit.
  select * into strict v_row from booking.request_revisions v
  where v.org_id = v_org and v.booking_group_id = v_group and v.request_id = p_request_id
  order by v.revision desc limit 1;
  if v_row.revision > p_revision then
    return jsonb_build_object('ok', false, 'code', 'SUPERSEDED_REVISION', 'currentRevision', v_row.revision);
  end if;
  if v_row.revision <> p_revision or booking.proposal_hash(v_row) <> p_proposal_hash then
    return jsonb_build_object('ok', false, 'code', 'STALE_REVISION', 'currentRevision', v_row.revision);
  end if;
  if exists (select from booking.events e
      where e.org_id = v_org and e.booking_group_id = v_group and e.request_id = p_request_id
        and e.revision = p_revision and e.event_type = 'decision'
        and (p_decision = 'approved' or e.payload->>'decision' = 'rejected')) then
    return jsonb_build_object('ok', false, 'code', 'ALREADY_DECIDED');
  end if;

  if p_decision = 'approved' then
    v_requirement := (v_row.allocations->0->>'requirement_id')::uuid;
    v_resource := (v_row.allocations->0->>'resource_id')::uuid;
    v_occupied := tstzrange(v_row.starts_at - make_interval(mins => v_row.buffer_before_minutes),
      v_row.ends_at + make_interval(mins => v_row.buffer_after_minutes));
    -- Approvals for one space run one at a time. Whatever writes availability must take this lock too.
    select r.capacity into strict v_capacity from booking.resources r
    where r.org_id = v_org and r.id = v_resource for no key update;
    if v_row.starts_at <= clock_timestamp() then
      return jsonb_build_object('ok', false, 'code', 'START_PASSED');
    end if;
    if v_row.price_expires_at is null or v_row.price_expires_at <= clock_timestamp() then
      return jsonb_build_object('ok', false, 'code', 'PRICE_EXPIRED');
    end if;
    update booking.reservations r set state = 'expired'
    where r.org_id = v_org and r.resource_id = v_resource and r.state = 'held' and r.hold_until <= clock_timestamp();
    select n into v_unit from generate_series(1, v_capacity) n
    where not exists (select from booking.reservations r
      where r.org_id = v_org and r.resource_id = v_resource and r.unit_no = n
        and r.state in ('held','confirmed') and r.occupied && v_occupied)
    order by n limit 1;
    if v_unit is null or not booking.is_available(v_org, v_resource, v_occupied) then
      return jsonb_build_object('ok', false, 'code', 'UNAVAILABLE');
    end if;
    -- A hold never outlasts the price or the start.
    v_hold_until := least(clock_timestamp() + interval '48 hours', v_row.price_expires_at, v_row.starts_at);
  end if;

  v_result := jsonb_build_object('ok', true, 'replayed', false, 'requestId', p_request_id, 'revision', p_revision,
    'decision', p_decision, 'status', case p_decision when 'approved' then 'held' else 'rejected' end,
    'holdUntil', v_hold_until);
  -- Same lock the reservation trigger takes, before the decision, so two writers wait instead of deadlocking.
  perform from booking.request_revisions v
  where v.org_id = v_org and v.booking_group_id = v_group and v.request_id = p_request_id and v.revision = p_revision
  for update;
  insert into booking.events(org_id, booking_group_id, request_id, revision, actor_id, event_type, command_key, payload)
  values (v_org, v_group, p_request_id, p_revision, (select auth.uid()), 'decision', p_idempotency_key,
    jsonb_build_object('decision', p_decision, 'note', p_note, 'requestHash', v_begin->>'hash', 'result', v_result));
  if p_decision = 'approved' then
    insert into booking.reservations(org_id, booking_group_id, request_id, revision, requirement_id, resource_id,
      unit_no, allocation_unit, state, hold_until)
    values (v_org, v_group, p_request_id, p_revision, v_requirement, v_resource, v_unit, 1, 'held', v_hold_until);
  else
    update booking.reservations r set state = 'released'
    where r.org_id = v_org and r.booking_group_id = v_group and r.request_id = p_request_id
      and r.revision = p_revision and r.state in ('held','confirmed');
  end if;
  return v_result;
exception
  when exclusion_violation then
    return jsonb_build_object('ok', false, 'code', 'UNAVAILABLE');
  when check_violation then
    -- The ledger refused it, for example because the shoot's own approval was cancelled.
    return jsonb_build_object('ok', false, 'code', 'NOT_ALLOWED');
end;
$function$;

create or replace function ipix_private.get_booking_request (
  p_request_id uuid
)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path to ''
  AS $function$
declare
  v_row booking.request_revisions%rowtype;
  v_rejected boolean;
  v_state text;
  v_hold_until timestamptz;
  v_result jsonb;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  select v.* into v_row from public.org_members m
  join booking.request_revisions v on v.org_id = m.org_id
  where m.user_id = (select auth.uid()) and ipix_private.membership_role(m.org_id) is not null
    and v.request_id = p_request_id
  order by v.revision desc limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select coalesce(bool_or(e.payload->>'decision' = 'rejected'), false) into v_rejected from booking.events e
  where e.org_id = v_row.org_id and e.booking_group_id = v_row.booking_group_id
    and e.request_id = v_row.request_id and e.revision = v_row.revision and e.event_type = 'decision';
  select case when r.state = 'held' and r.hold_until <= now() then 'expired' else r.state end, r.hold_until
    into v_state, v_hold_until from booking.reservations r
  where r.org_id = v_row.org_id and r.booking_group_id = v_row.booking_group_id
    and r.request_id = v_row.request_id and r.revision = v_row.revision limit 1;
  select jsonb_build_object('ok', true, 'requestId', v_row.request_id, 'revision', v_row.revision,
    'proposalHash', booking.proposal_hash(v_row),
    'status', case when v_rejected then 'rejected' else coalesce(v_state, 'pending') end,
    'holdUntil', v_hold_until, 'shootId', g.shoot_id,
    'resourceId', r.id, 'resourceName', r.display_name, 'timeZone', r.time_zone,
    'startsAt', v_row.starts_at, 'endsAt', v_row.ends_at,
    'bufferBeforeMinutes', v_row.buffer_before_minutes, 'bufferAfterMinutes', v_row.buffer_after_minutes,
    'priceMinor', v_row.price_minor, 'currency', v_row.currency, 'priceExpiresAt', v_row.price_expires_at)
  into strict v_result
  from booking.groups g
  join booking.resources r on r.org_id = g.org_id and r.id = (v_row.allocations->0->>'resource_id')::uuid
  where g.org_id = v_row.org_id and g.id = v_row.booking_group_id;
  return v_result;
end;
$function$;

create or replace function ipix_private.record_booking_response (
  p_request_id      uuid,
  p_revision        integer,
  p_response        text,
  p_evidence_ref    text,
  p_idempotency_key text
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_begin jsonb;
  v_org uuid;
  v_group uuid;
  v_result jsonb;
begin
  v_begin := ipix_private.begin_booking_command(p_idempotency_key,
    jsonb_build_array('respond', p_request_id, p_revision, p_response, p_evidence_ref));
  if v_begin ? 'ok' then
    return v_begin;
  end if;
  v_org := (v_begin->>'org')::uuid;
  if p_request_id is null or p_revision is null or p_response is null or p_response not in ('accepted','declined')
     or p_evidence_ref is null or btrim(p_evidence_ref) = '' or char_length(p_evidence_ref) > 500 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  select q.booking_group_id into v_group from booking.requests q
  where q.org_id = v_org and q.id = p_request_id for no key update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  update booking.reservations r set state = 'expired'
  where r.org_id = v_org and r.booking_group_id = v_group and r.request_id = p_request_id
    and r.state = 'held' and r.hold_until <= clock_timestamp();
  update booking.reservations r set state = case p_response when 'accepted' then 'confirmed' else 'released' end
  where r.org_id = v_org and r.booking_group_id = v_group and r.request_id = p_request_id and r.revision = p_revision
    and (r.state = 'held' or (r.state = 'confirmed' and p_response = 'declined'));
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NO_ACTIVE_HOLD');
  end if;
  v_result := jsonb_build_object('ok', true, 'replayed', false, 'requestId', p_request_id, 'revision', p_revision,
    'status', case p_response when 'accepted' then 'confirmed' else 'released' end);
  insert into booking.events(org_id, booking_group_id, request_id, revision, actor_id, event_type, command_key, payload)
  values (v_org, v_group, p_request_id, p_revision, (select auth.uid()), 'supplier_evidence', p_idempotency_key,
    jsonb_build_object('response', p_response, 'evidenceRef', p_evidence_ref, 'requestHash', v_begin->>'hash', 'result', v_result));
  return v_result;
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'code', 'NOT_ALLOWED');
end;
$function$;

create or replace function ipix_private.submit_booking_request (
  p_resource_id           uuid,
  p_starts_at             timestamp with time zone,
  p_ends_at               timestamp with time zone,
  p_price_minor           bigint,
  p_currency              text,
  p_price_expires_at      timestamp with time zone,
  p_idempotency_key       text,
  p_request_id            uuid                     default null::uuid,
  p_shoot_id              uuid                     default null::uuid,
  p_buffer_before_minutes integer                  default 0,
  p_buffer_after_minutes  integer                  default 0,
  p_expected_revision     integer                  default null::integer
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_begin jsonb;
  v_org uuid;
  v_kind text;
  v_group uuid;
  v_request uuid := p_request_id;
  v_requirement uuid;
  v_revision integer := 1;
  v_row booking.request_revisions%rowtype;
  v_result jsonb;
begin
  v_begin := ipix_private.begin_booking_command(p_idempotency_key, jsonb_build_array('submit',
    p_resource_id, extract(epoch from p_starts_at), extract(epoch from p_ends_at), p_price_minor, p_currency,
    extract(epoch from p_price_expires_at), p_request_id, p_shoot_id, p_buffer_before_minutes, p_buffer_after_minutes, p_expected_revision));
  if v_begin ? 'ok' then
    return v_begin;
  end if;
  v_org := (v_begin->>'org')::uuid;
  if (p_starts_at > clock_timestamp() and p_starts_at < clock_timestamp() + interval '2 years'
      and p_ends_at > p_starts_at and p_ends_at <= p_starts_at + interval '31 days'
      and p_price_minor between 0 and 100000000 and p_currency in ('USD','EUR','GBP','CAD','AUD')
      and p_price_expires_at > clock_timestamp() and isfinite(p_price_expires_at)
      and p_buffer_before_minutes between 0 and 1440 and p_buffer_after_minutes between 0 and 1440
      and (p_request_id is null or p_shoot_id is null)
      and (p_request_id is null) = (p_expected_revision is null)) is not true then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  select r.kind into v_kind from booking.resources r where r.org_id = v_org and r.id = p_resource_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if v_kind <> 'space' then
    return jsonb_build_object('ok', false, 'code', 'UNSUPPORTED_RESOURCE');
  end if;
  -- An early answer only: approval checks again under lock.
  if not booking.is_available(v_org, p_resource_id, tstzrange(
      p_starts_at - make_interval(mins => p_buffer_before_minutes),
      p_ends_at + make_interval(mins => p_buffer_after_minutes))) then
    return jsonb_build_object('ok', false, 'code', 'UNAVAILABLE');
  end if;

  if v_request is not null then
    -- Every command on a request takes this lock first, so its revisions and decisions cannot interleave.
    select q.booking_group_id into v_group from booking.requests q
    where q.org_id = v_org and q.id = v_request for no key update;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
    end if;
    update booking.reservations r set state = 'expired'
    where r.org_id = v_org and r.booking_group_id = v_group and r.request_id = v_request
      and r.state = 'held' and r.hold_until <= clock_timestamp();
    if exists (select from booking.reservations r
        where r.org_id = v_org and r.booking_group_id = v_group and r.request_id = v_request
          and r.state in ('held','confirmed')) then
      return jsonb_build_object('ok', false, 'code', 'ACTIVE_RESERVATION');
    end if;
    select v.revision + 1, (v.allocations->0->>'requirement_id')::uuid into strict v_revision, v_requirement
    from booking.request_revisions v
    where v.org_id = v_org and v.booking_group_id = v_group and v.request_id = v_request
    order by v.revision desc limit 1;
    if v_revision <> p_expected_revision + 1 then
      return jsonb_build_object('ok', false, 'code', 'SUPERSEDED_REVISION', 'currentRevision', v_revision - 1);
    end if;
  else
    if p_shoot_id is null then
      insert into booking.groups(org_id) values (v_org) returning id into v_group;
    else
      if not exists (select from shoot.shoots s join public.brands b on b.id = s.brand_id
          where s.id = p_shoot_id and b.org_id = v_org) then
        return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
      end if;
      insert into booking.groups(org_id, shoot_id) values (v_org, p_shoot_id) on conflict (shoot_id) do nothing;
      select g.id into strict v_group from booking.groups g where g.org_id = v_org and g.shoot_id = p_shoot_id;
    end if;
    insert into booking.requirements(org_id, booking_group_id, role_name, quantity)
    values (v_org, v_group, 'Space', 1) returning id into v_requirement;
    insert into booking.requests(org_id, booking_group_id) values (v_org, v_group) returning id into v_request;
  end if;

  insert into booking.request_revisions(org_id, booking_group_id, request_id, revision, shoot_revision, plan_hash,
    allocations, starts_at, ends_at, buffer_before_minutes, buffer_after_minutes, price_minor, currency, price_expires_at)
  select v_org, v_group, v_request, v_revision, s.approval_revision, s.approval_plan_hash,
    jsonb_build_array(jsonb_build_object('requirement_id', v_requirement, 'resource_id', p_resource_id, 'quantity', 1)),
    p_starts_at, p_ends_at, p_buffer_before_minutes, p_buffer_after_minutes, p_price_minor, p_currency, p_price_expires_at
  from booking.groups g left join shoot.shoots s on s.id = g.shoot_id
  where g.org_id = v_org and g.id = v_group
  returning * into v_row;

  v_result := jsonb_build_object('ok', true, 'replayed', false, 'requestId', v_request, 'revision', v_revision,
    'proposalHash', booking.proposal_hash(v_row), 'status', 'pending');
  insert into booking.events(org_id, booking_group_id, request_id, revision, actor_id, event_type, command_key, payload)
  values (v_org, v_group, v_request, v_revision, (select auth.uid()), 'command_result', p_idempotency_key,
    jsonb_build_object('requestHash', v_begin->>'hash', 'result', v_result));
  return v_result;
exception
  when data_exception then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  when check_violation then
    -- The ledger refused it, for example because the shoot's own approval was cancelled.
    return jsonb_build_object('ok', false, 'code', 'NOT_ALLOWED');
end;
$function$;

create or replace function public.decide_booking_request (
  p_request_id      uuid,
  p_revision        integer,
  p_proposal_hash   text,
  p_decision        text,
  p_idempotency_key text,
  p_note            text    default null::text
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.decide_booking_request(p_request_id, p_revision, p_proposal_hash, p_decision, p_idempotency_key, p_note)
$function$;

revoke all
  on function
    "public"."decide_booking_request"(uuid, integer, text, text, text, text)
  from public, "anon", "service_role";

create or replace function public.get_booking_request (
  p_request_id uuid
)
  returns jsonb
  language sql
  stable
  set search_path to ''
  AS $function$
  select ipix_private.get_booking_request(p_request_id)
$function$;

revoke all
  on function "public"."get_booking_request"(uuid)
  from public, "anon", "service_role";

create or replace function public.record_booking_response (
  p_request_id      uuid,
  p_revision        integer,
  p_response        text,
  p_evidence_ref    text,
  p_idempotency_key text
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.record_booking_response(p_request_id, p_revision, p_response, p_evidence_ref, p_idempotency_key)
$function$;

revoke all
  on function
    "public"."record_booking_response"(uuid, integer, text, text, text)
  from public, "anon", "service_role";

create or replace function public.submit_booking_request (
  p_resource_id           uuid,
  p_starts_at             timestamp with time zone,
  p_ends_at               timestamp with time zone,
  p_price_minor           bigint,
  p_currency              text,
  p_price_expires_at      timestamp with time zone,
  p_idempotency_key       text,
  p_request_id            uuid                     default null::uuid,
  p_shoot_id              uuid                     default null::uuid,
  p_buffer_before_minutes integer                  default 0,
  p_buffer_after_minutes  integer                  default 0,
  p_expected_revision     integer                  default null::integer
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.submit_booking_request(p_resource_id, p_starts_at, p_ends_at, p_price_minor, p_currency, p_price_expires_at, p_idempotency_key, p_request_id, p_shoot_id, p_buffer_before_minutes, p_buffer_after_minutes, p_expected_revision)
$function$;

revoke all
  on function "public"."submit_booking_request"(uuid, timestamp
    with time zone,
    timestamp with time zone,
    bigint,
    text, timestamp with time zone, text, uuid, uuid, integer, integer, integer)
  from public, "anon", "service_role";

alter table "booking"."request_revisions"
  add constraint "complete_price"
    check
    ((num_nulls(price_minor, currency, price_expires_at) = ANY (ARRAY[0, 3])));

alter table "booking"."request_revisions"
  add constraint "request_revisions_currency_check"
    check
    ((currency = ANY (ARRAY['USD'::text, 'EUR'::text, 'GBP'::text, 'CAD'::text,
    'AUD'::text])));

alter table "booking"."request_revisions"
  add constraint "request_revisions_price_expires_at_check"
    check (isfinite(price_expires_at));

alter table "booking"."request_revisions"
  add constraint "request_revisions_price_minor_check"
    check (((price_minor >= 0) AND (price_minor <= 100000000)));

create unique index events_command_key_idx on booking.events
  using btree (org_id, actor_id, command_key);

create unique index request_revisions_request_idx on booking.request_revisions
  using btree (org_id, request_id, revision);

create unique index requests_id_idx on booking.requests using btree (org_id, id);

revoke all
  on function "booking"."is_available"(uuid, uuid, tstzrange)
  from public;

revoke all
  on function
    "booking"."local_instant"(timestamp without time zone, text, boolean)
  from public;

revoke all
  on function "booking"."proposal_hash"(booking.request_revisions)
  from public;

revoke all
  on function "ipix_private"."begin_booking_command"(text, jsonb)
  from public;

revoke all
  on function
    "ipix_private"."decide_booking_request"(uuid, integer, text, text, text,
    text)
  from public;

grant execute
  on function
    "ipix_private"."decide_booking_request"(uuid, integer, text, text, text,
    text)
  to "authenticated";

revoke all on function "ipix_private"."get_booking_request"(uuid) from public;

grant execute
  on function "ipix_private"."get_booking_request"(uuid)
  to "authenticated";

revoke all
  on function
    "ipix_private"."record_booking_response"(uuid, integer, text, text, text)
  from public;

grant execute
  on function
    "ipix_private"."record_booking_response"(uuid, integer, text, text, text)
  to "authenticated";

revoke all
  on function "ipix_private"."submit_booking_request"(uuid, timestamp
    with time zone,
    timestamp with time zone,
    bigint,
    text, timestamp with time zone, text, uuid, uuid, integer, integer, integer)
  from public;

grant execute
  on function "ipix_private"."submit_booking_request"(uuid, timestamp
    with time zone,
    timestamp with time zone,
    bigint,
    text, timestamp with time zone, text, uuid, uuid, integer, integer, integer)
  to "authenticated";

grant execute
  on function
    "public"."decide_booking_request"(uuid, integer, text, text, text, text)
  to "authenticated";

revoke all
  on function
    "public"."decide_booking_request"(uuid, integer, text, text, text, text)
  from "postgres";

grant execute
  on function
    "public"."decide_booking_request"(uuid, integer, text, text, text, text)
  to "postgres";

grant execute
  on function "public"."get_booking_request"(uuid)
  to "authenticated";

revoke all on function "public"."get_booking_request"(uuid) from "postgres";

grant execute on function "public"."get_booking_request"(uuid) to "postgres";

grant execute
  on function
    "public"."record_booking_response"(uuid, integer, text, text, text)
  to "authenticated";

revoke all
  on function
    "public"."record_booking_response"(uuid, integer, text, text, text)
  from "postgres";

grant execute
  on function
    "public"."record_booking_response"(uuid, integer, text, text, text)
  to "postgres";

grant execute
  on function "public"."submit_booking_request"(uuid, timestamp
    with time zone,
    timestamp with time zone,
    bigint,
    text, timestamp with time zone, text, uuid, uuid, integer, integer, integer)
  to "authenticated";

revoke all
  on function "public"."submit_booking_request"(uuid, timestamp
    with time zone,
    timestamp with time zone,
    bigint,
    text, timestamp with time zone, text, uuid, uuid, integer, integer, integer)
  from "postgres";

grant execute
  on function "public"."submit_booking_request"(uuid, timestamp
    with time zone,
    timestamp with time zone,
    bigint,
    text, timestamp with time zone, text, uuid, uuid, integer, integer, integer)
  to "postgres";

-- The generator leaves out revokes its own defaults do not need; hosted defaults may differ.
revoke all on function booking.local_instant(timestamp,text,boolean) from public, anon, authenticated, service_role;
revoke all on function booking.is_available(uuid,uuid,tstzrange) from public, anon, authenticated, service_role;
revoke all on function booking.proposal_hash(booking.request_revisions) from public, anon, authenticated, service_role;
revoke all on function ipix_private.begin_booking_command(text,jsonb) from public, anon, authenticated, service_role;
revoke all on function ipix_private.submit_booking_request(uuid,timestamptz,timestamptz,bigint,text,timestamptz,text,uuid,uuid,integer,integer,integer) from public, anon, authenticated, service_role;
grant execute on function ipix_private.submit_booking_request(uuid,timestamptz,timestamptz,bigint,text,timestamptz,text,uuid,uuid,integer,integer,integer) to authenticated;
revoke all on function public.submit_booking_request(uuid,timestamptz,timestamptz,bigint,text,timestamptz,text,uuid,uuid,integer,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.submit_booking_request(uuid,timestamptz,timestamptz,bigint,text,timestamptz,text,uuid,uuid,integer,integer,integer) to authenticated;
revoke all on function ipix_private.decide_booking_request(uuid,integer,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function ipix_private.decide_booking_request(uuid,integer,text,text,text,text) to authenticated;
revoke all on function public.decide_booking_request(uuid,integer,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.decide_booking_request(uuid,integer,text,text,text,text) to authenticated;
revoke all on function ipix_private.record_booking_response(uuid,integer,text,text,text) from public, anon, authenticated, service_role;
grant execute on function ipix_private.record_booking_response(uuid,integer,text,text,text) to authenticated;
revoke all on function public.record_booking_response(uuid,integer,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.record_booking_response(uuid,integer,text,text,text) to authenticated;
revoke all on function ipix_private.get_booking_request(uuid) from public, anon, authenticated, service_role;
grant execute on function ipix_private.get_booking_request(uuid) to authenticated;
revoke all on function public.get_booking_request(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_booking_request(uuid) to authenticated;

commit;
