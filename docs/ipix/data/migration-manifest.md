# IPI-1512 — First-slice database migration manifest

Status: inventory for review, not permission to execute DDL. The owner authorized this bounded handoff; general fleet rollout and hosted migration approval remain separate. Read [the business schema plan](../supa/03-Supabase-business-schema-plan.md) and [engineering rules](../engineering-rules.md).

## Evidence and provenance

[migration-manifest.json](migration-manifest.json) records the live legacy catalog (no customer records), column definitions, constraints, indexes, table and column privileges, policies, triggers, enum labels and selected function signatures, security settings and definition fingerprints. It also records the 350 exact legacy migration versions and corresponding Git blob hashes from [the pinned legacy source](https://github.com/amoai-tech/ipixai/tree/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/migrations). The version sets match; this does not prove schema equivalence. The new business database has no business tables or migration versions.

## First ten candidates — ADAPT, never replay the old ledger

| Target | Source migration (pinned legacy path under supabase/migrations) | Dependencies / required adaptation |
| --- | --- | --- |
| public.profiles | 20251129061543_create_profiles_20250127.sql; 20260614000001_plt002_profiles_rls_and_trigger.sql | auth.users; user_role; protect role and identity columns; review bootstrap trigger and error handling |
| public.organizations | 20251129062152_create_organizations_table.sql; 20260624000000_ipi16_org_layer.sql | auth.users; auto_add_org_owner; defer planner initialization |
| public.org_members | 20260624000000_ipi16_org_layer.sql; 20260624000001_ipi16_org_auto_owner.sql; 20260923173942_ipi1311_org_members_one_membership_per_user.sql | organizations, auth.users; current role/membership checks; owner decides single vs multi-org |
| public.brands | 20260614000000_ipix_platform_mvp.sql; 20260626000000_brand_intelligence_v2_foundation.sql | organizations, auth.users; brand_intake_status; preserve approved DNA column restrictions; defer embedding only after consumer review |
| shoot.shoot_plan_approvals | 20260918000000_ipi1084_shoot_plan_approval.sql | brands, auth.users, pgcrypto; immutable revision and scoped RPC grants |
| shoot.shoots | 20260622120000_shoot_core_schema.sql; 20260922090000_ipi1083_save_approved_shoot_once.sql | brands, auth.users, approvals; typed channel/status/type; same-brand approval, unique approval_id |
| shoot.shoot_deliverables | 20260622120000_shoot_core_schema.sql | shoots; positive quantity |
| shoot.shot_type_references | 20260627200000_shot_type_references.sql; 20260915120000_ipi644_shoot_reference_media.sql | immutable reference key; vetted seed rights, defer reference media |
| shoot.shot_list | 20260622120000_shoot_core_schema.sql; 20260922090000_ipi1083_save_approved_shoot_once.sql | shoots, reference catalog; channel/status types |
| shoot.shot_deliverable_links | 20260622120000_shoot_core_schema.sql | shot_list, shoot_deliverables; enforce same shoot on both links |

All 18 direct foreign keys close over these ten tables and native auth.users. The JSON is the actual legacy state, not a proposed final schema. Source paths above identify starting points; the 350-entry provenance list preserves later ALTER history for the package owner to reconcile.

## Dependencies not visible in FK metadata

| Legacy object | Actual dependency | Proposed disposition / gate |
| --- | --- | --- |
| public.trg_organizations_ensure_planner_default | planner.ensure_default_5_week_workflow | DEFER automatic initialization until IPI-1519; verify organization creation without it. Keep owner membership atomic. |
| public.block_brand_org_change | public.campaigns | ADAPT: immutable org_id after creation in first slice, pending owner approval. Do not remove ownership protection. |
| public.shoot_v2_assets_brand_guard | public.assets | ADAPT: immutable saved shoot brand, pending owner approval; revisit with media package. |
| public.get_shoot_detail(uuid) | assets, cloudinary_assets, shoot_crew, shoot_intake_drafts, ai_agent_logs | DEFER full RPC unless consumers require it; approve a narrow readback or bring forward dependencies. Do not silently change an exposed contract. |
| brands.embedding and HNSW index | vector extension and retrieval consumer | DEFER both if no first-slice retrieval consumer; no fake embedding. |
| stage/decide/save | extensions.digest, membership helpers, advisory locks, approval tables, auth.uid | ADAPT exact signatures and caller boundary, not a blind migration copy. |
| auth.users on_auth_user_created | handle_new_user -> profiles | ADAPT safe profile bootstrap; do not derive authority from editable user metadata or suppress unknown errors. |
| profile/org/brand/shoot updated_at and identity triggers | selected functions in JSON | ADAPT or explicitly justify omission; verify fixed search_path and restricted execute. |
| reference catalog | vetted legacy/reference seed | BLOCKED until rights and required keys are approved. Synthetic local reference data only. |

## Authorization, tests and handoff

Legacy public grants are broad, including anon privileges on several tables. RLS is enabled on all ten but is not proof of correct permissions. Preserve existing sensitive-column restrictions on profile/brand writes; deny anonymous and unnecessary direct table writes. Use current membership with server-verified human identity. Stage is trusted-server-only; decide/save require a real authenticated user JWT, not service_role. Preserve atomic revision/hash checks, same-brand and same-shoot relationships, exact retry readback and reject stale revisions without child writes. Do not copy generic SECURITY DEFINER grants; prefer invoker, or narrow privileged functions with explicit ACL and qualified names.

ADAPT [legacy security tests](https://github.com/amoai-tech/ipixai/tree/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/tests/security): ipi1083-save-approved-shoot.sql, ipi1083-save-approved-shoot-concurrency.sh, ipi1084-shoot-plan-approval-acl.sql, ipi1084-shoot-plan-approval-lock.sh, ipi1311-org-members-single-membership.sql. ADAPT [legacy callers](https://github.com/amoai-tech/ipixai/tree/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/lib/shoot): stage-shoot-plan-revision.ts, decide-shoot-plan-revision.ts, save-approved-shoot.ts and plan-approval.ts. No runtime legacy dependency.

- IPI-1506: local migration tools and independent empty ledger only.
- IPI-1513 coordinates the single business migration writer; IPI-1516 owns identity DDL and IPI-1517 owns shoot DDL.
- IPI-1492/1504: approve actor/membership contract before business policies. IPI-1494/1495: verify actual authorized reads and approved saves.
- Remaining gates: consumer-specific dependency closure (including product/media/specs), exact later migration reconciliation, seed rights, membership and immutable ownership decisions, current API exposure and approved reviewer handoff. STOP before domain DDL until accepted. No hosted writes.

Official references: [local schema workflow](https://supabase.com/docs/guides/local-development/declarative-database-schemas), [API security](https://supabase.com/docs/guides/api/securing-your-api), [RLS tests](https://supabase.com/docs/guides/database/postgres/testing-row-level-security). Keep OpenBot platform storage and Intelligence separate.
