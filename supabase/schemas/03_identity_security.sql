-- No client deletes of organizations or brands. Membership administration
-- permits only editor/viewer changes; the canonical owner cannot be removed.
grant select on public.profiles, public.organizations, public.org_members, public.brands to authenticated;
grant update (full_name, avatar_url, phone, company_name) on public.profiles to authenticated;
grant insert (id, name, slug, type, description, website_url, logo_url, owner_id) on public.organizations to authenticated;
grant update (name, description, website_url, logo_url) on public.organizations to authenticated;
-- Enrollment must follow a consent-based native invitation integration.
-- Until that is verified, no browser role can create membership rows.
grant update (role), delete on public.org_members to authenticated;
grant insert (id, name, org_id, user_id, brand_url), update (name, brand_url) on public.brands to authenticated;

-- Restrictive policies prevent future permissive policies bypassing the guard.
create policy "Permanent profiles" on public.profiles as restrictive for all to authenticated
using ((select ipix_private.is_permanent_user()) is true)
with check ((select ipix_private.is_permanent_user()) is true);
create policy "Permanent organizations" on public.organizations as restrictive for all to authenticated
using ((select ipix_private.is_permanent_user()) is true)
with check ((select ipix_private.is_permanent_user()) is true);
create policy "Permanent members" on public.org_members as restrictive for all to authenticated
using ((select ipix_private.is_permanent_user()) is true)
with check ((select ipix_private.is_permanent_user()) is true);
create policy "Permanent brands" on public.brands as restrictive for all to authenticated
using ((select ipix_private.is_permanent_user()) is true)
with check ((select ipix_private.is_permanent_user()) is true);

-- A token issued to an app (OpenBot sign-in, an MCP client) carries client_id.
-- Apps may read what their person may read; only the person's own session writes.
create policy "No app profile edits" on public.profiles as restrictive for update to authenticated
using ((select auth.jwt()->>'client_id') is null) with check ((select auth.jwt()->>'client_id') is null);
create policy "No app organization creates" on public.organizations as restrictive for insert to authenticated
with check ((select auth.jwt()->>'client_id') is null);
create policy "No app organization edits" on public.organizations as restrictive for update to authenticated
using ((select auth.jwt()->>'client_id') is null) with check ((select auth.jwt()->>'client_id') is null);
create policy "No app member edits" on public.org_members as restrictive for update to authenticated
using ((select auth.jwt()->>'client_id') is null) with check ((select auth.jwt()->>'client_id') is null);
create policy "No app member removals" on public.org_members as restrictive for delete to authenticated
using ((select auth.jwt()->>'client_id') is null);
create policy "No app brand creates" on public.brands as restrictive for insert to authenticated
with check ((select auth.jwt()->>'client_id') is null);
create policy "No app brand edits" on public.brands as restrictive for update to authenticated
using ((select auth.jwt()->>'client_id') is null) with check ((select auth.jwt()->>'client_id') is null);

create policy "Read own profile" on public.profiles for select to authenticated
using (id = (select auth.uid()));
create policy "Edit own profile" on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Read member organization" on public.organizations for select to authenticated
using (ipix_private.membership_role(id) is not null);
create policy "Create own organization" on public.organizations for insert to authenticated
with check (owner_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid())));
create policy "Edit owned organization" on public.organizations for update to authenticated
using (ipix_private.membership_role(id) = 'owner')
with check (ipix_private.membership_role(id) = 'owner');

create policy "Read own organization memberships" on public.org_members for select to authenticated
using (ipix_private.membership_role(org_id) is not null);
create policy "Owner edits nonowner member" on public.org_members for update to authenticated
using (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'))
with check (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'));
-- Equivalent to the original two permissive delete policies (logical OR).
-- Owners remain protected, and the restrictive permanent-user policy still applies.
create policy "Remove or leave nonowner membership" on public.org_members for delete to authenticated
using (
  role in ('editor', 'viewer')
  and (
    user_id = (select auth.uid())
    or ipix_private.membership_role(org_id) = 'owner'
  )
);

create policy "Read own organization brands" on public.brands for select to authenticated
using (ipix_private.membership_role(org_id) is not null);
create policy "Editor creates own brand" on public.brands for insert to authenticated
with check (ipix_private.membership_role(org_id) in ('owner','editor') and user_id = (select auth.uid()));
create policy "Editor updates own organization brand" on public.brands for update to authenticated
using (ipix_private.membership_role(org_id) in ('owner','editor'))
with check (ipix_private.membership_role(org_id) in ('owner','editor'));
