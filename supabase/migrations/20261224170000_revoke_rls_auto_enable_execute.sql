-- The hosted project has Supabase's "automatic RLS" event trigger function, which
-- this repository did not create. Event triggers need no EXECUTE grant to fire.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated, service_role;
  end if;
end $$;
