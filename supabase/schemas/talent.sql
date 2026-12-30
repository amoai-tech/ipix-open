-- IPI-1522. Only future authorized booking functions may access these records.
create schema talent;
create extension if not exists btree_gist with schema extensions;

create table talent.resources (
  org_id uuid not null references public.organizations(id),
  id uuid default gen_random_uuid() not null,
  kind text not null check (kind in ('person','space','equipment')),
  display_name text not null check (btrim(display_name) <> ''),
  capacity integer not null default 1 check (capacity > 0),
  time_zone text not null,
  primary key (org_id,id),
  unique (org_id,id,kind)
);
comment on table talent.resources is 'Organization-owned people, studios and equipment.';

create table talent.talent_profiles (
  org_id uuid not null,
  resource_id uuid not null,
  kind text not null default 'person' check (kind = 'person'),
  bio text,
  primary key (org_id,resource_id),
  foreign key (org_id,resource_id,kind) references talent.resources(org_id,id,kind)
);
comment on table talent.talent_profiles is 'Optional private casting profile for a person.';

create table talent.source_consents (
  org_id uuid not null,
  id uuid default gen_random_uuid() not null,
  resource_id uuid not null,
  source_ref text not null check (btrim(source_ref) <> ''),
  review_status text not null default 'pending' check (review_status in ('pending','accepted','rejected')),
  scope text not null check (btrim(scope) <> ''),
  granted_at timestamptz,
  evidence_ref text,
  expires_at timestamptz,
  revoked_at timestamptz,
  primary key (org_id,id),
  foreign key (org_id,resource_id) references talent.talent_profiles(org_id,resource_id),
  check (granted_at is null or (review_status = 'accepted' and
    nullif(btrim(evidence_ref),'') is not null and expires_at is not null and
    isfinite(expires_at) and expires_at > granted_at)),
  check (revoked_at is null or (granted_at is not null and revoked_at >= granted_at))
);
comment on table talent.source_consents is 'Provenance alone grants no permission. Require unexpired, unrevoked evidence for the specific scope.';
create index source_consents_profile_idx on talent.source_consents(org_id,resource_id,scope);

create table talent.availability_rules (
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
  foreign key (org_id,resource_id) references talent.resources(org_id,id)
);
comment on table talent.availability_rules is 'Weekly windows in resource local time. Only fresh trusted evidence can indicate availability.';
create index availability_rules_resource_idx on talent.availability_rules(org_id,resource_id,iso_weekday);

create table talent.availability_exceptions (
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
  foreign key (org_id,resource_id) references talent.resources(org_id,id)
);
comment on table talent.availability_exceptions is 'Dated overrides. Only fresh trusted evidence can indicate availability.';
create index availability_exceptions_resource_idx on talent.availability_exceptions(org_id,resource_id,starts_at);

create table talent.requirements (
  org_id uuid not null,
  shoot_id uuid not null references shoot.shoots(id),
  id uuid default gen_random_uuid() not null,
  role_name text not null check (btrim(role_name) <> ''),
  quantity integer not null check (quantity > 0),
  primary key (org_id,shoot_id,id)
);
comment on table talent.requirements is 'Required role and quantity for a saved shoot.';
create index requirements_shoot_idx on talent.requirements(shoot_id);

create table talent.shortlist_entries (
  org_id uuid not null,
  shoot_id uuid not null,
  requirement_id uuid not null,
  resource_id uuid not null,
  primary key (org_id,shoot_id,requirement_id,resource_id),
  foreign key (org_id,shoot_id,requirement_id) references talent.requirements(org_id,shoot_id,id),
  foreign key (org_id,resource_id) references talent.resources(org_id,id)
);
comment on table talent.shortlist_entries is 'Candidate only. Shortlisting never allocates a resource.';
create index shortlist_resource_idx on talent.shortlist_entries(org_id,resource_id);

create table talent.requests (
  org_id uuid not null,
  shoot_id uuid not null references shoot.shoots(id),
  id uuid default gen_random_uuid() not null,
  primary key (org_id,shoot_id,id)
);
comment on table talent.requests is 'Booking request for one approved shoot. Shoot approval does not approve booking.';
create index requests_shoot_idx on talent.requests(shoot_id);

create table talent.request_revisions (
  org_id uuid not null,
  shoot_id uuid not null,
  request_id uuid not null,
  revision integer not null check (revision > 0),
  shoot_revision integer not null,
  plan_hash text not null,
  allocations jsonb not null check (jsonb_typeof(allocations) = 'array' and jsonb_array_length(allocations) > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  buffer_before_minutes integer not null default 0 check (buffer_before_minutes >= 0),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes >= 0),
  check (isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at),
  primary key (org_id,shoot_id,request_id,revision),
  foreign key (org_id,shoot_id,request_id) references talent.requests(org_id,shoot_id,id)
);
comment on table talent.request_revisions is 'Immutable proposal with exact requirement, resource and quantity per allocation.';

create table talent.reservations (
  org_id uuid not null,
  shoot_id uuid not null,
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
  primary key (org_id,shoot_id,request_id,revision,resource_id,unit_no),
  foreign key (org_id,shoot_id,request_id,revision) references talent.request_revisions(org_id,shoot_id,request_id,revision),
  foreign key (org_id,shoot_id,requirement_id) references talent.requirements(org_id,shoot_id,id),
  foreign key (org_id,resource_id) references talent.resources(org_id,id),
  constraint unique_allocation_unit unique (org_id,shoot_id,request_id,revision,requirement_id,resource_id,allocation_unit),
  constraint one_active_revision exclude using gist
    (org_id with =, shoot_id with =, request_id with =, revision with <>)
    where (state in ('held','confirmed')),
  constraint no_double_booking exclude using gist
    (org_id with =, resource_id with =, unit_no with =, occupied with &&)
    where (state in ('held','confirmed'))
);
comment on table talent.reservations is 'One capacity unit per row. Expired holds block until explicitly transitioned.';
create index reservations_requirement_idx on talent.reservations(org_id,shoot_id,requirement_id);
create index reservations_resource_idx on talent.reservations(org_id,resource_id);
create index reservations_expiry_idx on talent.reservations(hold_until) where state = 'held';

create table talent.events (
  org_id uuid not null,
  shoot_id uuid not null,
  request_id uuid not null,
  revision integer not null,
  actor_id uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  event_type text not null check (event_type in ('decision','supplier_evidence','command_result')),
  command_key text not null check (btrim(command_key) <> ''),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  payload_hash text not null,
  primary key (org_id,shoot_id,request_id,revision,actor_id,event_type,command_key),
  foreign key (org_id,shoot_id,request_id,revision) references talent.request_revisions(org_id,shoot_id,request_id,revision)
);
comment on table talent.events is 'Append-only revision evidence with actor-scoped replay keys.';

create function talent.guard_resource() returns trigger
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
create trigger guard_resource before insert or update on talent.resources
for each row execute function talent.guard_resource();

create function talent.guard_shoot() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select from shoot.shoots s
    join public.brands b on b.id = s.brand_id
    join shoot.shoot_plan_approvals a on a.id = s.approval_id and a.brand_id = b.id
    where s.id = new.shoot_id and b.org_id = new.org_id and a.status = 'approved'
      and a.revision = s.approval_revision and a.plan_hash = s.approval_plan_hash
      and a.plan = s.approved_plan
    for share of s,b,a
  ) then
    raise exception 'Approved tenant shoot required' using errcode = '23514';
  end if;
  return new;
end;
$$;
create function talent.guard_requirement() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Requirement history cannot be deleted' using errcode = '23514';
  end if;
  if (new.org_id,new.shoot_id,new.id) is distinct from (old.org_id,old.shoot_id,old.id)
    or new.quantity < old.quantity then
    raise exception 'Requirement identity and quantity floor are permanent' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_requirement before update or delete on talent.requirements
for each row execute function talent.guard_requirement();

create trigger guard_shoot before insert or update on talent.requirements
for each row execute function talent.guard_shoot();
create trigger guard_shoot before insert or update on talent.requests
for each row execute function talent.guard_shoot();

create function talent.validate_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select from shoot.shoots s where s.id = new.shoot_id
    and s.approval_revision = new.shoot_revision and s.approval_plan_hash = new.plan_hash)
  or exists (
    select from jsonb_to_recordset(new.allocations) x(requirement_id uuid, resource_id uuid, quantity integer)
    left join talent.requirements q on q.org_id = new.org_id and q.shoot_id = new.shoot_id and q.id = x.requirement_id
    left join talent.resources r on r.org_id = new.org_id and r.id = x.resource_id
    group by x.requirement_id,x.resource_id,q.quantity,r.capacity
    having count(*) <> 1 or q.quantity is null or r.capacity is null or count(x.quantity) <> 1
      or min(x.quantity) < 1 or max(x.quantity) > least(q.quantity,r.capacity)
  ) or exists (
    select from jsonb_to_recordset(new.allocations) x(requirement_id uuid, quantity integer)
    join talent.requirements q on q.org_id = new.org_id and q.shoot_id = new.shoot_id and q.id = x.requirement_id
    group by x.requirement_id,q.quantity having sum(x.quantity) > q.quantity
  ) or exists (
    select from jsonb_to_recordset(new.allocations) x(resource_id uuid, quantity integer)
    join talent.resources r on r.org_id = new.org_id and r.id = x.resource_id
    group by x.resource_id,r.capacity having sum(x.quantity) > r.capacity
  ) then
    raise exception 'Invalid shoot version or allocation' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger validate_revision before insert on talent.request_revisions
for each row execute function talent.validate_revision();

create function talent.bind_reservation() returns trigger
language plpgsql set search_path = '' as $$
declare
  proposal talent.request_revisions%rowtype;
begin
  if tg_op = 'UPDATE' then
    if (new.org_id,new.shoot_id,new.request_id,new.revision,new.requirement_id,new.resource_id,new.unit_no,new.allocation_unit,new.occupied,new.hold_until)
       is distinct from (old.org_id,old.shoot_id,old.request_id,old.revision,old.requirement_id,old.resource_id,old.unit_no,old.allocation_unit,old.occupied,old.hold_until)
       or not (new.state = old.state or
         (old.state = 'held' and new.state in ('confirmed','released','expired')) or
         (old.state = 'confirmed' and new.state = 'released')) then
      raise exception 'Invalid reservation change' using errcode = '23514';
    end if;
    if new.state in ('released','expired') then
      return new;
    end if;
  end if;
  select * into proposal from talent.request_revisions p
  where (p.org_id,p.shoot_id,p.request_id,p.revision) =
        (new.org_id,new.shoot_id,new.request_id,new.revision);
  if not found or not exists (
    select from shoot.shoots s
    join public.brands b on b.id = s.brand_id
    join shoot.shoot_plan_approvals a on a.id = s.approval_id and a.brand_id = b.id
    where s.id = new.shoot_id and b.org_id = new.org_id and a.status = 'approved'
      and a.revision = s.approval_revision and a.plan_hash = s.approval_plan_hash
      and a.plan = s.approved_plan
      and s.approval_revision = proposal.shoot_revision and s.approval_plan_hash = proposal.plan_hash
    for share of s,b,a
  ) or not exists (
    select from talent.resources r where r.org_id = new.org_id and r.id = new.resource_id
      and new.unit_no <= r.capacity
  ) or not exists (
    select from jsonb_to_recordset(proposal.allocations) x(requirement_id uuid, resource_id uuid, quantity integer)
    where x.requirement_id = new.requirement_id and x.resource_id = new.resource_id
      and new.allocation_unit between 1 and x.quantity
  )
  then
    raise exception 'Invalid revision or resource unit' using errcode = '23514';
  end if;
  new.occupied := tstzrange(
    proposal.starts_at - make_interval(mins => proposal.buffer_before_minutes),
    proposal.ends_at + make_interval(mins => proposal.buffer_after_minutes), '[)');
  return new;
end;
$$;
create trigger bind_reservation before insert or update on talent.reservations
for each row execute function talent.bind_reservation();

-- Serialize active claims across requests, including at repeatable read.
create function talent.guard_requirement_capacity() returns trigger
language plpgsql set search_path = '' as $$
declare
  allowed_quantity integer;
begin
  update talent.requirements q set quantity = q.quantity
  where (q.org_id,q.shoot_id,q.id) = (new.org_id,new.shoot_id,new.requirement_id)
  returning q.quantity into strict allowed_quantity;
  if (select count(*) from talent.reservations r
      where (r.org_id,r.shoot_id,r.requirement_id) = (new.org_id,new.shoot_id,new.requirement_id)
        and r.state in ('held','confirmed')) > allowed_quantity then
    raise exception 'Active requirement quantity exceeded' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_requirement_capacity after insert on talent.reservations
for each row when (new.state in ('held','confirmed'))
execute function talent.guard_requirement_capacity();

create function talent.prevent_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Immutable booking history' using errcode = '23514';
end;
$$;
create trigger immutable before update or delete on talent.request_revisions
for each row execute function talent.prevent_change();
create trigger immutable before update or delete on talent.events
for each row execute function talent.prevent_change();

create function talent.stamp_event() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.recorded_at := clock_timestamp();
  new.payload_hash := encode(extensions.digest(new.payload::text,'sha256'),'hex');
  return new;
end;
$$;
create trigger stamp_event before insert on talent.events
for each row execute function talent.stamp_event();

-- No client policies. Access through reviewed functions only.
alter table talent.resources enable row level security;
alter table talent.talent_profiles enable row level security;
alter table talent.source_consents enable row level security;
alter table talent.availability_rules enable row level security;
alter table talent.availability_exceptions enable row level security;
alter table talent.requirements enable row level security;
alter table talent.shortlist_entries enable row level security;
alter table talent.requests enable row level security;
alter table talent.request_revisions enable row level security;
alter table talent.reservations enable row level security;
alter table talent.events enable row level security;
revoke all on schema talent from public, anon, authenticated, service_role;
revoke all on all tables in schema talent from public, anon, authenticated, service_role;
revoke all on all functions in schema talent from public, anon, authenticated, service_role;
