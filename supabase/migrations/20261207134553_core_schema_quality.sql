drop policy "Member leaves own organization" on "public"."org_members";

drop policy "Owner removes nonowner member" on "public"."org_members";

create index links_shot_same_shoot_idx on shoot.shot_deliverable_links
  using btree (shot_id, shoot_id);

create index shoots_approval_brand_idx on shoot.shoots
  using btree (approval_id, brand_id);

create policy "Remove or leave nonowner membership" on "public"."org_members"
  for delete
  to "authenticated"
  using
    (((role = ANY (ARRAY['editor'::text, 'viewer'::text])) AND ((user_id = (
    select auth.uid() as uid)) or
    (ipix_private.membership_role(org_id) = 'owner'::text))));

comment on table "public"."brands" is 'Fashion brand records and approved brand profile metadata belonging to one organization.';

comment on table "public"."org_members" is 'Current organization memberships and owner, editor or viewer authorization.';

comment on table "public"."organizations" is 'Fashion brands, agencies and studios that own tenant-scoped business data.';

comment on table "public"."profiles" is 'Customer profile linked to a Supabase Auth user; professional classification is not a tenant authorization role.';

comment on table "shoot"."shoot_deliverables" is 'Required photoshoot media formats, quantities and destination channels.';

comment on table "shoot"."shoot_plan_approvals" is 'Immutable photoshoot plan revisions with exact human approval and replay evidence.';

comment on table "shoot"."shoots" is 'Canonical saved photoshoots associated with an approved plan and brand.';

comment on table "shoot"."shot_deliverable_links" is 'Same-shoot links associating individual shots with their required deliverables.';

comment on table "shoot"."shot_list" is 'Individual planned shots with creative directions and optional reference identifiers.';

comment on table "shoot"."shot_type_references" is 'Text-only photography reference catalog for the approved Planner reader.';
