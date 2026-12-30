-- IPI-1594. Move the shared reservation ledger from talent to booking and key it by booking group.
-- Tables, rows, keys, exclusion constraints and triggers keep their identity: they are moved and
-- renamed, never rebuilt. An existing shoot's bookings become the group whose id is that shoot's id,
-- so no immutable revision or event row is rewritten.
-- The Supabase CLI adds no transaction: without this one a failure would leave the ledger half moved.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
-- Strongest lock first: taking it after the new foreign key's lock could deadlock with a shoot save.
lock table shoot.shoots in access exclusive mode;

create schema booking;
revoke all on schema booking from public, anon, authenticated, service_role;

alter table talent.resources set schema booking;
alter table talent.availability_rules set schema booking;
alter table talent.availability_exceptions set schema booking;
alter table talent.requirements set schema booking;
alter table talent.shortlist_entries set schema booking;
alter table talent.requests set schema booking;
alter table talent.request_revisions set schema booking;
alter table talent.reservations set schema booking;
alter table talent.events set schema booking;

alter function talent.guard_resource() set schema booking;
alter function talent.guard_shoot() set schema booking;
alter function talent.guard_requirement() set schema booking;
alter function talent.validate_revision() set schema booking;
alter function talent.bind_reservation() set schema booking;
alter function talent.guard_requirement_capacity() set schema booking;
alter function talent.prevent_change() set schema booking;
alter function talent.stamp_event() set schema booking;

create table booking.groups (
  org_id uuid not null references public.organizations(id),
  id uuid default gen_random_uuid() not null,
  shoot_id uuid unique references shoot.shoots(id),
  primary key (org_id,id)
);
alter table booking.groups enable row level security;
revoke all on booking.groups from public, anon, authenticated, service_role;

-- A shoot recorded under two organizations fails the unique key and aborts the migration.
insert into booking.groups(org_id,id,shoot_id)
select org_id,shoot_id,shoot_id from booking.requirements
union
select org_id,shoot_id,shoot_id from booking.requests;

alter table booking.requirements drop constraint requirements_shoot_id_fkey;
alter table booking.requests drop constraint requests_shoot_id_fkey;
drop index booking.requirements_shoot_idx;
drop index booking.requests_shoot_idx;

alter table booking.requirements rename column shoot_id to booking_group_id;
alter table booking.shortlist_entries rename column shoot_id to booking_group_id;
alter table booking.requests rename column shoot_id to booking_group_id;
alter table booking.request_revisions rename column shoot_id to booking_group_id;
alter table booking.reservations rename column shoot_id to booking_group_id;
alter table booking.events rename column shoot_id to booking_group_id;

alter table booking.shortlist_entries rename constraint shortlist_entries_org_id_shoot_id_requirement_id_fkey
  to shortlist_entries_org_id_booking_group_id_requirement_id_fkey;
alter table booking.request_revisions rename constraint request_revisions_org_id_shoot_id_request_id_fkey
  to request_revisions_org_id_booking_group_id_request_id_fkey;
alter table booking.reservations rename constraint reservations_org_id_shoot_id_request_id_revision_fkey
  to reservations_org_id_booking_group_id_request_id_revision_fkey;
alter table booking.reservations rename constraint reservations_org_id_shoot_id_requirement_id_fkey
  to reservations_org_id_booking_group_id_requirement_id_fkey;
alter table booking.events rename constraint events_org_id_shoot_id_request_id_revision_fkey
  to events_org_id_booking_group_id_request_id_revision_fkey;

alter table booking.requirements add foreign key (org_id,booking_group_id) references booking.groups(org_id,id);
alter table booking.requests add foreign key (org_id,booking_group_id) references booking.groups(org_id,id);

-- Null only for standalone groups; validate_revision enforces it.
alter table booking.request_revisions alter column shoot_revision drop not null;
alter table booking.request_revisions alter column plan_hash drop not null;

create or replace function booking.guard_shoot() returns trigger
language plpgsql set search_path = '' as $$
declare
  linked_shoot uuid;
begin
  if tg_table_name = 'groups' then
    linked_shoot := new.shoot_id;
  else
    select g.shoot_id into linked_shoot from booking.groups g
    where (g.org_id,g.id) = (new.org_id,new.booking_group_id);
  end if;
  if linked_shoot is not null and not exists (
    select from shoot.shoots s
    join public.brands b on b.id = s.brand_id
    join shoot.shoot_plan_approvals a on a.id = s.approval_id and a.brand_id = b.id
    where s.id = linked_shoot and b.org_id = new.org_id and a.status = 'approved'
      and a.revision = s.approval_revision and a.plan_hash = s.approval_plan_hash
      and a.plan = s.approved_plan
    for share of s,b,a
  ) then
    raise exception 'Approved tenant shoot required' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function booking.guard_requirement() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Requirement history cannot be deleted' using errcode = '23514';
  end if;
  if (new.org_id,new.booking_group_id,new.id) is distinct from (old.org_id,old.booking_group_id,old.id)
    or new.quantity < old.quantity then
    raise exception 'Requirement identity and quantity floor are permanent' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function booking.validate_revision() returns trigger
language plpgsql set search_path = '' as $$
declare
  linked_shoot uuid;
begin
  select g.shoot_id into linked_shoot from booking.groups g
  where (g.org_id,g.id) = (new.org_id,new.booking_group_id);
  if (linked_shoot is null and (new.shoot_revision is not null or new.plan_hash is not null))
  or (linked_shoot is not null and not exists (
    select from shoot.shoots s where s.id = linked_shoot
      and s.approval_revision = new.shoot_revision and s.approval_plan_hash = new.plan_hash))
  or exists (
    select from jsonb_to_recordset(new.allocations) x(requirement_id uuid, resource_id uuid, quantity integer)
    left join booking.requirements q on q.org_id = new.org_id and q.booking_group_id = new.booking_group_id and q.id = x.requirement_id
    left join booking.resources r on r.org_id = new.org_id and r.id = x.resource_id
    group by x.requirement_id,x.resource_id,q.quantity,r.capacity
    having count(*) <> 1 or q.quantity is null or r.capacity is null or count(x.quantity) <> 1
      or min(x.quantity) < 1 or max(x.quantity) > least(q.quantity,r.capacity)
  ) or exists (
    select from jsonb_to_recordset(new.allocations) x(requirement_id uuid, quantity integer)
    join booking.requirements q on q.org_id = new.org_id and q.booking_group_id = new.booking_group_id and q.id = x.requirement_id
    group by x.requirement_id,q.quantity having sum(x.quantity) > q.quantity
  ) or exists (
    select from jsonb_to_recordset(new.allocations) x(resource_id uuid, quantity integer)
    join booking.resources r on r.org_id = new.org_id and r.id = x.resource_id
    group by x.resource_id,r.capacity having sum(x.quantity) > r.capacity
  ) then
    raise exception 'Invalid shoot version or allocation' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function booking.bind_reservation() returns trigger
language plpgsql set search_path = '' as $$
declare
  proposal booking.request_revisions%rowtype;
  linked_shoot uuid;
begin
  if tg_op = 'UPDATE' then
    if (new.org_id,new.booking_group_id,new.request_id,new.revision,new.requirement_id,new.resource_id,new.unit_no,new.allocation_unit,new.occupied,new.hold_until)
       is distinct from (old.org_id,old.booking_group_id,old.request_id,old.revision,old.requirement_id,old.resource_id,old.unit_no,old.allocation_unit,old.occupied,old.hold_until)
       or not (new.state = old.state or
         (old.state = 'held' and new.state in ('confirmed','released','expired')) or
         (old.state = 'confirmed' and new.state = 'released')) then
      raise exception 'Invalid reservation change' using errcode = '23514';
    end if;
    if old.state = 'held' and new.state = 'expired' and old.hold_until > clock_timestamp() then
      raise exception 'Hold has not expired' using errcode = '23514';
    end if;
    if new.state in ('released','expired') then
      return new;
    end if;
  end if;
  -- The row lock makes a concurrent decision on this revision wait; an older snapshot would miss it.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Reservations require read committed isolation' using errcode = '25001';
  end if;
  select * into proposal from booking.request_revisions p
  where (p.org_id,p.booking_group_id,p.request_id,p.revision) =
        (new.org_id,new.booking_group_id,new.request_id,new.revision)
  for update;
  if not found or (
    select bool_and(coalesce(e.payload->>'decision','') = 'approved') from booking.events e
    where (e.org_id,e.booking_group_id,e.request_id,e.revision) =
          (new.org_id,new.booking_group_id,new.request_id,new.revision)
      and e.event_type = 'decision'
  ) is not true then
    raise exception 'Approved booking decision required' using errcode = '23514';
  end if;
  select g.shoot_id into linked_shoot from booking.groups g
  where (g.org_id,g.id) = (new.org_id,new.booking_group_id);
  if linked_shoot is not null and not exists (
    select from shoot.shoots s
    join public.brands b on b.id = s.brand_id
    join shoot.shoot_plan_approvals a on a.id = s.approval_id and a.brand_id = b.id
    where s.id = linked_shoot and b.org_id = new.org_id and a.status = 'approved'
      and a.revision = s.approval_revision and a.plan_hash = s.approval_plan_hash
      and a.plan = s.approved_plan
      and s.approval_revision = proposal.shoot_revision and s.approval_plan_hash = proposal.plan_hash
    for share of s,b,a
  ) then
    raise exception 'Approved shoot version required' using errcode = '23514';
  end if;
  if not exists (
    select from booking.resources r where r.org_id = new.org_id and r.id = new.resource_id
      and new.unit_no <= r.capacity
  ) or not exists (
    select from jsonb_to_recordset(proposal.allocations) x(requirement_id uuid, resource_id uuid, quantity integer)
    where x.requirement_id = new.requirement_id and x.resource_id = new.resource_id
      and new.allocation_unit between 1 and x.quantity
  )
  then
    raise exception 'Invalid revision or resource unit' using errcode = '23514';
  end if;
  -- Checked after every lock above: a hold can expire while this waits.
  if tg_op = 'UPDATE' and old.state = 'held' and new.state = 'confirmed' and old.hold_until <= clock_timestamp() then
    raise exception 'Hold expired' using errcode = '23514';
  end if;
  new.occupied := tstzrange(
    proposal.starts_at - make_interval(mins => proposal.buffer_before_minutes),
    proposal.ends_at + make_interval(mins => proposal.buffer_after_minutes), '[)');
  return new;
end;
$$;

create or replace function booking.guard_requirement_capacity() returns trigger
language plpgsql set search_path = '' as $$
declare
  allowed_quantity integer;
begin
  -- Not "for update": that waits on another reservation's foreign key lock and can deadlock.
  select q.quantity into strict allowed_quantity from booking.requirements q
  where (q.org_id,q.booking_group_id,q.id) = (new.org_id,new.booking_group_id,new.requirement_id)
  for no key update;
  if (select count(*) from booking.reservations r
      where (r.org_id,r.booking_group_id,r.requirement_id) = (new.org_id,new.booking_group_id,new.requirement_id)
        and r.state in ('held','confirmed')) > allowed_quantity then
    raise exception 'Active requirement quantity exceeded' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger guard_shoot before insert on booking.groups
for each row execute function booking.guard_shoot();
create trigger immutable before update or delete on booking.groups
for each row execute function booking.prevent_change();
create trigger immutable before delete on booking.reservations
for each row execute function booking.prevent_change();

comment on table booking.groups is 'One booking job. Without a shoot it is a standalone booking; the link is permanent.';
comment on table booking.requirements is 'Required role and quantity for a booking group.';
comment on table booking.requests is 'Booking request for one group. Shoot approval does not approve booking.';
comment on table booking.request_revisions is 'Immutable proposal with exact requirement, resource and quantity per allocation. Shoot version is null only for standalone groups.';
comment on table booking.events is 'Append-only revision evidence with actor-scoped replay keys. A decision payload carries decision=approved; any other decision permanently blocks new reservations and confirmations on the revision.';

commit;
