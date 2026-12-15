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


comment on table public.profiles is 'Customer profile linked to a Supabase Auth user; professional classification is not a tenant authorization role.';
comment on table public.organizations is 'Fashion brands, agencies and studios that own tenant-scoped business data.';
comment on table public.org_members is 'Current organization memberships and owner, editor or viewer authorization.';
comment on table public.brands is 'Fashion brand records and approved brand profile metadata belonging to one organization.';
