do $$
declare r text;
begin
  foreach r in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(r,'public.rls_auto_enable()','EXECUTE') then
      raise exception 'rls_auto_enable is still executable: %',r;
    end if;
  end loop;
end $$;
create table public.qa_rls_probe (id int);
do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.qa_rls_probe'::regclass) then
    raise exception 'Event trigger stopped enabling RLS';
  end if;
end $$;
rollback;
