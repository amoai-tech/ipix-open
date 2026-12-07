-- No client deletes of organizations or brands. Membership administration
-- permits only editor/viewer changes; the canonical owner cannot be removed.
grant select on public.profiles, public.organizations, public.org_members, public.brands to authenticated;
grant update (full_name, avatar_url, phone, company_name) on public.profiles to authenticated;
grant insert (id, name, slug, type, description, website_url, logo_url, owner_id) on public.organizations to authenticated;
grant update (name, description, website_url, logo_url) on public.organizations to authenticated;
grant insert (org_id, user_id, role), update (role), delete on public.org_members to authenticated;
grant insert (id, name, org_id, user_id, brand_url), update (name, brand_url) on public.brands to authenticated;

create policy "Read own profile" on public.profiles for select to authenticated
using (id = (select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'), 'false') <> 'true');
create policy "Edit own profile" on public.profiles for update to authenticated
using (id = (select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'), 'false') <> 'true')
with check (id = (select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'), 'false') <> 'true');

create policy "Read member organization" on public.organizations for select to authenticated
using (ipix_private.membership_role(id) is not null);
create policy "Create own organization" on public.organizations for insert to authenticated
with check (owner_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid())));
create policy "Edit owned organization" on public.organizations for update to authenticated
using (ipix_private.membership_role(id) = 'owner')
with check (ipix_private.membership_role(id) = 'owner');

create policy "Read own organization memberships" on public.org_members for select to authenticated
using (ipix_private.membership_role(org_id) is not null);
create policy "Owner adds nonowner member" on public.org_members for insert to authenticated
with check (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'));
create policy "Owner edits nonowner member" on public.org_members for update to authenticated
using (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'))
with check (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'));
create policy "Owner removes nonowner member" on public.org_members for delete to authenticated
using (ipix_private.membership_role(org_id) = 'owner' and role in ('editor','viewer'));

create policy "Read own organization brands" on public.brands for select to authenticated
using (ipix_private.membership_role(org_id) is not null);
create policy "Editor creates own brand" on public.brands for insert to authenticated
with check (ipix_private.membership_role(org_id) in ('owner','editor') and user_id = (select auth.uid()));
create policy "Editor updates own organization brand" on public.brands for update to authenticated
using (ipix_private.membership_role(org_id) in ('owner','editor'))
with check (ipix_private.membership_role(org_id) in ('owner','editor'));
