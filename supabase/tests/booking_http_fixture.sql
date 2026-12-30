-- A studio for the owner-b organization and an editor to approve. Only the guarded disposable DB runner invokes this file.
begin;
do $$
declare
  o uuid;
  studio uuid := gen_random_uuid();
begin
  select m.org_id into strict o from public.org_members m join auth.users u on u.id = m.user_id
  where u.email = 'ipi1516-owner-b@example.com';
  insert into public.org_members(org_id,user_id,role)
  select o,id,'editor' from auth.users where email = 'ipi1516-editor@example.com';
  if not found then raise exception 'Missing editor'; end if;
  insert into booking.resources(org_id,id,kind,display_name,time_zone) values (o,studio,'space','HTTP QA studio','America/Bogota');
  insert into booking.availability_rules(org_id,resource_id,iso_weekday,local_start,local_end,availability,source_ref,trusted,observed_at,fresh_until)
  select o,studio,d,time '08:00',time '20:00','available','qa',true,now()-interval '1 day',now()+interval '1 day' from generate_series(1,7) d;
end $$;
commit;
