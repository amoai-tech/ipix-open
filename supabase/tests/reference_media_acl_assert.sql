-- Assert effective privileges, not just the presence of REVOKE statements.
do $$
declare
  r text;
begin
  foreach r in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(r,'shoot.shot_type_reference_media','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege(r,'shoot.shot_type_reference_media','SELECT,INSERT,UPDATE,REFERENCES') then
      raise exception 'Media migration retained direct table grants: %',r;
    end if;
    if has_function_privilege(r,'ipix_private.list_shoot_reference_media()','EXECUTE') is distinct from (r='authenticated')
      or has_function_privilege(r,'public.list_shoot_reference_media()','EXECUTE') is distinct from (r='authenticated') then
      raise exception 'Media migration retained unexpected helper grants: %',r;
    end if;
  end loop;
end $$;
rollback;
