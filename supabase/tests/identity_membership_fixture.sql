-- Run exclusively in the disposable local smoke after genuine Auth signups
-- and negative enrollment checks. No production membership enrollment path.
do $$
declare
  inserted_count integer;
begin
  insert into public.org_members(org_id,user_id,role)
  select o.id, u.id, case u.email when 'ipi1516-editor@example.com' then 'editor' else 'viewer' end
  from public.organizations o
  join auth.users owner_user on owner_user.id = o.owner_id
  cross join auth.users u
  where owner_user.email = 'ipi1516-owner-a@example.com'
    and u.email in ('ipi1516-editor@example.com','ipi1516-viewer@example.com');
  get diagnostics inserted_count = row_count;
  if inserted_count <> 2 then
    raise exception 'Expected exactly two test memberships';
  end if;
end $$;
