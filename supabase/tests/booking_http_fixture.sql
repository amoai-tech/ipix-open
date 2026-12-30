-- An editor for the owner-b organization, to approve bookings. Only the guarded disposable DB runner invokes this file.
begin;
do $$
begin
  insert into public.org_members(org_id,user_id,role)
  select m.org_id,e.id,'editor' from public.org_members m join auth.users u on u.id = m.user_id, auth.users e
  where u.email = 'ipi1516-owner-b@example.com' and e.email = 'ipi1516-editor@example.com';
  if not found then raise exception 'Missing owner or editor'; end if;
end $$;
commit;
