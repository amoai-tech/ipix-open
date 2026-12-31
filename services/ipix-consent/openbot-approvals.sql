-- IPI-1611. Run once in OpenBot's own database, as its administrator, and again after an upgrade.
-- Lets iPix ask one question: which action is this person's Allow once being used for right now?
-- OpenBot v1.4.5 marks an approval consumed, and commits that, before it calls the app, and keeps the
-- result after. Read from its server program on 31 Dec 2026; docs/ipix/openbot-supabase-sign-in.md
-- says how to check an upgrade. A changed table makes the question fail, so nothing is saved.
begin;
set local lock_timeout = '5s';
do $$ begin
  if not exists (select from pg_roles where rolname = 'ipix_approval_owner') then
    create role ipix_approval_owner nologin;
  end if;
  -- Give it a password separately: \password ipix_approval_reader
  if not exists (select from pg_roles where rolname = 'ipix_approval_reader') then
    create role ipix_approval_reader login connection limit 5;
  end if;
end $$;
create schema if not exists ipix;
revoke all on schema ipix from public;
grant usage on schema ipix to ipix_approval_owner, ipix_approval_reader;
grant usage on schema public to ipix_approval_owner;
grant select (id, owner_user_id, action, status, decision, result, decided_at, consumed_at, completed_at)
  on public.approval_requests to ipix_approval_owner;
grant select (target_type, target_id, event_type, actor_user_id, payload, created_at)
  on public.audit_events to ipix_approval_owner;
-- No policy for accounts: OpenBot v1.4.5 has no row security on it (all 344 migrations searched). If an
-- upgrade adds it, nobody is matched and nothing is saved until a policy like the two below is added.
grant select (user_id, provider_id, account_id) on public.accounts to ipix_approval_owner;
drop policy if exists ipix_approval_read on public.approval_requests;
create policy ipix_approval_read on public.approval_requests for select to ipix_approval_owner using (true);
drop policy if exists ipix_approval_read on public.audit_events;
create policy ipix_approval_read on public.audit_events for select to ipix_approval_owner using (true);

-- The person is matched by account, never by email: the Supabase user id (OpenBot's "okta" sign-in is
-- Supabase here), or the Google account id both hold.
create or replace function ipix.approvals_in_use(p_user_id text, p_google_id text, p_tool text)
returns table (id text, args jsonb, used_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.action->'args', a.consumed_at
    from public.approval_requests a
   where a.status = 'consumed' and a.decision = 'allow_once'
     and a.result is null and a.completed_at is null
     and a.consumed_at > now() - interval '2 minutes'
     and a.action->>'toolRef' in (p_tool, 'mcp/' || p_tool)
     and a.owner_user_id in (
       select c.user_id from public.accounts c
        where (c.provider_id = 'okta' and c.account_id = p_user_id)
           or (c.provider_id = 'google' and c.account_id = p_google_id))
     -- Written with the decision: the person asked answered it, not a rule and not somebody else.
     and exists (
       select 1 from public.audit_events e
        where e.target_type = 'approval' and e.target_id = a.id
          and e.event_type = 'approval.person_decided' and e.actor_user_id = a.owner_user_id
          and e.payload->>'decidedBy' = 'person' and e.payload->>'decision' = 'allow_once'
          and not e.payload ? 'onBehalfOf'
          and e.created_at between a.decided_at - interval '5 seconds' and a.decided_at + interval '5 seconds')
   order by a.consumed_at desc limit 5
$$;
revoke all on function ipix.approvals_in_use(text, text, text) from public;
grant create on schema ipix to ipix_approval_owner;
alter function ipix.approvals_in_use(text, text, text) owner to ipix_approval_owner;
revoke create on schema ipix from ipix_approval_owner;
grant execute on function ipix.approvals_in_use(text, text, text) to ipix_approval_reader;
commit;
