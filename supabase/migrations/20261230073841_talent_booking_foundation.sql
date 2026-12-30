set local check_function_bodies = off;

create schema "talent";

create extension if not exists "btree_gist" schema "extensions";

create table "talent"."availability_exceptions" (
  "org_id"       uuid                     not null,
  "id"           uuid                     not null default gen_random_uuid(),
  "resource_id"  uuid                     not null,
  "starts_at"    timestamp with time zone not null,
  "ends_at"      timestamp with time zone not null,
  "availability" text                     not null default 'unknown'::text,
  "source_ref"   text                     not null,
  "trusted"      boolean                  not null default false,
  "observed_at"  timestamp with time zone not null,
  "fresh_until"  timestamp with time zone not null,
  constraint "availability_exceptions_availability_check"
    check
    ((availability = ANY (ARRAY['unknown'::text, 'available'::text,
    'busy'::text]))),
  constraint "availability_exceptions_check1"
    check
    ((isfinite(observed_at) AND isfinite(fresh_until) AND (observed_at <
    fresh_until))),
  constraint "availability_exceptions_check"
    check
    ((isfinite(starts_at) AND isfinite(ends_at) AND (starts_at < ends_at))),
  constraint "availability_exceptions_pkey" primary key (org_id, id),
  constraint "availability_exceptions_source_ref_check"
    check ((btrim(source_ref) <> ''::text))
);

alter table "talent"."availability_exceptions"
  enable row level security;

create table "talent"."availability_rules" (
  "org_id"       uuid                     not null,
  "id"           uuid                     not null default gen_random_uuid(),
  "resource_id"  uuid                     not null,
  "iso_weekday"  smallint                 not null,
  "local_start"  time without time zone   not null,
  "local_end"    time without time zone   not null,
  "availability" text                     not null default 'unknown'::text,
  "source_ref"   text                     not null,
  "trusted"      boolean                  not null default false,
  "observed_at"  timestamp with time zone not null,
  "fresh_until"  timestamp with time zone not null,
  constraint "availability_rules_availability_check"
    check
    ((availability = ANY (ARRAY['unknown'::text, 'available'::text,
    'busy'::text]))),
  constraint "availability_rules_check1"
    check
    ((isfinite(observed_at) AND isfinite(fresh_until) AND (observed_at <
    fresh_until))),
  constraint "availability_rules_check" check ((local_start < local_end)),
  constraint "availability_rules_iso_weekday_check"
    check (((iso_weekday >= 1) AND (iso_weekday <= 7))),
  constraint "availability_rules_pkey" primary key (org_id, id),
  constraint "availability_rules_source_ref_check"
    check ((btrim(source_ref) <> ''::text))
);

alter table "talent"."availability_rules"
  enable row level security;

create table "talent"."events" (
  "org_id"       uuid                     not null,
  "shoot_id"     uuid                     not null,
  "request_id"   uuid                     not null,
  "revision"     integer                  not null,
  "actor_id"     uuid                     not null,
  "recorded_at"  timestamp with time zone not null default clock_timestamp(),
  "event_type"   text                     not null,
  "command_key"  text                     not null,
  "payload"      jsonb                    not null,
  "payload_hash" text                     not null,
  constraint "events_command_key_check"
    check ((btrim(command_key) <> ''::text)),
  constraint "events_event_type_check"
    check
    ((event_type = ANY (ARRAY['decision'::text, 'supplier_evidence'::text,
    'command_result'::text]))),
  constraint "events_payload_check"
    check ((jsonb_typeof(payload) = 'object'::text)),
  constraint "events_pkey" primary key
    (org_id, shoot_id, request_id, revision, actor_id, event_type, command_key)
);

alter table "talent"."events"
  enable row level security;

create table "talent"."request_revisions" (
  "org_id"                uuid                     not null,
  "shoot_id"              uuid                     not null,
  "request_id"            uuid                     not null,
  "revision"              integer                  not null,
  "shoot_revision"        integer                  not null,
  "plan_hash"             text                     not null,
  "allocations"           jsonb                    not null,
  "starts_at"             timestamp with time zone not null,
  "ends_at"               timestamp with time zone not null,
  "buffer_before_minutes" integer                  not null default 0,
  "buffer_after_minutes"  integer                  not null default 0,
  constraint "request_revisions_allocations_check"
    check
    (((jsonb_typeof(allocations) = 'array'::text) AND
    (jsonb_array_length(allocations) > 0))),
  constraint "request_revisions_buffer_after_minutes_check"
    check ((buffer_after_minutes >= 0)),
  constraint "request_revisions_buffer_before_minutes_check"
    check ((buffer_before_minutes >= 0)),
  constraint "request_revisions_check"
    check
    ((isfinite(starts_at) AND isfinite(ends_at) AND (starts_at < ends_at))),
  constraint "request_revisions_pkey" primary key
    (org_id, shoot_id, request_id, revision),
  constraint "request_revisions_revision_check" check ((revision > 0))
);

alter table "talent"."request_revisions"
  enable row level security;

create table "talent"."requests" (
  "org_id"   uuid not null,
  "shoot_id" uuid not null,
  "id"       uuid not null default gen_random_uuid(),
  constraint "requests_pkey" primary key (org_id, shoot_id, id)
);

alter table "talent"."requests"
  enable row level security;

create table "talent"."requirements" (
  "org_id"    uuid    not null,
  "shoot_id"  uuid    not null,
  "id"        uuid    not null default gen_random_uuid(),
  "role_name" text    not null,
  "quantity"  integer not null,
  constraint "requirements_pkey" primary key (org_id, shoot_id, id),
  constraint "requirements_quantity_check" check ((quantity > 0)),
  constraint "requirements_role_name_check"
    check ((btrim(role_name) <> ''::text))
);

alter table "talent"."requirements"
  enable row level security;

create table "talent"."reservations" (
  "org_id"          uuid                     not null,
  "shoot_id"        uuid                     not null,
  "request_id"      uuid                     not null,
  "revision"        integer                  not null,
  "requirement_id"  uuid                     not null,
  "resource_id"     uuid                     not null,
  "unit_no"         integer                  not null,
  "allocation_unit" integer                  not null,
  "occupied"        tstzrange                not null,
  "state"           text                     not null,
  "hold_until"      timestamp with time zone,
  constraint "reservations_allocation_unit_check" check ((allocation_unit > 0)),
  constraint "reservations_check"
    check (((state <> 'held'::text) OR ((hold_until IS
    NOT NULL) AND isfinite(hold_until)))),
  constraint "reservations_pkey" primary key
    (org_id, shoot_id, request_id, revision, resource_id, unit_no),
  constraint "reservations_state_check"
    check
    ((state = ANY (ARRAY['held'::text, 'confirmed'::text, 'released'::text,
    'expired'::text]))),
  constraint "reservations_unit_no_check" check ((unit_no > 0)),
  constraint "unique_allocation_unit" unique
    (org_id, shoot_id, request_id, revision, requirement_id, resource_id,
    allocation_unit)
);

alter table "talent"."reservations"
  enable row level security;

create table "talent"."resources" (
  "org_id"       uuid    not null,
  "id"           uuid    not null default gen_random_uuid(),
  "kind"         text    not null,
  "display_name" text    not null,
  "capacity"     integer not null default 1,
  "time_zone"    text    not null,
  constraint "resources_capacity_check" check ((capacity > 0)),
  constraint "resources_display_name_check"
    check ((btrim(display_name) <> ''::text)),
  constraint "resources_kind_check"
    check
    ((kind = ANY (ARRAY['person'::text, 'space'::text, 'equipment'::text]))),
  constraint "resources_org_id_id_kind_key" unique (org_id, id, kind),
  constraint "resources_pkey" primary key (org_id, id)
);

alter table "talent"."resources"
  enable row level security;

create table "talent"."shortlist_entries" (
  "org_id"         uuid not null,
  "shoot_id"       uuid not null,
  "requirement_id" uuid not null,
  "resource_id"    uuid not null,
  constraint "shortlist_entries_pkey" primary key
    (org_id, shoot_id, requirement_id, resource_id)
);

alter table "talent"."shortlist_entries"
  enable row level security;

create table "talent"."source_consents" (
  "org_id"        uuid                     not null,
  "id"            uuid                     not null default gen_random_uuid(),
  "resource_id"   uuid                     not null,
  "source_ref"    text                     not null,
  "review_status" text                     not null default 'pending'::text,
  "scope"         text                     not null,
  "granted_at"    timestamp with time zone,
  "evidence_ref"  text,
  "expires_at"    timestamp with time zone,
  "revoked_at"    timestamp with time zone,
  constraint "source_consents_check1"
    check (((revoked_at IS NULL) OR ((granted_at IS
    NOT NULL) AND (revoked_at >= granted_at)))),
  constraint "source_consents_check"
    check
    (((granted_at IS NULL) OR ((review_status = 'accepted'::text) AND
    (NULLIF(btrim(evidence_ref), ''::text) IS NOT NULL) AND (expires_at IS
    NOT NULL) AND isfinite(expires_at) AND (expires_at > granted_at)))),
  constraint "source_consents_pkey" primary key (org_id, id),
  constraint "source_consents_review_status_check"
    check
    ((review_status = ANY (ARRAY['pending'::text, 'accepted'::text,
    'rejected'::text]))),
  constraint "source_consents_scope_check" check ((btrim(scope) <> ''::text)),
  constraint "source_consents_source_ref_check"
    check ((btrim(source_ref) <> ''::text))
);

alter table "talent"."source_consents"
  enable row level security;

create table "talent"."talent_profiles" (
  "org_id"      uuid not null,
  "resource_id" uuid not null,
  "kind"        text not null default 'person'::text,
  "bio"         text,
  constraint "talent_profiles_kind_check" check ((kind = 'person'::text)),
  constraint "talent_profiles_pkey" primary key (org_id, resource_id)
);

alter table "talent"."talent_profiles"
  enable row level security;

create or replace function talent.bind_reservation()
  returns trigger
  language plpgsql
  set search_path to ''
  AS $function$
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
$function$;

create or replace function talent.guard_requirement()
  returns trigger
  language plpgsql
  set search_path to ''
  AS $function$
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
$function$;

create or replace function talent.guard_requirement_capacity()
  returns trigger
  language plpgsql
  set search_path to ''
  AS $function$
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
$function$;

create or replace function talent.guard_resource()
  returns trigger
  language plpgsql
  set search_path to ''
  AS $function$
begin
  if not exists (select from pg_catalog.pg_timezone_names where name = new.time_zone) then
    raise exception 'Unknown resource time zone' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.capacity < old.capacity or new.kind <> old.kind) then
    raise exception 'Resource kind and existing capacity units are permanent' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create or replace function talent.guard_shoot()
  returns trigger
  language plpgsql
  set search_path to ''
  AS $function$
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
$function$;

create or replace function talent.prevent_change()
  returns trigger
  language plpgsql
  set search_path to ''
  AS $function$
begin
  raise exception 'Immutable booking history' using errcode = '23514';
end;
$function$;

create or replace function talent.stamp_event()
  returns trigger
  language plpgsql
  set search_path to ''
  AS $function$
begin
  new.recorded_at := clock_timestamp();
  new.payload_hash := encode(extensions.digest(new.payload::text,'sha256'),'hex');
  return new;
end;
$function$;

create or replace function talent.validate_revision()
  returns trigger
  language plpgsql
  set search_path to ''
  AS $function$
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
$function$;

alter table "talent"."events"
  add constraint "events_org_id_shoot_id_request_id_revision_fkey"
    foreign key (org_id, shoot_id, request_id, revision)
    references talent.request_revisions(org_id, shoot_id, request_id, revision);

alter table "talent"."request_revisions"
  add constraint "request_revisions_org_id_shoot_id_request_id_fkey"
    foreign key (org_id, shoot_id, request_id)
    references talent.requests(org_id, shoot_id, id);

alter table "talent"."requests"
  add constraint "requests_shoot_id_fkey" foreign key (shoot_id)
    references shoot.shoots(id);

alter table "talent"."requirements"
  add constraint "requirements_shoot_id_fkey" foreign key (shoot_id)
    references shoot.shoots(id);

alter table "talent"."reservations"
  add constraint "no_double_booking" EXCLUDE using gist (org_id
    with =,
    resource_id with =,
    unit_no with =,
    occupied with &&)
    where ((state = ANY (ARRAY['held'::text, 'confirmed'::text])));

alter table "talent"."reservations"
  add constraint "one_active_revision" EXCLUDE using gist (org_id
    with =,
    shoot_id with =,
    request_id with =,
    revision with <>)
    where ((state = ANY (ARRAY['held'::text, 'confirmed'::text])));

alter table "talent"."reservations"
  add constraint "reservations_org_id_shoot_id_request_id_revision_fkey"
    foreign key (org_id, shoot_id, request_id, revision)
    references talent.request_revisions(org_id, shoot_id, request_id, revision);

alter table "talent"."reservations"
  add constraint "reservations_org_id_shoot_id_requirement_id_fkey"
    foreign key (org_id, shoot_id, requirement_id)
    references talent.requirements(org_id, shoot_id, id);

alter table "talent"."resources"
  add constraint "resources_org_id_fkey" foreign key (org_id)
    references public.organizations(id);

alter table "talent"."availability_exceptions"
  add constraint "availability_exceptions_org_id_resource_id_fkey"
    foreign key (org_id, resource_id) references talent.resources(org_id, id);

alter table "talent"."availability_rules"
  add constraint "availability_rules_org_id_resource_id_fkey"
    foreign key (org_id, resource_id) references talent.resources(org_id, id);

alter table "talent"."reservations"
  add constraint "reservations_org_id_resource_id_fkey"
    foreign key (org_id, resource_id) references talent.resources(org_id, id);

alter table "talent"."shortlist_entries"
  add constraint "shortlist_entries_org_id_resource_id_fkey"
    foreign key (org_id, resource_id) references talent.resources(org_id, id);

alter table "talent"."shortlist_entries"
  add constraint "shortlist_entries_org_id_shoot_id_requirement_id_fkey"
    foreign key (org_id, shoot_id, requirement_id)
    references talent.requirements(org_id, shoot_id, id);

alter table "talent"."talent_profiles"
  add constraint "talent_profiles_org_id_resource_id_kind_fkey"
    foreign key (org_id, resource_id, kind)
    references talent.resources(org_id, id, kind);

alter table "talent"."source_consents"
  add constraint "source_consents_org_id_resource_id_fkey"
    foreign key (org_id, resource_id)
    references talent.talent_profiles(org_id, resource_id);

create index availability_exceptions_resource_idx
  on talent.availability_exceptions using btree (org_id, resource_id, starts_at);

create index availability_rules_resource_idx on talent.availability_rules
  using btree (org_id, resource_id, iso_weekday);

create index requests_shoot_idx on talent.requests using btree (shoot_id);

create index requirements_shoot_idx on talent.requirements
  using btree (shoot_id);

create index reservations_expiry_idx on talent.reservations
  using btree (hold_until)
  where (state = 'held'::text);

create index reservations_requirement_idx on talent.reservations
  using btree (org_id, shoot_id, requirement_id);

create index reservations_resource_idx on talent.reservations
  using btree (org_id, resource_id);

create index shortlist_resource_idx on talent.shortlist_entries
  using btree (org_id, resource_id);

create index source_consents_profile_idx on talent.source_consents
  using btree (org_id, resource_id, scope);

create trigger immutable
  before delete or update on talent.events
  for each row
  execute function talent.prevent_change();

create trigger stamp_event
  before insert on talent.events
  for each row
  execute function talent.stamp_event();

create trigger immutable
  before delete or update on talent.request_revisions
  for each row
  execute function talent.prevent_change();

create trigger validate_revision
  before insert on talent.request_revisions
  for each row
  execute function talent.validate_revision();

create trigger guard_shoot
  before insert or update on talent.requests
  for each row
  execute function talent.guard_shoot();

create trigger guard_requirement
  before delete or update on talent.requirements
  for each row
  execute function talent.guard_requirement();

create trigger guard_shoot
  before insert or update on talent.requirements
  for each row
  execute function talent.guard_shoot();

create trigger bind_reservation
  before insert or update on talent.reservations
  for each row
  execute function talent.bind_reservation();

create trigger guard_requirement_capacity
  after insert on talent.reservations
  for each row
  when ((new.state = ANY (ARRAY['held'::text, 'confirmed'::text])))
  execute function talent.guard_requirement_capacity();

create trigger guard_resource
  before insert or update on talent.resources
  for each row
  execute function talent.guard_resource();

comment on table "talent"."availability_exceptions" is 'Dated overrides. Only fresh trusted evidence can indicate availability.';

comment on table "talent"."availability_rules" is 'Weekly windows in resource local time. Only fresh trusted evidence can indicate availability.';

comment on table "talent"."events" is 'Append-only revision evidence with actor-scoped replay keys.';

comment on table "talent"."request_revisions" is 'Immutable proposal with exact requirement, resource and quantity per allocation.';

comment on table "talent"."requests" is 'Booking request for one approved shoot. Shoot approval does not approve booking.';

comment on table "talent"."requirements" is 'Required role and quantity for a saved shoot.';

comment on table "talent"."reservations" is 'One capacity unit per row. Expired holds block until explicitly transitioned.';

comment on table "talent"."resources" is 'Organization-owned people, studios and equipment.';

comment on table "talent"."shortlist_entries" is 'Candidate only. Shortlisting never allocates a resource.';

comment on table "talent"."source_consents" is 'Provenance alone grants no permission. Require unexpired, unrevoked evidence for the specific scope.';

comment on table "talent"."talent_profiles" is 'Optional private casting profile for a person.';

revoke all on function "talent"."bind_reservation"() from public;

revoke all on function "talent"."guard_requirement"() from public;

revoke all on function "talent"."guard_requirement_capacity"() from public;

revoke all on function "talent"."guard_resource"() from public;

revoke all on function "talent"."guard_shoot"() from public;

revoke all on function "talent"."prevent_change"() from public;

revoke all on function "talent"."stamp_event"() from public;

revoke all on function "talent"."validate_revision"() from public;

revoke all on schema talent from public, anon, authenticated, service_role;
revoke all on all tables in schema talent from public, anon, authenticated, service_role;
revoke all on all functions in schema talent from public, anon, authenticated, service_role;
