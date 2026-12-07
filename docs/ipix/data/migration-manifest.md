# IPI-1512 — First-slice database migration manifest

Status: inventory for review, not permission to execute DDL. The owner authorized this bounded handoff; general fleet rollout and hosted migration approval remain separate. Read [the business schema plan](../supa/03-Supabase-business-schema-plan.md) and [engineering rules](../engineering-rules.md).

## Evidence and provenance

[migration-manifest.json](migration-manifest.json) records the live legacy catalog (no customer records), column definitions, constraints, indexes, table and column privileges, policies, triggers, enum labels and selected function signatures, security settings and definition fingerprints, and observed database owners of definer routines. It also records the 350 exact legacy migration versions and corresponding Git blob hashes from [the pinned legacy source](https://github.com/amoai-tech/ipixai/tree/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/migrations). The version sets match; this does not prove schema equivalence. Read-only Supabase MCP list_tables (public, shoot, planner, talent) and list_migrations on 2026-12-07 UTC returned zero business tables and zero migration versions; see targetBaseline in JSON. This is a point-in-time observation, not live CI. Function definition fingerprints are SHA-256 for change detection, not signatures; trigger firing modes and policy permissiveness are actual catalog values. The JSON is a reviewed snapshot, not a live export dependency.

## First ten candidates — ADAPT, never replay the old ledger

| Target | Source migration (pinned legacy path under supabase/migrations) | Dependencies / required adaptation |
| --- | --- | --- |
| public.profiles | 20251129061543_create_profiles_20250127.sql; 20260614000001_plt002_profiles_rls_and_trigger.sql; 20260907000000_ipi1162_sb_mig_003_slice4a_reconciliation.sql; 20261110113223_ipi1433_block_client_profile_role_writes.sql | auth.users; user_role; protect role and identity columns; review bootstrap trigger and error handling |
| public.organizations | 20251129062152_create_organizations_table.sql; 20260624000000_ipi16_org_layer.sql | auth.users; profiles.role/user_role admin policy; uuid-ossp in extensions (or adapt to built-in gen_random_uuid); auto_add_org_owner; defer planner initialization |
| public.org_members | 20260624000000_ipi16_org_layer.sql; 20260624000001_ipi16_org_auto_owner.sql; 20260923173942_ipi1311_org_members_one_membership_per_user.sql | organizations, auth.users; current role/membership checks; owner decides single vs multi-org |
| public.brands | 20260614000000_ipix_platform_mvp.sql; 20260626000000_brand_intelligence_v2_foundation.sql; 20260909000000_ipi1093_brand_intel_approve_contract.sql; 20260911000000_ipi1093_brand_db_write_boundary.sql; 20261110153417_ipi1314_limit_brand_insert_and_update_to_owner_editor.sql | organizations, auth.users; brand_intake_status; preserve approved DNA column restrictions; defer embedding only after consumer review |
| shoot.shoot_plan_approvals | 20260918000000_ipi1084_shoot_plan_approval.sql; 20260918000001_ipi1084_plan_approval_service_read.sql; 20260918000002_ipi1084_decide_revoke_service_role.sql | brands, auth.users, pgcrypto; immutable revision and scoped RPC grants |
| shoot.shoots | 20260622120000_shoot_core_schema.sql; 20260922090000_ipi1083_save_approved_shoot_once.sql | brands, auth.users, approvals; typed channel/status/type; same-brand approval, unique approval_id |
| shoot.shoot_deliverables | 20260622120000_shoot_core_schema.sql | shoots; positive quantity |
| shoot.shot_type_references | 20260627200000_shot_type_references.sql; 20260915120000_ipi644_shoot_reference_media.sql | immutable reference key; vetted seed rights, defer reference media |
| shoot.shot_list | 20260622120000_shoot_core_schema.sql; 20260922090000_ipi1083_save_approved_shoot_once.sql | shoots, reference catalog; channel/status types |
| shoot.shot_deliverable_links | 20260622120000_shoot_core_schema.sql | shot_list, shoot_deliverables; enforce same shoot on both links |

All 18 direct foreign keys close over these ten tables and native auth.users. The JSON is the actual legacy state, not a proposed final schema. Source paths above identify starting points; the 350-entry provenance list preserves later ALTER history for the package owner to reconcile.

## Dependencies not visible in FK metadata

| Legacy object | Actual dependency | Proposed disposition / gate |
| --- | --- | --- |
| organizations INSERT/UPDATE/DELETE policies | profiles.role = admin, user_role | ADAPT: omit global admin bypass from first slice unless separately approved and audited; require current owner/member authorization. Test ordinary and admin-labeled foreign user denial. |
| public.trg_organizations_ensure_planner_default | planner.ensure_default_5_week_workflow | DEFER automatic initialization until IPI-1519; verify organization creation without it. Keep owner membership atomic. |
| public.block_brand_org_change | public.campaigns | ADAPT: immutable org_id after creation in first slice, pending owner approval. Do not remove ownership protection. |
| public.shoot_v2_assets_brand_guard | public.assets | ADAPT: immutable saved shoot brand, pending owner approval; revisit with media package. |
| public.get_shoot_detail(uuid) | assets, cloudinary_assets, shoot_crew, shoot_intake_drafts, ai_agent_logs | DEFER full RPC unless consumers require it; approve a narrow readback or bring forward dependencies. Do not silently change an exposed contract. |
| brands.embedding and HNSW index | vector extension and retrieval consumer | DEFER both if no first-slice retrieval consumer; no fake embedding. |
| public.get_shoot_plan_approval(uuid) | approvals, brands, auth.uid, is_org_member, extensions.digest | ADAPT authenticated operator read; foreign, anon and service-only callers denied; preserve exact revision/hash readback. |
| public.get_shoot_plan_approval_proof(uuid) | approvals, extensions.digest | ADAPT separate service-only bounded proof (10 fields including ok; no plan, actor, note or thread); never decision or save authority. |
| stage/decide/save | extensions.digest, membership helpers, advisory locks, approval tables, auth.uid | ADAPT exact signatures and caller boundary, not a blind migration copy. |
| auth.users on_auth_user_created | handle_new_user -> profiles | ADAPT safe profile bootstrap; do not derive authority from editable user metadata or suppress unknown errors. |
| profile/org/brand/shoot updated_at and identity triggers | selected functions in JSON | ADAPT or explicitly justify omission; verify fixed search_path and restricted execute. |
| reference catalog | vetted legacy/reference seed | BLOCKED until rights and required keys are approved. Synthetic local reference data only. |

## Per-object source and test mapping

See [object-map.json](object-map.json) for table, constraint, policy, trigger, function, enum and extension mapping, including pinned source search candidates, consumers, disposition and required tests. The map includes 291 records and inherits common table context for individual columns, constraints and indexes. Four live constraints remain without an exact historical source: organizations_name_check, organizations_slug_check, organizations_type_check, and profiles_onboarding_status_check. Preserve their observed definitions, reconcile their provenance and obtain acceptance; the original organization CREATE and profile onboarding ALTER do not establish these checks. Candidate matches are not a claim of complete historical ALTER replay. Review unresolved entries and exact source/symbol history before accepting closure; do not mark the handoff approved merely because the manifest exists.

## Routine source review and first-slice journey

The object map now records qualified definition and ACL/ALTER statement locations for the selected routines, including later membership-helper EXECUTE changes (20260730220000_ipi809_revoke_org_function_execute.sql) and the explicit service-role revoke on decide_shoot_plan_revision (20260918000002_ipi1084_decide_revoke_service_role.sql). These locations and the live bodies narrow the review; they are not a claim of full historical replay. Unqualified references are flagged separately. PostgreSQL does not track every dependency inside string-defined function bodies ([PostgreSQL 17 dependency tracking](https://www.postgresql.org/docs/17/ddl-depend.html)); retain body/caller review and do not treat pg_depend alone as closure.

| Customer step | Required boundary | Owning implementation proof |
| --- | --- | --- |
| Sign in and choose a brand | Verified human identity, current membership, no browser/model authority | IPI-1492/1504/1516: two genuine tenant sessions; foreign, revoked and anonymous denial |
| Ask Planner for a six-look shoot | Mastra proposes; OpenBot/CopilotKit presents; trusted server stages only after current membership | IPI-1493/1494/1495/1517: stream and stage exact draft, not a saved shoot |
| Review/edit and decide | Authenticated operator read and decision, exact current revision/hash, separate bounded service proof | IPI-1495/1517: approved/rejected/stale and cross-tenant cases; no AI self-approval |
| Save approved shoot once | Server validates human authority at execution, atomic business transaction | IPI-1517/1529: same-shoot links, duplicate/concurrent retry, durable readback after restart |

Use the existing [Mastra workflow](https://mastra.ai/docs/workflows/overview) and [CopilotKit Mastra integration](https://docs.copilotkit.ai/mastra) as reference for human-in-the-loop transport, not as authorization. No new runtime, schema or approval API is implemented here. Existing legacy ACL and save tests are adaptation inputs, not executed target tests. Four live-only constraints, full historical ALTER reconciliation and target owner decisions still require acceptance.

## Authorization, tests and handoff

Legacy public grants are broad, including anon privileges on several tables. RLS is enabled on all ten but is not proof of correct permissions. Preserve existing sensitive-column restrictions on profile/brand writes; explicitly deny direct changes to organizations.id, owner_id and plan, and org_members.org_id, user_id and role except through an approved, server-validated membership/ownership operation. Deny anonymous and unnecessary direct table writes, including TRUNCATE, REFERENCES and TRIGGER. Do not permit plan escalation or owner reassignment through generic table updates. Test protected columns for both INSERT and UPDATE as applicable, current member/owner checks and foreign tenant denial. Use current membership with server-verified human identity. Stage is trusted-server-only; decide/save require a real authenticated user JWT, not service_role. Preserve atomic revision/hash checks, same-brand and same-shoot relationships, exact retry readback and reject stale revisions without child writes. Do not copy generic SECURITY DEFINER grants; prefer invoker, or narrow privileged functions with explicit ACL and qualified names. All 14 inventoried definer routines have observed legacy owner postgres (non-superuser, BYPASSRLS) on 2026-12-07 UTC. Target owner privileges and RLS assessment remain pending; database ownership is distinct from the work-item owner. The operator and service proof reads are separately mapped to the pinned service-read migration and ACL test. If replaced, adapt that test to prove both distinct caller/read contracts, including bounded proof and denied cross-tenant/operator/service paths.

ADAPT [legacy security tests](https://github.com/amoai-tech/ipixai/tree/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/tests/security): ipi1083-save-approved-shoot.sql, ipi1083-save-approved-shoot-concurrency.sh, ipi1084-shoot-plan-approval-acl.sql, ipi1084-shoot-plan-approval-lock.sh, ipi1311-org-members-single-membership.sql. ADAPT [legacy callers](https://github.com/amoai-tech/ipixai/tree/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/lib/shoot): stage-shoot-plan-revision.ts, decide-shoot-plan-revision.ts, save-approved-shoot.ts, and plan-approval.ts. No runtime legacy dependency.

- IPI-1506: local migration tools and independent empty ledger only.
- IPI-1513 coordinates the single business migration writer; IPI-1516 owns identity DDL and IPI-1517 owns shoot DDL.
- IPI-1492/1504: approve actor/membership contract before business policies. IPI-1494/1495: verify actual authorized reads and approved saves.
- Remaining gates: consumer-specific dependency closure (including product/media/specs), exact later migration reconciliation, seed rights, membership and immutable ownership decisions, current API exposure and approved reviewer handoff. STOP before domain DDL until accepted. No hosted writes.

## SQL implementation guardrails — for the owning DDL PRs, not this inventory

Follow the [Supabase AI prompts](https://supabase.com/docs/guides/ai-tools/ai-prompts/) for SQL style, declarative schemas, migrations and functions. Prefer lowercase keywords, schema-qualified snake_case names, explicit types, comments and timestamptz for event instants. Keep compatible UUID/auth foreign keys, existing composite membership keys and the shoot schema rather than mechanically converting everything to bigint identity or public tables. Do not rewrite observed catalog definitions or previously applied migrations for style.

The merged local config already enables pg-delta and disables automatic API exposure. In the approved isolated local environment, declare tracked objects under supabase/schemas, generate with the installed CLI 3.2.0 using `supabase db schema declarative sync -f <name> --no-apply --strict-coverage`, review the generated SQL before local application, and document versioned exceptions for DML, unsupported object kinds and managed-schema customizations. Do not use unguarded db reset (known wildcard-bind regression), direct hosted schema edits, or fabricate legacy ledger entries. For deployed changes use reviewed forward migrations; destructive changes require recovery proof and approval.

Use security invoker by default. For any necessary definer, justify the privilege boundary, use an empty search_path and qualified relations, restrict EXECUTE including PUBLIC and direct grants, verify the actual owner and explicit current membership checks. A legacy owner with BYPASSRLS does not provide tenant isolation. Use STABLE/IMMUTABLE only when the actual behavior permits it; writes and locking routines remain VOLATILE. Define explicit grants and RLS in the same package; deny unneeded operations rather than adding permissive policies. Test two tenants, wrong roles, stale approval, retries and durable readback; validate actual generated migration replay and types. These are target requirements, not certification of the legacy schema or approval to execute DDL.

Official references: [local schema workflow](https://supabase.com/docs/guides/local-development/declarative-database-schemas), [API security](https://supabase.com/docs/guides/api/securing-your-api), [RLS tests](https://supabase.com/docs/guides/database/postgres/testing-row-level-security). Keep OpenBot platform storage and Intelligence separate.
