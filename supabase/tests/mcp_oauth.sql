-- The audience hook addresses a token only for a registered app whose callback is configured.
begin;
do $$
declare
  openbot uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  event jsonb;
  resource text := 'https://example.test/functions/v1/mcp';
begin
  insert into auth.oauth_clients(id,registration_type,redirect_uris,grant_types,client_type,token_endpoint_auth_method)
  values (openbot,'dynamic','https://openbot.test/callback','authorization_code','public','none'),
    (stranger,'dynamic','https://elsewhere.test/callback','authorization_code','public','none');
  event := jsonb_build_object('claims',jsonb_build_object('aud','authenticated','client_id',openbot));
  if ipix_private.mcp_audience_hook(event) <> event then
    raise exception 'Unconfigured hook changed a token';
  end if;
  insert into ipix_private.mcp_oauth_clients values ('https://openbot.test/callback',resource);
  if ipix_private.mcp_audience_hook(event)->'claims'->'aud' <> jsonb_build_array('authenticated',resource) then
    raise exception 'Configured app token was not addressed';
  end if;
  event := jsonb_build_object('claims',jsonb_build_object('aud','authenticated','client_id',stranger));
  if ipix_private.mcp_audience_hook(event) <> event then
    raise exception 'Unlisted app token was addressed';
  end if;
  event := jsonb_build_object('claims',jsonb_build_object('aud','authenticated'));
  if ipix_private.mcp_audience_hook(event) <> event then
    raise exception 'Password sign-in token changed';
  end if;
  alter table ipix_private.mcp_oauth_clients rename to mcp_oauth_gone;
  event := jsonb_build_object('claims',jsonb_build_object('aud','authenticated','client_id',openbot));
  if ipix_private.mcp_audience_hook(event) is distinct from event then
    raise exception 'A failing hook did not pass the token through';
  end if;
  if has_function_privilege('authenticated','ipix_private.mcp_audience_hook(jsonb)','execute')
    or not has_function_privilege('supabase_auth_admin','ipix_private.mcp_audience_hook(jsonb)','execute') then
    raise exception 'Wrong hook permissions';
  end if;
end $$;
rollback;
