-- IPI-1516: identity contract adapted from the approved legacy catalog.
-- No legacy rows, embedding index, Planner trigger or global-admin bypass.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
create schema ipix_private;
revoke all on schema ipix_private from public, anon, authenticated, service_role;
grant usage on schema ipix_private to authenticated;

create type public.brand_intake_status as enum ('brand_created', 'crawl_running', 'crawl_complete', 'analysis_running', 'scores_complete', 'ready', 'failed', 'draft_ready');
create type public.user_role as enum ('designer', 'studio_admin', 'organizer', 'photographer', 'model', 'attendee', 'admin');

create table public.profiles (
  id uuid not null,
  email text not null,
  full_name text,
  role public.user_role default 'designer'::public.user_role not null,
  avatar_url text,
  phone text,
  company_name text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  auth_provider text,
  provider_user_id text,
  onboarding_status text default 'pending'::text not null,
  constraint profiles_email_check check ((char_length(email) > 0)),
  constraint profiles_id_fkey foreign key (id) references auth.users(id) on delete cascade,
  constraint profiles_onboarding_status_check check ((onboarding_status = any (array['pending'::text, 'brand_draft'::text, 'complete'::text]))),
  constraint profiles_pkey primary key (id)
);
comment on column public.profiles.role is 'Legacy professional classification; never an authorization role. Use org_members.role for tenant access.';
alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated, service_role;

create table public.organizations (
  id uuid default gen_random_uuid() not null,
  name text not null,
  slug text not null,
  type text not null,
  description text,
  website_url text,
  logo_url text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  owner_id uuid not null,
  plan text default 'free'::text not null,
  constraint organizations_name_check check ((char_length(name) > 0)),
  constraint organizations_owner_id_fkey foreign key (owner_id) references auth.users(id) on delete restrict,
  constraint organizations_pkey primary key (id),
  constraint organizations_plan_check check ((plan = any (array['free'::text, 'pro'::text, 'agency'::text]))),
  constraint organizations_slug_check check ((slug ~ '^[a-z0-9-]+$'::text)),
  constraint organizations_slug_reserved_check check (slug not in ('api','admin','www','app','dashboard','login','auth','health','metrics','assets','static','media','cdn','mail','ftp','ssh','git','status','blog','docs','help','support','legal','privacy','terms','security','abuse','report')),
  constraint organizations_slug_key unique (slug),
  constraint organizations_type_check check ((type = any (array['studio'::text, 'agency'::text, 'brand'::text])))
);
alter table public.organizations enable row level security;
revoke all on table public.organizations from public, anon, authenticated, service_role;
create index organizations_owner_id_idx on public.organizations using btree (owner_id);

create table public.org_members (
  org_id uuid not null,
  user_id uuid not null,
  role text default 'viewer'::text not null,
  joined_at timestamp with time zone default now() not null,
  constraint org_members_org_id_fkey foreign key (org_id) references public.organizations(id) on delete cascade,
  constraint org_members_pkey primary key (org_id, user_id),
  constraint org_members_role_check check ((role = any (array['owner'::text, 'editor'::text, 'viewer'::text]))),
  constraint org_members_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade,
  constraint org_members_user_id_key unique (user_id)
);
comment on constraint org_members_user_id_key on public.org_members is 'Approved single-organization MVP, not permanent product policy. Multi-org requires trusted active-org selection and resolver migration before relaxing this constraint.';
alter table public.org_members enable row level security;
revoke all on table public.org_members from public, anon, authenticated, service_role;

create table public.brands (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  name text not null,
  brand_url text,
  ai_profile jsonb default '{}'::jsonb not null,
  creative_temperature_default numeric(3,2) default 0.50 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  intake_status public.brand_intake_status default 'brand_created'::public.brand_intake_status not null,
  approved_profile_at timestamp with time zone,
  org_id uuid not null,
  instagram_handle text,
  ai_profile_draft jsonb,
  analysis_lock_token uuid,
  analysis_locked_at timestamp with time zone,
  approved_by uuid,
  approved_profile_version integer,
  approved_draft_hash text,
  constraint brands_approved_by_fkey foreign key (approved_by) references auth.users(id) on delete set null,
  constraint brands_creative_temperature_default_check check (((creative_temperature_default >= (0)::numeric) and (creative_temperature_default <= (1)::numeric))),
  constraint brands_org_id_fkey foreign key (org_id) references public.organizations(id) on delete restrict,
  constraint brands_pkey primary key (id),
  constraint brands_user_id_fkey foreign key (user_id) references auth.users(id) on delete restrict
);
alter table public.brands enable row level security;
revoke all on table public.brands from public, anon, authenticated, service_role;
create index brands_user_id_idx on public.brands using btree (user_id);
create index brands_org_id_idx on public.brands using btree (org_id);
create index brands_instagram_handle_idx on public.brands using btree (instagram_handle) where (instagram_handle is not null);
create index brands_intake_status_idx on public.brands using btree (intake_status);
create index brands_approved_by_idx on public.brands (approved_by) where approved_by is not null;
-- Caller-bound helpers in an unexposed schema. No client-supplied actor ID.
create function ipix_private.is_permanent_user()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.jwt()->'is_anonymous') = 'false'::jsonb
    and exists (select 1 from auth.users u
      where u.id = (select auth.uid()) and u.is_anonymous is false
        and u.email is not null and u.email <> '')
$$;
revoke all on function ipix_private.is_permanent_user() from public, anon, authenticated, service_role;
grant execute on function ipix_private.is_permanent_user() to authenticated;

-- Privileged triggers have no client EXECUTE.
create function ipix_private.membership_role(target_org uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select m.role from public.org_members m
  where m.org_id = target_org and m.user_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = m.user_id)
    and (select ipix_private.is_permanent_user()) is true
$$;
revoke all on function ipix_private.membership_role(uuid) from public, anon, authenticated, service_role;
grant execute on function ipix_private.membership_role(uuid) to authenticated;

create function ipix_private.bootstrap_profile()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Email-based profiles; never derive authority from editable user metadata.
  if new.email is null or new.email = '' then
    -- An established business identity requires an email. Do not delete user
    -- data or leave a stale profile when Auth attempts to remove the email.
    if exists (select 1 from public.profiles p where p.id = new.id) then
      raise exception 'Business identity requires an email' using errcode = '23514';
    end if;
    return new;
  end if;
  insert into public.profiles(id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email
    where profiles.email is distinct from excluded.email;
  return new;
end;
$$;
revoke all on function ipix_private.bootstrap_profile() from public, anon, authenticated, service_role;
create trigger ipix_auth_profile after insert or update of email on auth.users
for each row execute function ipix_private.bootstrap_profile();

create function ipix_private.bootstrap_owner()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.org_members(org_id,user_id,role)
  values(new.id,new.owner_id,'owner');
  return new;
end;
$$;
revoke all on function ipix_private.bootstrap_owner() from public, anon, authenticated, service_role;
create trigger organizations_auto_add_owner after insert on public.organizations
for each row execute function ipix_private.bootstrap_owner();

create function ipix_private.touch_updated_at()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function ipix_private.touch_updated_at() from public, anon, authenticated, service_role;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function ipix_private.touch_updated_at();
create trigger organizations_set_updated_at before update on public.organizations
for each row execute function ipix_private.touch_updated_at();
create trigger brands_set_updated_at before update on public.brands
for each row execute function ipix_private.touch_updated_at();

create function ipix_private.protect_brand_identity()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.org_id is distinct from old.org_id
    or new.user_id is distinct from old.user_id then
    raise exception 'Brand identity is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function ipix_private.protect_brand_identity() from public, anon, authenticated, service_role;
create trigger block_brand_org_change before update on public.brands
for each row execute function ipix_private.protect_brand_identity();
-- No client deletes of organizations or brands. Membership administration
-- permits only editor/viewer changes; the canonical owner cannot be removed.
grant select on public.profiles, public.organizations, public.org_members, public.brands to authenticated;
grant update (full_name, avatar_url, phone, company_name) on public.profiles to authenticated;
grant insert (id, name, slug, type, description, website_url, logo_url, owner_id) on public.organizations to authenticated;
grant update (name, description, website_url, logo_url) on public.organizations to authenticated;
-- Enrollment must follow a consent-based native invitation integration.
-- Until that is verified, no browser role can create membership rows.
grant update (role), delete on public.org_members to authenticated;
grant insert (id, name, org_id, user_id, brand_url), update (name, brand_url) on public.brands to authenticated;

-- Restrictive policies prevent future permissive policies bypassing the guard.
create policy "Permanent profiles" on public.profiles as restrictive for all to authenticated
using ((select ipix_private.is_permanent_user()) is true)
with check ((select ipix_private.is_permanent_user()) is true);
create policy "Permanent organizations" on public.organizations as restrictive for all to authenticated
using ((select ipix_private.is_permanent_user()) is true)
with check ((select ipix_private.is_permanent_user()) is true);
create policy "Permanent members" on public.org_members as restrictive for all to authenticated
using ((select ipix_private.is_permanent_user()) is true)
with check ((select ipix_private.is_permanent_user()) is true);
create policy "Permanent brands" on public.brands as restrictive for all to authenticated
using ((select ipix_private.is_permanent_user()) is true)
with check ((select ipix_private.is_permanent_user()) is true);

create policy "Read own profile" on public.profiles for select to authenticated
using (id = (select auth.uid()));
create policy "Edit own profile" on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Read member organization" on public.organizations for select to authenticated
using (ipix_private.membership_role(id) is not null);
create policy "Create own organization" on public.organizations for insert to authenticated
with check (owner_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid())));
create policy "Edit owned organization" on public.organizations for update to authenticated
using (ipix_private.membership_role(id) = 'owner')
with check (ipix_private.membership_role(id) = 'owner');

create policy "Read own organization memberships" on public.org_members for select to authenticated
using (ipix_private.membership_role(org_id) is not null);
create policy "Owner edits nonowner member" on public.org_members for update to authenticated
using (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'))
with check (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'));
create policy "Owner removes nonowner member" on public.org_members for delete to authenticated
using (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'));

create policy "Member leaves own organization" on public.org_members for delete to authenticated
using (user_id = (select auth.uid()) and role in ('editor','viewer'));

create policy "Read own organization brands" on public.brands for select to authenticated
using (ipix_private.membership_role(org_id) is not null);
create policy "Editor creates own brand" on public.brands for insert to authenticated
with check (ipix_private.membership_role(org_id) in ('owner','editor') and user_id = (select auth.uid()));
create policy "Editor updates own organization brand" on public.brands for update to authenticated
using (ipix_private.membership_role(org_id) in ('owner','editor'))
with check (ipix_private.membership_role(org_id) in ('owner','editor'));
