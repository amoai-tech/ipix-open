-- Static SQL: no shell subprocess or generated SQL from HTTP session data.
-- Simulate JWT claims at the RLS boundary; actual HTTP sessions are tested
-- separately. All Auth changes in these regression cases roll back.
begin;
do $$
declare
  owner_id uuid;
  brand_id uuid;
begin
  select id into strict owner_id from auth.users where email='ipi1516-owner-a@example.com';
  select id into strict brand_id from public.brands where user_id=owner_id;
  perform set_config('ipix.test_owner',owner_id::text,true);
  perform set_config('ipix.test_brand',brand_id::text,true);
end $$;
set local role authenticated;
do $$
declare
  owner_id uuid := current_setting('ipix.test_owner')::uuid;
  brand_id uuid := current_setting('ipix.test_brand')::uuid;
  claim jsonb;
begin
  foreach claim in array array[
    jsonb_build_object('sub',owner_id),
    jsonb_build_object('sub',owner_id,'is_anonymous',true),
    jsonb_build_object('sub',owner_id,'is_anonymous','false'::text),
    jsonb_build_object('sub',owner_id,'is_anonymous',null),
    jsonb_build_object('sub',owner_id,'is_anonymous',0)
  ] loop
    perform set_config('request.jwt.claims',claim::text,true);
    if exists (select 1 from public.profiles)
      or exists (select 1 from public.organizations)
      or exists (select 1 from public.org_members)
      or exists (select 1 from public.brands) then
      raise exception 'Unsafe claim read';
    end if;
    begin
      insert into public.organizations(owner_id,name,slug,type)
      values (owner_id,'Forbidden','forbidden-claim','agency');
      raise exception 'Unsafe claim write';
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'is_anonymous',false)::text,true);
  if not exists (select 1 from public.brands where id=brand_id) then
    raise exception 'Positive claim control failed';
  end if;
end $$;
reset role;
update auth.users set is_anonymous=true where id=current_setting('ipix.test_owner')::uuid;
set local role authenticated;
do $$
begin
  if exists (select 1 from public.brands where id=current_setting('ipix.test_brand')::uuid) then
    raise exception 'Stale JWT bypassed current Auth state';
  end if;
end $$;
rollback;

begin;
do $$
declare
  owner_id uuid;
begin
  select id into strict owner_id from auth.users where email='ipi1516-owner-a@example.com';
  update auth.users set email='ipi1516-changed@example.com' where id=owner_id;
  if not exists (select 1 from public.profiles where id=owner_id and email='ipi1516-changed@example.com') then
    raise exception 'Profile email did not follow Auth';
  end if;
  begin
    update auth.users set email=null where id=owner_id;
    raise exception 'Email removal accepted';
  exception when check_violation then null;
  end;
  begin
    update auth.users set email='' where id=owner_id;
    raise exception 'Empty email accepted';
  exception when check_violation then null;
  end;
  if not exists (select 1 from public.profiles p join auth.users u on u.id=p.id
      where p.id=owner_id and p.email=u.email and p.email='ipi1516-changed@example.com') then
    raise exception 'Profile or Auth email diverged';
  end if;
end $$;
rollback;
