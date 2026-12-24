-- Only executed by the guarded disposable smoke. Stand-in for the hosted function,
-- with the same default grants. Everything rolls back after the assertions.
begin;
create function public.rls_auto_enable() returns event_trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare cmd record;
begin
  for cmd in select * from pg_event_trigger_ddl_commands()
    where command_tag = 'CREATE TABLE' and schema_name = 'public'
  loop
    execute format('alter table %s enable row level security', cmd.object_identity);
  end loop;
end $$;
-- Same grants as hosted, whatever the local image's defaults are.
grant execute on function public.rls_auto_enable() to public, anon, authenticated, service_role;
create event trigger ensure_rls on ddl_command_end execute function public.rls_auto_enable();
