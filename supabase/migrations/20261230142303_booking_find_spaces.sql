-- IPI-1596. Which studios are free on a date, by each studio's own clock. Adds two functions; changes no table or row.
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
          and not exists (select from booking.reservations v
            where v.org_id = r.org_id and v.resource_id = r.id and v.occupied && tstzrange(w.s, w.e)
              and (v.state = 'confirmed' or (v.state = 'held' and v.hold_until > now()))))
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

-- Written out in full: hosted default privileges may differ from the generator's.
revoke all on function ipix_private.find_booking_spaces(date,time,time) from public, anon, authenticated, service_role;
grant execute on function ipix_private.find_booking_spaces(date,time,time) to authenticated;
revoke all on function public.find_booking_spaces(date,time,time) from public, anon, authenticated, service_role;
grant execute on function public.find_booking_spaces(date,time,time) to authenticated;

commit;
