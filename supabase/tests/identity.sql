-- Run only against the verified disposable database, as postgres.
-- These assertions verify effective ACLs and schema, not merely policy names.
do $$
declare
  t text;
begin
  foreach t in array array['profiles','organizations','org_members','brands'] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relrowsecurity) then
      raise exception 'Missing RLS: %',t;
    end if;
    if has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,REFERENCES') then
      raise exception 'Anonymous privilege: %',t;
    end if;
    if has_table_privilege('service_role','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege('service_role','public.'||t,'SELECT,INSERT,UPDATE,REFERENCES') then
      raise exception 'Unexpected service role business privilege: %',t;
    end if;
    if has_table_privilege('authenticated','public.'||t,'TRUNCATE,REFERENCES,TRIGGER') then
      raise exception 'Broad privilege: %',t;
    end if;
  end loop;
  if has_column_privilege('authenticated','public.profiles','role','UPDATE')
    or has_column_privilege('authenticated','public.profiles','email','UPDATE')
    or has_column_privilege('authenticated','public.organizations','plan','INSERT')
    or has_column_privilege('authenticated','public.organizations','owner_id','UPDATE')
    or has_column_privilege('authenticated','public.org_members','org_id','UPDATE')
    or has_column_privilege('authenticated','public.org_members','user_id','UPDATE')
    or has_column_privilege('authenticated','public.brands','org_id','UPDATE')
    or has_column_privilege('authenticated','public.brands','ai_profile','UPDATE')
    or has_column_privilege('authenticated','public.brands','approved_by','INSERT') then
    raise exception 'Protected column privilege';
  end if;
  if has_any_column_privilege('authenticated','public.org_members','INSERT')
    or has_table_privilege('authenticated','public.brands','DELETE')
    or has_table_privilege('authenticated','public.organizations','DELETE') then
    raise exception 'Unauthorized destructive privilege';
  end if;
  if has_function_privilege('anon','ipix_private.is_permanent_user()','EXECUTE')
    or has_function_privilege('anon','ipix_private.membership_role(uuid)','EXECUTE')
    or has_function_privilege('authenticated','ipix_private.bootstrap_owner()','EXECUTE')
    or has_function_privilege('authenticated','ipix_private.bootstrap_profile()','EXECUTE') then
    raise exception 'Privileged function executable';
  end if;
  if not has_function_privilege('authenticated','ipix_private.membership_role(uuid)','EXECUTE') then
    raise exception 'Membership policy helper inaccessible';
  end if;
end $$;
do $$
begin
  if exists (select 1 from public.organizations o where not exists (
      select 1 from public.org_members m where m.org_id=o.id and m.user_id=o.owner_id and m.role='owner'
  )) then raise exception 'Orphan organization'; end if;
end $$;
