-- A token issued to an app carries client_id: it reads, but never writes,
-- approves or saves. Rolls back.
begin;
do $$
declare
  a uuid;
  sa uuid;
begin
  select id into strict a from auth.users where email='ipi1516-owner-a@example.com';
  select id into sa from auth.sessions where user_id=a order by created_at desc limit 1;
  if sa is null then raise exception 'Missing real Auth session'; end if;
  -- A colleague to change and remove, so a refusal below is not an empty match.
  insert into auth.users(id,aud,role,email,is_anonymous)
  values (gen_random_uuid(),'authenticated','authenticated','app-token-colleague@example.com',false);
  insert into public.org_members(org_id,user_id,role)
  select b.org_id,u.id,'editor' from public.brands b, auth.users u
  where b.user_id=a and u.email='app-token-colleague@example.com' limit 1;
  perform set_config('ipix.test_a',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object(
    'sub',a,'session_id',sa,'is_anonymous',false,'client_id',gen_random_uuid())::text,true);
end $$;
set local role authenticated;
do $$
declare
  a uuid := current_setting('ipix.test_a')::uuid;
  o uuid;
  n bigint;
  missing uuid := gen_random_uuid();
begin
  select org_id into strict o from public.brands where user_id=a limit 1;
  update public.brands set name='app edit' where org_id=o;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'App edited a brand'; end if;
  update public.organizations set name='app edit' where id=o;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'App edited an organization'; end if;
  update public.profiles set full_name='app edit' where id=a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'App edited a profile'; end if;
  update public.org_members set role='viewer' where org_id=o;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'App changed a member'; end if;
  delete from public.org_members where org_id=o and role<>'owner';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'App removed a member'; end if;
  begin
    insert into public.brands(name,org_id,user_id) values ('app brand',o,a);
    raise exception 'App created a brand';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.organizations(id,owner_id,name,slug,type)
    values (missing,a,'App org','app-org-'||missing,'agency');
    raise exception 'App created an organization';
  exception when insufficient_privilege then null;
  end;
  if public.decide_shoot_plan_revision(missing,1,'h','approved','k')->>'code' is distinct from 'FORBIDDEN'
    or public.save_approved_shoot(missing)->>'code' is distinct from 'FORBIDDEN'
    or public.submit_shoot_plan_proposal('{}','')->>'code' is distinct from 'FORBIDDEN' then
    raise exception 'App reached submit, approval or save';
  end if;
  if public.approve_brand_intelligence_draft(
      (select id from public.brands where org_id=o limit 1),repeat('0',64))->>'code' is distinct from 'FORBIDDEN'
    or public.reject_brand_intelligence_draft(
      (select id from public.brands where org_id=o limit 1),repeat('0',64))->>'code' is distinct from 'FORBIDDEN' then
    raise exception 'App reached brand approval';
  end if;
  -- The same person without an app in between still writes.
  perform set_config('request.jwt.claims',
    (current_setting('request.jwt.claims')::jsonb - 'client_id')::text,true);
  update public.brands set name='person edit' where org_id=o;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Person cannot edit own brand'; end if;
  update public.organizations set name='person edit' where id=o;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Person cannot edit own organization'; end if;
  update public.profiles set full_name='person edit' where id=a;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Person cannot edit own profile'; end if;
  update public.org_members set role='viewer' where org_id=o and role<>'owner';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Person cannot change a member'; end if;
  delete from public.org_members where org_id=o and role<>'owner';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Person cannot remove a member'; end if;
  if public.decide_shoot_plan_revision(missing,1,'h','approved','k')->>'code' is distinct from 'NOT_FOUND'
    or public.save_approved_shoot(missing)->>'code' is distinct from 'NOT_FOUND' then
    raise exception 'Person cannot reach approval or save';
  end if;
end $$;
rollback;
