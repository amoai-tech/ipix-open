-- Only executed by the guarded disposable smoke, before any media import.
begin;
drop function public.list_shoot_reference_media();
drop function ipix_private.list_shoot_reference_media();
drop table shoot.shot_type_reference_media;
alter default privileges in schema shoot grant all on tables to public, anon, authenticated, service_role;
alter default privileges in schema ipix_private grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
