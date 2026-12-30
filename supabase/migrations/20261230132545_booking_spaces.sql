-- IPI-1595. Studios, their weekly hours and closed dates.
-- Generated from supabase/schemas; the Supabase CLI adds no transaction, so this file has its own.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local check_function_bodies = off;

alter table "booking"."resources"
  add column "revision" integer not null default 1;

create or replace function ipix_private.begin_booking_command (
  p_key     text,
  p_request jsonb
)
  returns jsonb
  language plpgsql
  set search_path to ''
  AS $function$
declare
  v_writer jsonb := ipix_private.booking_writer();
  v_hash text := encode(extensions.digest(p_request::text, 'sha256'), 'hex');
  v_payload jsonb;
begin
  if v_writer ? 'ok' then
    return v_writer;
  end if;
  if p_key is null or btrim(p_key) = '' or char_length(p_key) > 200 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'detail', 'idempotency key is required');
  end if;
  select e.payload into v_payload from booking.events e
  where e.org_id = (v_writer->>'org')::uuid and e.actor_id = (select auth.uid()) and e.command_key = p_key;
  if found then
    if v_payload->>'requestHash' is distinct from v_hash then
      return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_CONFLICT');
    end if;
    return (v_payload->'result') || jsonb_build_object('replayed', true);
  end if;
  return v_writer || jsonb_build_object('hash', v_hash);
end;
$function$;

create or replace function ipix_private.block_booking_space (
  p_resource_id uuid,
  p_starts_at   timestamp with time zone,
  p_ends_at     timestamp with time zone
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_writer jsonb := ipix_private.booking_writer();
  v_org uuid := (v_writer->>'org')::uuid;
  v_id uuid;
begin
  if v_writer ? 'ok' then
    return v_writer;
  end if;
  if (isfinite(p_starts_at) and isfinite(p_ends_at) and p_starts_at < p_ends_at and p_ends_at > now()
      and p_ends_at <= least(p_starts_at, now() + interval '2 years') + interval '366 days' and p_starts_at < now() + interval '2 years') is not true then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  perform from booking.resources r
  where r.org_id = v_org and r.id = p_resource_id and r.kind = 'space' for no key update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  -- Expiring first waits for a confirmation in progress, so the check below sees its result.
  update booking.reservations r set state = 'expired'
  where r.org_id = v_org and r.resource_id = p_resource_id and r.state = 'held' and r.hold_until <= clock_timestamp();
  if exists (select from booking.reservations r
      where r.org_id = v_org and r.resource_id = p_resource_id and r.state in ('held','confirmed')
        and r.occupied && tstzrange(p_starts_at, p_ends_at)) then
    return jsonb_build_object('ok', false, 'code', 'ACTIVE_RESERVATION');
  end if;
  -- The same block sent twice is one block. An imported closure is not this person's block.
  select x.id into v_id from booking.availability_exceptions x
  where x.org_id = v_org and x.resource_id = p_resource_id and x.availability = 'busy'
    and starts_with(x.source_ref, 'person:') and x.starts_at = p_starts_at and x.ends_at = p_ends_at limit 1;
  if not found then
    insert into booking.availability_exceptions(org_id, resource_id, starts_at, ends_at,
      availability, source_ref, trusted, observed_at, fresh_until)
    values (v_org, p_resource_id, p_starts_at, p_ends_at, 'busy', 'person:' || (select auth.uid())::text, true, now(),
      greatest(p_ends_at, now() + interval '1 day'))
    returning id into v_id;
  end if;
  return jsonb_build_object('ok', true, 'blockId', v_id);
end;
$function$;

create or replace function ipix_private.booking_writer()
  returns jsonb
  language plpgsql
  set search_path to ''
  AS $function$
declare
  v_actor uuid := (select auth.uid());
  v_org uuid;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED');
  end if;
  if (auth.jwt()->>'client_id') is not null then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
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
  return jsonb_build_object('org', v_org);
end;
$function$;

create or replace function ipix_private.list_booking_spaces (
  p_from timestamp with time zone default null::timestamp with time zone,
  p_to   timestamp with time zone default null::timestamp with time zone
)
  returns jsonb
  language sql
  stable
  security definer
  set search_path to ''
  AS $function$
  select case when (select ipix_private.has_current_shoot_session()) is not true
    then jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED')
    when (isfinite(w.f) and isfinite(w.t) and w.f < w.t and w.t <= least(w.f, '9999-01-01Z') + interval '366 days') is not true
    then jsonb_build_object('ok', false, 'code', 'INVALID_INPUT')
    else jsonb_build_object('ok', true, 'from', w.f, 'to', w.t, 'spaces', coalesce((
      select jsonb_agg(jsonb_build_object('resourceId', r.id, 'revision', r.revision, 'name', r.display_name, 'timeZone', r.time_zone,
        'hours', coalesce((select jsonb_agg(jsonb_build_object('weekday', a.iso_weekday,
            'opens', left(a.local_start::text, 5), 'closes', left(a.local_end::text, 5))
            order by a.iso_weekday, a.local_start)
          from booking.availability_rules a
          where a.org_id = r.org_id and a.resource_id = r.id and a.availability = 'available'
            and a.trusted and a.fresh_until > now()), '[]'::jsonb),
        'hoursValidUntil', (select min(a.fresh_until) from booking.availability_rules a
          where a.org_id = r.org_id and a.resource_id = r.id and a.availability = 'available' and a.trusted),
        'blocked', coalesce((select jsonb_agg(jsonb_build_object('blockId', x.id, 'startsAt', x.starts_at, 'endsAt', x.ends_at,
            'removable', x.availability = 'busy' and starts_with(x.source_ref, 'person:'))
            order by x.starts_at)
          from booking.availability_exceptions x
          where x.org_id = r.org_id and x.resource_id = r.id and x.availability <> 'available' and x.starts_at < w.t and x.ends_at > w.f), '[]'::jsonb),
        'booked', coalesce((select jsonb_agg(jsonb_build_object('requestId', v.request_id, 'status', v.state,
            'startsAt', lower(v.occupied), 'endsAt', upper(v.occupied)) order by v.occupied)
          from booking.reservations v
          where v.org_id = r.org_id and v.resource_id = r.id and lower(v.occupied) < w.t and upper(v.occupied) > w.f
            and (v.state = 'confirmed' or (v.state = 'held' and v.hold_until > now()))), '[]'::jsonb))
        order by lower(r.display_name))
      from public.org_members m
      join booking.resources r on r.org_id = m.org_id and r.kind = 'space'
      where m.user_id = (select auth.uid()) and ipix_private.membership_role(m.org_id) is not null), '[]'::jsonb)) end
  -- least() keeps the date arithmetic in range, so an extreme date is refused instead of failing.
  from (select coalesce(p_from, now()) f, coalesce(p_to, least(coalesce(p_from, now()), '9999-01-01Z') + interval '90 days') t) w
$function$;

create or replace function ipix_private.save_booking_space (
  p_name              text,
  p_time_zone         text,
  p_hours             jsonb,
  p_resource_id       uuid    default null::uuid,
  p_expected_revision integer default null::integer
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_writer jsonb := ipix_private.booking_writer();
  v_org uuid := (v_writer->>'org')::uuid;
  v_name text := btrim(p_name);
  v_id uuid := p_resource_id;
  v_revision integer := 1;
begin
  if v_writer ? 'ok' then
    return v_writer;
  end if;
  if v_name is null or v_name = '' or char_length(v_name) > 120 or p_time_zone is null
     or (p_resource_id is null) <> (p_expected_revision is null)
     or jsonb_typeof(p_hours) is distinct from 'array' or jsonb_array_length(p_hours) > 28
     or exists (select from jsonb_array_elements(p_hours) h
       where (h->>'opens' ~ '^[0-9]{2}:[0-9]{2}$' and h->>'closes' ~ '^[0-9]{2}:[0-9]{2}$'
         and h->>'weekday' ~ '^[1-7]$') is not true) then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if v_id is null then
    insert into booking.resources(org_id, kind, display_name, time_zone)
    values (v_org, 'space', v_name, p_time_zone) returning id into v_id;
  else
    -- This update takes the row lock itself, before any hours change.
    update booking.resources r set display_name = v_name, time_zone = p_time_zone, revision = r.revision + 1
    where r.org_id = v_org and r.id = v_id and r.kind = 'space' and r.revision = p_expected_revision
    returning r.revision into v_revision;
    if not found then
      select r.revision into v_revision from booking.resources r
      where r.org_id = v_org and r.id = v_id and r.kind = 'space';
      if found then
        return jsonb_build_object('ok', false, 'code', 'SUPERSEDED_REVISION', 'currentRevision', v_revision);
      end if;
      return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
    end if;
    delete from booking.availability_rules a where a.org_id = v_org and a.resource_id = v_id;
  end if;
  -- A person's word on opening hours counts for 180 days, then someone has to save them again.
  insert into booking.availability_rules(org_id, resource_id, iso_weekday, local_start, local_end,
    availability, source_ref, trusted, observed_at, fresh_until)
  select v_org, v_id, (h->>'weekday')::smallint, (h->>'opens')::time, (h->>'closes')::time,
    'available', 'person:' || (select auth.uid())::text, true, now(), now() + interval '180 days'
  from jsonb_array_elements(p_hours) h;
  -- Bookings stay as they are; outsideHours names the ones the new hours no longer cover.
  return jsonb_build_object('ok', true, 'resourceId', v_id, 'revision', v_revision, 'outsideHours', coalesce((
    select jsonb_agg(v.request_id order by v.occupied) from booking.reservations v
    where v.org_id = v_org and v.resource_id = v_id and upper(v.occupied) > now()
      and (v.state = 'confirmed' or (v.state = 'held' and v.hold_until > now()))
      and not booking.is_available(v_org, v_id, v.occupied)), '[]'::jsonb));
exception
  when unique_violation then
    -- Only a repeated add gets the existing id; after a rename it would be a different studio.
    return jsonb_build_object('ok', false, 'code', 'NAME_TAKEN', 'resourceId', (
      select r.id from booking.resources r
      where p_resource_id is null and r.org_id = v_org and r.kind = 'space' and lower(r.display_name) = lower(v_name)));
  when data_exception or check_violation then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
end;
$function$;

create or replace function ipix_private.unblock_booking_space (
  p_resource_id uuid,
  p_block_id    uuid
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_writer jsonb := ipix_private.booking_writer();
  v_org uuid := (v_writer->>'org')::uuid;
begin
  if v_writer ? 'ok' then
    return v_writer;
  end if;
  perform from booking.resources r
  where r.org_id = v_org and r.id = p_resource_id and r.kind = 'space' for no key update;
  delete from booking.availability_exceptions x
  where x.org_id = v_org and x.resource_id = p_resource_id and x.id = p_block_id and x.availability = 'busy'
    and starts_with(x.source_ref, 'person:');
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.block_booking_space (
  p_resource_id uuid,
  p_starts_at   timestamp with time zone,
  p_ends_at     timestamp with time zone
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.block_booking_space(p_resource_id, p_starts_at, p_ends_at)
$function$;

revoke all
  on function "public"."block_booking_space"(uuid, timestamp
    with time zone, timestamp with time zone)
  from public, "anon", "service_role";

create or replace function public.list_booking_spaces (
  p_from timestamp with time zone default null::timestamp with time zone,
  p_to   timestamp with time zone default null::timestamp with time zone
)
  returns jsonb
  language sql
  stable
  set search_path to ''
  AS $function$
  select ipix_private.list_booking_spaces(p_from, p_to)
$function$;

revoke all
  on function "public"."list_booking_spaces"(timestamp with time zone, timestamp
    with time zone)
  from public, "anon", "service_role";

create or replace function public.save_booking_space (
  p_name              text,
  p_time_zone         text,
  p_hours             jsonb,
  p_resource_id       uuid    default null::uuid,
  p_expected_revision integer default null::integer
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.save_booking_space(p_name, p_time_zone, p_hours, p_resource_id, p_expected_revision)
$function$;

revoke all
  on function "public"."save_booking_space"(text, text, jsonb, uuid, integer)
  from public, "anon", "service_role";

create or replace function public.unblock_booking_space (
  p_resource_id uuid,
  p_block_id    uuid
)
  returns jsonb
  language sql
  set search_path to ''
  AS $function$
  select ipix_private.unblock_booking_space(p_resource_id, p_block_id)
$function$;

revoke all
  on function "public"."unblock_booking_space"(uuid, uuid)
  from public, "anon", "service_role";

create unique index resources_space_name_idx on booking.resources
  using btree (org_id, lower(display_name))
  where (kind = 'space'::text);

revoke all
  on function "ipix_private"."block_booking_space"(uuid, timestamp
    with time zone, timestamp with time zone)
  from public;

grant execute
  on function "ipix_private"."block_booking_space"(uuid, timestamp
    with time zone, timestamp with time zone)
  to "authenticated";

revoke all on function "ipix_private"."booking_writer"() from public;

revoke all
  on function "ipix_private"."list_booking_spaces"(timestamp
    with time zone, timestamp with time zone)
  from public;

grant execute
  on function "ipix_private"."list_booking_spaces"(timestamp
    with time zone, timestamp with time zone)
  to "authenticated";

revoke all
  on function
    "ipix_private"."save_booking_space"(text, text, jsonb, uuid, integer)
  from public;

grant execute
  on function
    "ipix_private"."save_booking_space"(text, text, jsonb, uuid, integer)
  to "authenticated";

revoke all
  on function "ipix_private"."unblock_booking_space"(uuid, uuid)
  from public;

grant execute
  on function "ipix_private"."unblock_booking_space"(uuid, uuid)
  to "authenticated";

grant execute
  on function "public"."block_booking_space"(uuid, timestamp
    with time zone, timestamp with time zone)
  to "authenticated";

revoke all
  on function "public"."block_booking_space"(uuid, timestamp
    with time zone, timestamp with time zone)
  from "postgres";

grant execute
  on function "public"."block_booking_space"(uuid, timestamp
    with time zone, timestamp with time zone)
  to "postgres";

grant execute
  on function "public"."list_booking_spaces"(timestamp with time zone, timestamp
    with time zone)
  to "authenticated";

revoke all
  on function "public"."list_booking_spaces"(timestamp with time zone, timestamp
    with time zone)
  from "postgres";

grant execute
  on function "public"."list_booking_spaces"(timestamp with time zone, timestamp
    with time zone)
  to "postgres";

grant execute
  on function "public"."save_booking_space"(text, text, jsonb, uuid, integer)
  to "authenticated";

revoke all
  on function "public"."save_booking_space"(text, text, jsonb, uuid, integer)
  from "postgres";

grant execute
  on function "public"."save_booking_space"(text, text, jsonb, uuid, integer)
  to "postgres";

grant execute
  on function "public"."unblock_booking_space"(uuid, uuid)
  to "authenticated";

revoke all
  on function "public"."unblock_booking_space"(uuid, uuid)
  from "postgres";

grant execute
  on function "public"."unblock_booking_space"(uuid, uuid)
  to "postgres";

-- The generator leaves out revokes its own defaults do not need; hosted defaults may differ.
revoke all on function ipix_private.booking_writer() from public, anon, authenticated, service_role;
revoke all on function ipix_private.begin_booking_command(text,jsonb) from public, anon, authenticated, service_role;
revoke all on function ipix_private.save_booking_space(text,text,jsonb,uuid,integer) from public, anon, authenticated, service_role;
grant execute on function ipix_private.save_booking_space(text,text,jsonb,uuid,integer) to authenticated;
revoke all on function public.save_booking_space(text,text,jsonb,uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.save_booking_space(text,text,jsonb,uuid,integer) to authenticated;
revoke all on function ipix_private.block_booking_space(uuid,timestamptz,timestamptz) from public, anon, authenticated, service_role;
grant execute on function ipix_private.block_booking_space(uuid,timestamptz,timestamptz) to authenticated;
revoke all on function public.block_booking_space(uuid,timestamptz,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.block_booking_space(uuid,timestamptz,timestamptz) to authenticated;
revoke all on function ipix_private.unblock_booking_space(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function ipix_private.unblock_booking_space(uuid,uuid) to authenticated;
revoke all on function public.unblock_booking_space(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.unblock_booking_space(uuid,uuid) to authenticated;
revoke all on function ipix_private.list_booking_spaces(timestamptz,timestamptz) from public, anon, authenticated, service_role;
grant execute on function ipix_private.list_booking_spaces(timestamptz,timestamptz) to authenticated;
revoke all on function public.list_booking_spaces(timestamptz,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.list_booking_spaces(timestamptz,timestamptz) to authenticated;

commit;
