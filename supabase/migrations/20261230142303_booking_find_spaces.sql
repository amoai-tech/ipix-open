-- IPI-1596. Which studios are free on a date, by each studio's own clock. Also the requests
-- nobody has decided yet. Adds four functions; changes no table or row.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local check_function_bodies = off;

create or replace function ipix_private.find_booking_spaces (
  p_date   date,
  p_starts time without time zone,
  p_ends   time without time zone
)
  returns jsonb
  language sql
  stable
  security definer
  set search_path to ''
  AS $function$
  select case when (select ipix_private.has_current_shoot_session()) is not true
    then jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED')
    when (p_date between current_date - 1 and current_date + 365 and p_starts < p_ends) is not true
    then jsonb_build_object('ok', false, 'code', 'INVALID_INPUT')
    else jsonb_build_object('ok', true, 'spaces', coalesce((
      select jsonb_agg(jsonb_build_object('resourceId', r.id, 'name', r.display_name, 'timeZone', r.time_zone,
        'startsAt', w.s, 'endsAt', w.e,
        'free', w.s > now() and booking.is_available(r.org_id, r.id, tstzrange(w.s, w.e))
          and exists (select from generate_series(1, r.capacity) n where not exists (select from booking.reservations v
            where v.org_id = r.org_id and v.resource_id = r.id and v.unit_no = n and v.occupied && tstzrange(w.s, w.e)
              and (v.state = 'confirmed' or (v.state = 'held' and v.hold_until > now())))))
        order by lower(r.display_name))
      from public.org_members m
      join booking.resources r on r.org_id = m.org_id and r.kind = 'space'
      cross join lateral (select booking.local_instant(p_date + p_starts, r.time_zone, true) s,
        booking.local_instant(p_date + p_ends, r.time_zone, false) e) w
      where m.user_id = (select auth.uid()) and ipix_private.membership_role(m.org_id) is not null), '[]'::jsonb)) end
$function$;

create or replace function public.find_booking_spaces (
  p_date   date,
  p_starts time without time zone,
  p_ends   time without time zone
)
  returns jsonb
  language sql
  stable
  set search_path to ''
  AS $function$
  select ipix_private.find_booking_spaces(p_date, p_starts, p_ends)
$function$;

create function ipix_private.list_pending_booking_requests()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select ipix_private.has_current_shoot_session()) is not true
    then jsonb_build_object('ok', false, 'code', 'UNAUTHENTICATED')
    else jsonb_build_object('ok', true, 'requests', coalesce((
      select jsonb_agg(jsonb_build_object('requestId', p.request_id, 'resourceName', p.display_name,
        'timeZone', p.time_zone, 'startsAt', p.starts_at, 'endsAt', p.ends_at) order by p.starts_at, p.request_id)
      from (select v.request_id, r.display_name, r.time_zone, v.starts_at, v.ends_at
        from public.org_members m
        join booking.request_revisions v on v.org_id = m.org_id
        join booking.resources r on r.org_id = v.org_id and r.id = (v.allocations->0->>'resource_id')::uuid
        where m.user_id = (select auth.uid()) and ipix_private.membership_role(m.org_id) is not null
          and v.starts_at > now()
          and not exists (select from booking.request_revisions x
            where x.org_id = v.org_id and x.request_id = v.request_id and x.revision > v.revision)
          and not exists (select from booking.events e
            where e.org_id = v.org_id and e.booking_group_id = v.booking_group_id and e.request_id = v.request_id
              and e.revision = v.revision and e.event_type = 'decision')
        order by v.starts_at, v.request_id limit 100) p), '[]'::jsonb)) end
$$;

create function public.list_pending_booking_requests() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.list_pending_booking_requests()
$$;

-- Written out in full: hosted default privileges may differ from the generator's.
revoke all on function ipix_private.find_booking_spaces(date,time,time) from public, anon, authenticated, service_role;
grant execute on function ipix_private.find_booking_spaces(date,time,time) to authenticated;
revoke all on function public.find_booking_spaces(date,time,time) from public, anon, authenticated, service_role;
grant execute on function public.find_booking_spaces(date,time,time) to authenticated;
revoke all on function ipix_private.list_pending_booking_requests() from public, anon, authenticated, service_role;
grant execute on function ipix_private.list_pending_booking_requests() to authenticated;
revoke all on function public.list_pending_booking_requests() from public, anon, authenticated, service_role;
grant execute on function public.list_pending_booking_requests() to authenticated;

commit;
