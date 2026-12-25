-- Which app callback gets tokens addressed to the MCP server. Empty means the hook changes nothing.
create table ipix_private.mcp_oauth_clients (
  redirect_uri text primary key,
  resource_url text not null
);
alter table ipix_private.mcp_oauth_clients enable row level security;
revoke all on table ipix_private.mcp_oauth_clients from public, anon, authenticated, service_role;

-- Supabase Auth's custom access token hook. It runs for every sign-in, so anything that
-- does not match passes through untouched.
create function ipix_private.mcp_audience_hook(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  resource text;
begin
  select m.resource_url into resource
  from auth.oauth_clients c
  join ipix_private.mcp_oauth_clients m on m.redirect_uri = c.redirect_uris
  where c.id::text = event->'claims'->>'client_id' and c.deleted_at is null;
  if resource is null then
    return event;
  end if;
  return jsonb_set(event, '{claims,aud}', jsonb_build_array('authenticated', resource));
exception when others then
  -- A failing hook blocks every sign-in. Passing the token through only keeps the MCP tool closed.
  raise warning 'mcp_audience_hook: % (%)', sqlerrm, sqlstate;
  return event;
end $$;
revoke all on function ipix_private.mcp_audience_hook(jsonb) from public, anon, authenticated, service_role;
grant usage on schema ipix_private to supabase_auth_admin;
grant execute on function ipix_private.mcp_audience_hook(jsonb) to supabase_auth_admin;
