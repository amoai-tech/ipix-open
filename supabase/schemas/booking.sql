-- IPI-1522, IPI-1594. Shared reservation ledger. Only future authorized booking functions may access these records.
create schema booking;
create extension if not exists btree_gist with schema extensions;

create table booking.resources (
  org_id uuid not null references public.organizations(id),
  id uuid default gen_random_uuid() not null,
  kind text not null check (kind in ('person','space','equipment')),
  display_name text not null check (btrim(display_name) <> ''),
  capacity integer not null default 1 check (capacity > 0),
  time_zone text not null,
  -- Counts edits, so a save made from an old copy is refused.
  revision integer not null default 1,
  primary key (org_id,id),
  unique (org_id,id,kind)
);
comment on table booking.resources is 'Organization-owned people, studios and equipment.';
-- A repeated "add studio" finds the first one instead of making a second.
create unique index resources_space_name_idx on booking.resources(org_id,lower(display_name)) where kind = 'space';

create table booking.availability_rules (
  org_id uuid not null,
  id uuid default gen_random_uuid() not null,
  resource_id uuid not null,
  iso_weekday smallint not null check (iso_weekday between 1 and 7),
  local_start time not null,
  local_end time not null,
  check (local_start < local_end),
  availability text not null default 'unknown' check (availability in ('unknown','available','busy')),
  source_ref text not null check (btrim(source_ref) <> ''),
  trusted boolean not null default false,
  observed_at timestamptz not null,
  fresh_until timestamptz not null,
  check (isfinite(observed_at) and isfinite(fresh_until) and observed_at < fresh_until),
  primary key (org_id,id),
  foreign key (org_id,resource_id) references booking.resources(org_id,id)
);
comment on table booking.availability_rules is 'Weekly windows in resource local time. Only fresh trusted evidence can indicate availability.';
create index availability_rules_resource_idx on booking.availability_rules(org_id,resource_id,iso_weekday);

create table booking.availability_exceptions (
  org_id uuid not null,
  id uuid default gen_random_uuid() not null,
  resource_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at),
  availability text not null default 'unknown' check (availability in ('unknown','available','busy')),
  source_ref text not null check (btrim(source_ref) <> ''),
  trusted boolean not null default false,
  observed_at timestamptz not null,
  fresh_until timestamptz not null,
  check (isfinite(observed_at) and isfinite(fresh_until) and observed_at < fresh_until),
  primary key (org_id,id),
  foreign key (org_id,resource_id) references booking.resources(org_id,id)
);
comment on table booking.availability_exceptions is 'Dated overrides. Only fresh trusted evidence can indicate availability.';
create index availability_exceptions_resource_idx on booking.availability_exceptions(org_id,resource_id,starts_at);

create table booking.groups (
  org_id uuid not null references public.organizations(id),
  id uuid default gen_random_uuid() not null,
  shoot_id uuid unique references shoot.shoots(id),
  primary key (org_id,id)
);
comment on table booking.groups is 'One booking job. Without a shoot it is a standalone booking; the link is permanent.';

create table booking.requirements (
  org_id uuid not null,
  booking_group_id uuid not null,
  id uuid default gen_random_uuid() not null,
  role_name text not null check (btrim(role_name) <> ''),
  quantity integer not null check (quantity > 0),
  primary key (org_id,booking_group_id,id),
  foreign key (org_id,booking_group_id) references booking.groups(org_id,id)
);
comment on table booking.requirements is 'Required role and quantity for a booking group.';

create table booking.shortlist_entries (
  org_id uuid not null,
  booking_group_id uuid not null,
  requirement_id uuid not null,
  resource_id uuid not null,
  primary key (org_id,booking_group_id,requirement_id,resource_id),
  foreign key (org_id,booking_group_id,requirement_id) references booking.requirements(org_id,booking_group_id,id),
  foreign key (org_id,resource_id) references booking.resources(org_id,id)
);
comment on table booking.shortlist_entries is 'Candidate only. Shortlisting never allocates a resource.';
create index shortlist_resource_idx on booking.shortlist_entries(org_id,resource_id);

create table booking.requests (
  org_id uuid not null,
  booking_group_id uuid not null,
  id uuid default gen_random_uuid() not null,
  primary key (org_id,booking_group_id,id),
  foreign key (org_id,booking_group_id) references booking.groups(org_id,id)
);
comment on table booking.requests is 'Booking request for one group. Shoot approval does not approve booking.';

create table booking.request_revisions (
  org_id uuid not null,
  booking_group_id uuid not null,
  request_id uuid not null,
  revision integer not null check (revision > 0),
  shoot_revision integer,
  plan_hash text,
  allocations jsonb not null check (jsonb_typeof(allocations) = 'array' and jsonb_array_length(allocations) > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  buffer_before_minutes integer not null default 0 check (buffer_before_minutes >= 0),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes >= 0),
  check (isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at),
  price_minor bigint check (price_minor between 0 and 100000000),
  currency text check (currency in ('USD','EUR','GBP','CAD','AUD')),
  price_expires_at timestamptz check (isfinite(price_expires_at)),
  constraint complete_price check (num_nulls(price_minor,currency,price_expires_at) in (0,3)),
  primary key (org_id,booking_group_id,request_id,revision),
  foreign key (org_id,booking_group_id,request_id) references booking.requests(org_id,booking_group_id,id)
);
comment on table booking.request_revisions is 'Immutable proposal with exact requirement, resource and quantity per allocation. Shoot version is null only for standalone groups.';

create table booking.reservations (
  org_id uuid not null,
  booking_group_id uuid not null,
  request_id uuid not null,
  revision integer not null,
  requirement_id uuid not null,
  resource_id uuid not null,
  unit_no integer not null check (unit_no > 0),
  allocation_unit integer not null check (allocation_unit > 0),
  occupied tstzrange not null,
  state text not null check (state in ('held','confirmed','released','expired')),
  hold_until timestamptz,
  check (state <> 'held' or (hold_until is not null and isfinite(hold_until))),
  primary key (org_id,booking_group_id,request_id,revision,resource_id,unit_no),
  foreign key (org_id,booking_group_id,request_id,revision) references booking.request_revisions(org_id,booking_group_id,request_id,revision),
  foreign key (org_id,booking_group_id,requirement_id) references booking.requirements(org_id,booking_group_id,id),
  foreign key (org_id,resource_id) references booking.resources(org_id,id),
  constraint unique_allocation_unit unique (org_id,booking_group_id,request_id,revision,requirement_id,resource_id,allocation_unit),
  constraint one_active_revision exclude using gist
    (org_id with =, booking_group_id with =, request_id with =, revision with <>)
    where (state in ('held','confirmed')),
  constraint no_double_booking exclude using gist
    (org_id with =, resource_id with =, unit_no with =, occupied with &&)
    where (state in ('held','confirmed'))
);
comment on table booking.reservations is 'One capacity unit per row. Expired holds block until explicitly transitioned.';
create index reservations_requirement_idx on booking.reservations(org_id,booking_group_id,requirement_id);
create index reservations_resource_idx on booking.reservations(org_id,resource_id);
create index reservations_expiry_idx on booking.reservations(hold_until) where state = 'held';

create table booking.events (
  org_id uuid not null,
  booking_group_id uuid not null,
  request_id uuid not null,
  revision integer not null,
  actor_id uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  event_type text not null check (event_type in ('decision','supplier_evidence','command_result')),
  command_key text not null check (btrim(command_key) <> ''),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  payload_hash text not null,
  primary key (org_id,booking_group_id,request_id,revision,actor_id,event_type,command_key),
  foreign key (org_id,booking_group_id,request_id,revision) references booking.request_revisions(org_id,booking_group_id,request_id,revision)
);
comment on table booking.events is 'Append-only revision evidence with actor-scoped replay keys. A decision payload carries decision=approved; any other decision permanently blocks new reservations and confirmations on the revision.';

-- Commands name a request by its id alone; the primary keys put the group first.
create unique index requests_id_idx on booking.requests(org_id,id);
create unique index request_revisions_request_idx on booking.request_revisions(org_id,request_id,revision);
-- One command per person and key, whatever it was for.
create unique index events_command_key_idx on booking.events(org_id,actor_id,command_key);

create function booking.guard_resource() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select from pg_catalog.pg_timezone_names where name = new.time_zone) then
    raise exception 'Unknown resource time zone' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.capacity < old.capacity or new.kind <> old.kind) then
    raise exception 'Resource kind and existing capacity units are permanent' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_resource before insert or update on booking.resources
for each row execute function booking.guard_resource();

create function booking.guard_shoot() returns trigger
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
create function booking.guard_requirement() returns trigger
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
create trigger guard_requirement before update or delete on booking.requirements
for each row execute function booking.guard_requirement();

create trigger guard_shoot before insert on booking.groups
for each row execute function booking.guard_shoot();
create trigger guard_shoot before insert or update on booking.requirements
for each row execute function booking.guard_shoot();
create trigger guard_shoot before insert or update on booking.requests
for each row execute function booking.guard_shoot();

create function booking.validate_revision() returns trigger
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
create trigger validate_revision before insert on booking.request_revisions
for each row execute function booking.validate_revision();

create function booking.bind_reservation() returns trigger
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
create trigger bind_reservation before insert or update on booking.reservations
for each row execute function booking.bind_reservation();

-- Serialize active claims across requests.
create function booking.guard_requirement_capacity() returns trigger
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
create trigger guard_requirement_capacity after insert on booking.reservations
for each row when (new.state in ('held','confirmed'))
execute function booking.guard_requirement_capacity();

create function booking.prevent_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Immutable booking history' using errcode = '23514';
end;
$$;
create trigger immutable before update or delete on booking.groups
for each row execute function booking.prevent_change();
create trigger immutable before delete on booking.reservations
for each row execute function booking.prevent_change();
create trigger immutable before update or delete on booking.request_revisions
for each row execute function booking.prevent_change();
create trigger immutable before update or delete on booking.events
for each row execute function booking.prevent_change();

create function booking.stamp_event() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.recorded_at := clock_timestamp();
  new.payload_hash := encode(extensions.digest(new.payload::text,'sha256'),'hex');
  return new;
end;
$$;
create trigger stamp_event before insert on booking.events
for each row execute function booking.stamp_event();

-- No client policies. Access through reviewed functions only.
alter table booking.groups enable row level security;
alter table booking.resources enable row level security;
alter table booking.availability_rules enable row level security;
alter table booking.availability_exceptions enable row level security;
alter table booking.requirements enable row level security;
alter table booking.shortlist_entries enable row level security;
alter table booking.requests enable row level security;
alter table booking.request_revisions enable row level security;
alter table booking.reservations enable row level security;
alter table booking.events enable row level security;
revoke all on schema booking from public, anon, authenticated, service_role;
revoke all on all tables in schema booking from public, anon, authenticated, service_role;
revoke all on all functions in schema booking from public, anon, authenticated, service_role;
