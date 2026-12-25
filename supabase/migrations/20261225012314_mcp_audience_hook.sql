set local check_function_bodies = off;

create table "ipix_private"."mcp_oauth_clients" (
  "redirect_uri" text not null,
  "resource_url" text not null,
  constraint "mcp_oauth_clients_pkey" primary key (redirect_uri)
);

alter table "ipix_private"."mcp_oauth_clients"
  enable row level security;

create or replace function ipix_private.mcp_audience_hook (
  event jsonb
)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path to ''
  AS $function$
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
end $function$;

revoke all on function "ipix_private"."mcp_audience_hook"(jsonb) from public;

grant execute
  on function "ipix_private"."mcp_audience_hook"(jsonb)
  to "supabase_auth_admin";

revoke all on schema "ipix_private" from "supabase_auth_admin";

grant usage on schema "ipix_private" to "supabase_auth_admin";
