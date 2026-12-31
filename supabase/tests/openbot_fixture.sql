-- The parts of OpenBot v1.4.5's database the approval check reads, as its own migrations make them
-- (server/drizzle 0000, 0048, 0087, 0112, 0118, 0280). Row security is forced there on two of
-- them, so it is here; accounts has none.
create role openbot_app nologin;
create role openbot_system nologin;
create table public.accounts (
  id text primary key, account_id text not null, provider_id text not null, user_id text not null);
create unique index accounts_provider_account_idx on public.accounts (provider_id, account_id);
create table public.approval_requests (
  id text primary key, owner_user_id text not null, run_id text not null, tool_call_id text not null,
  action_digest text not null, action jsonb not null, status text not null default 'pending',
  decision text, result jsonb, created_at timestamptz not null default now(), decided_at timestamptz,
  consumed_at timestamptz, completed_at timestamptz, organization_id text not null default 'default',
  check (status in ('pending', 'approved', 'denied', 'consumed', 'completed')),
  check (decision in ('allow_once', 'allow_conversation', 'allow_always', 'deny', 'handled')));
create table public.audit_events (
  id uuid primary key default gen_random_uuid(), actor_user_id text, event_type text not null,
  target_type text not null, target_id text, payload jsonb not null,
  created_at timestamptz not null default now(), organization_id text not null default 'default');
alter table public.approval_requests enable row level security;
alter table public.approval_requests force row level security;
alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;
create policy system_access on public.approval_requests to openbot_system using (true) with check (true);
create policy system_access on public.audit_events to openbot_system using (true) with check (true);
