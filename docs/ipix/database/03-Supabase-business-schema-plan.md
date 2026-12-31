# iPix Open — Supabase business schema implementation plan

**Status:** Architecture and scope proposal for review, not a migration or a completed dependency manifest.
**Date:** 2026-12-06.
**Goal:** A producer signs in, selects an authorized brand, requests a six-look shoot, approves the exact shot list and budget, saves once, and reopens the saved shoot. Another organization cannot access it.
**Architecture:** Native OpenBot PostgreSQL and CopilotKit Intelligence remain independent. Supabase owns fashion records and business membership; Mastra executes domain tools; Cloudinary owns media.
**Tech stack:** PostgreSQL 17, Supabase Auth/Data API/RLS, pinned CLI 3.2.0 (locally verified), OpenBot v1.2.7 recorded pin, native CopilotKit and managed Mastra.
**Tracking:** [IPI-1511](https://linear.app/amo100/issue/IPI-1511), [IPI-1512](https://linear.app/amo100/issue/IPI-1512) and [IPI-1513](https://linear.app/amo100/issue/IPI-1513).
**Baseline:** [iPix Open main 0107b56b](https://github.com/amoai-tech/ipix-open/commit/0107b56ba780017a18f3c8349eb3935f0f8b798c), [legacy 13bf2af3](https://github.com/amoai-tech/ipixai/commit/13bf2af385ebbe68a78c652daf5cffa3db95df24), [recorded OpenBot 843b8029](https://github.com/CopilotKit/OpenBot/commit/843b8029f210eee732b52f9458e4b23582111d44).
**Planning inputs:** Owner-supplied database inventory and architectural requirements reconciled with current live metadata and pinned repository sources. This self-contained plan supersedes earlier Supabase planning drafts for implementation guidance once approved; unresolved decisions below remain gates. Existing [ADR](../adr/001-migrate-ipix-into-openbot.md), [engineering rules](../engineering-rules.md) and [API/migration rules](../../api-and-migrations.md) remain authoritative. Phase 2 [PR 30](https://github.com/amoai-tech/ipix-open/pull/30) is a separate architecture proposal; config/ipix remains canonical.

**Current checkpoint (2026-12-24):** The empty-target observations below are historical. Five migrations and declarative schemas now exist in [supabase/](../../../supabase/README.md). All five were applied to the hosted project by December 24, 2026, with the 16 reference-media links imported (approval and checks recorded on IPI-1532). See [database index](README.md) for ownership and acceptance.

## 1. Historical evidence and recommendation

Build a clean business database, not a clone of the legacy application. Read-only Supabase MCP catalog queries on both projects, 2026-12-06, counted regular and partitioned tables (pg_class relkind r/p, excluding system/temp schemas).

| Schema | Legacy | New | Ownership |
| --- | ---: | ---: | --- |
| public | 85 | 0 | Select business contracts |
| shoot | 10 | 0 | Modern production |
| planner | 12 | 0 | Production tasks, not AI execution |
| talent | 8 | 0 | MVP later |
| mastra | 38 | 0 | Framework-managed, separate storage if needed |
| auth | 27 | 27 | Supabase-managed |
| storage | 10 | 10 | Supabase-managed |
| realtime | 10 | 3 | Supabase-managed, partitions vary |
| cron | 2 | 0 | Platform jobs, not copied |
| supabase_migrations | 2 | 0 | Independent migration ledgers |
| vault | 1 | 1 | Supabase-managed |
| Total | 205 | 41 | No new custom business tables |

[Legacy project](https://supabase.com/dashboard/project/nvdlhrodvevgwdsneplk/editor) and [new project](https://supabase.com/dashboard/project/zjaybqqzobhyvknzfrph/editor) both report ACTIVE_HEALTHY / PostgreSQL 17. New project has zero listed migrations and zero Edge Functions. All 115 legacy application-domain tables (public, shoot, planner, talent) and 38 Mastra tables have RLS enabled; this does not certify policies or grants. Counts include legacy application infrastructure such as public migration tracking; they are not 115 distinct valuable business features. No customer rows, Auth identities, secrets, vault contents or media were exported. New project is the intended target but nonproduction-only until its environment assignment and release gates are explicitly approved. Do not create or pay for another hosted project as part of this plan.

Graphify indexes legacy iPix, not iPix Open; direct Git and catalog evidence used. Current main has no tracked supabase tree. Existing QA and migration owners retain their scope.

## 2. Storage ownership and integration

| System | Owns | Never duplicate in business Supabase |
| --- | --- | --- |
| OpenBot native PostgreSQL | Native accounts/sessions, platform roles, grants, channels, credentials, audit, queue | Native tables, startup migrations |
| CopilotKit Intelligence | Native durable conversations, threads, memory, Learning | Chat transcripts or memory by default |
| Mastra | Native agent/tool/workflow execution and optional isolated runtime persistence | Handwritten mastra_* tables |
| Supabase Auth and business DB | Business identity, membership, approved brands, shoots, production tasks and media metadata | Native OpenBot auth/session tables |
| Cloudinary | Media storage, versions/transforms/delivery | Binary media copies by default |
| Commerce/publishing/payment providers | External catalog, orders, actual publication, payment truth | Mirror only required reference/projection, not an independent writer |

REFERENCE: [pinned OpenBot architecture](https://github.com/CopilotKit/OpenBot/blob/843b8029f210eee732b52f9458e4b23582111d44/docs/architecture.md) and [current architecture](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md). OpenBot's native DATABASE_URL remains separate; never point it at this business project. Supabase JWT verification and current business membership remain necessary even after OpenBot login. No external legacy application HTTP calls, DB links, foreign data wrappers or shared service-role impersonation.

Business workflow: signed-in producer -> OpenBot/CopilotKit -> native AG-UI/Mastra tool -> verified actor and membership -> Supabase stage revision -> native human review -> authenticated decision -> authorized atomic save -> canonical readback. Rejection, cancellation, stale revision or denied membership yields no new shoot. OpenBot governance and business approval records complement each other: only one business decision contract, with correlation to native approval evidence when supported.

## 3. P0: first ten candidate tables

These ten are a deliberately narrow **candidate** contract for a preconfigured approved brand and a text/reference-based shoot. They are not a promise that ten tables suffice for all current consumers. Inventory all dependencies and tests before finalizing. Suggested key/column contracts below are design targets; preserve existing compatible types and interfaces where possible.

| # | Table | Purpose / example | Source and required relationship |
| --- | --- | --- | --- |
| 1 | public.profiles | Producer's business profile | ADAPT; id references auth.users; safe editable columns only |
| 2 | public.organizations | Fashion company | ADAPT; owner identity, membership bootstrap |
| 3 | public.org_members | Who may work for the company | ADAPT; org_id/user_id/role; legacy unique user_id decision below |
| 4 | public.brands | Approved Brand DNA | ADAPT; org_id, approved profile/version/hash |
| 5 | shoot.shoot_plan_approvals | Exact reviewed AI draft and decision | ADAPT; brand, workflow run, revision, plan/hash, expiry, actor, decision and replay data |
| 6 | shoot.shoots | Canonical production and budget | ADAPT; brand, unique approval_id, approved revision/hash, dates/status/budget |
| 7 | shoot.shoot_deliverables | 12 commerce, 6 campaign, 6 social photos | ADAPT; shoot_id, channel, format, quantity |
| 8 | shoot.shot_type_references | Approved style/angle reference catalog | RETAIN contract and vetted seed data; ownership and read scope decided in the manifest |
| 9 | shoot.shot_list | Individual creative shot | ADAPT; shoot_id, reference_id, channel, order, notes |
| 10 | shoot.shot_deliverable_links | One shot satisfies one or more deliverables | ADAPT; composite link identity and same-shoot invariant |

The actual legacy save RPC reads approvals and brands and inserts shoots, deliverables, shots and links. Catalog FK targets within this slice are covered by the ten candidates plus managed auth.users. That is **only direct FK closure**, not complete function, trigger, enum, policy, extension, view or application closure. The legacy approval table already contains the JSON plan; do not duplicate it with shoot_intake_drafts unless the independent resumable intake journey needs it. Add that existing table if an actual required consumer or dependency demands it (then count grows to 11). For first proof use synthetic approved Brand DNA and vetted reference seeds, no live product/media research. If real product/asset reads or full Brand Intelligence are in the accepted IPI-1494/1495 slice, pull the required packages forward instead of falsely passing the ten-table demo.

**Budget evidence:** live shoot.shoots includes estimated_budget numeric, actual_cost numeric, currency text and budget_breakdown jsonb. save_approved_shoot reads budgetResult and persists estimated_budget/currency/budget_breakdown. No separate budget table needed for estimate; verify precision, nonnegative quantities, currency and breakdown totals; do not treat estimates as actual costs. Exact six-look example: 24 photos, estimated USD 2,500, approved revision 2, one saved shoot after retries.

**Membership evidence:** legacy org_members has PK (org_id,user_id) AND unique(user_id). One user can belong to one org in that legacy contract. IPI-1504/1492 and the product owner must accept the membership model before IPI-1513 writes policies; if agencies need multi-org membership, explicitly revise uniqueness, onboarding, active-org resolution and every policy/test. Never choose an arbitrary first org or trust browser orgId. Brand and org IDs are distinct.

## 4. Expand toward 27 Core candidates (not a hard cap)

| Package | Additional tables | Count | Example / gate |
| --- | --- | ---: | --- |
| Brand Intelligence | public.brand_intake_drafts, public.brand_profile_approvals, public.brand_scores | 3 | Website research -> review exact profile -> approved brands |
| Production Planner | planner.workflows, planner.phases, planner.instances, planner.tasks, planner.dependencies, planner.assignments, planner.gate_conditions, planner.gate_approvals, planner.events | 9 | Schedule casting, fitting, shoot and retouch; actual business dependencies and phase approval |
| Media | public.assets, public.cloudinary_assets, public.asset_events, shoot.shoot_assets, shoot.shot_type_reference_media | 5 | Authorize and associate final photos/reference media with shoots |

Total = 10 + 3 + 9 + 5 = 27 candidate business tables. 27 versus 115 legacy application-domain tables is approximately 77% fewer, a scope comparison, not a measured savings or final schema count. Include required dependencies only, not a table-count target. Each package has its own migration, grants, constraints and tests. Brand Intelligence requires source/provenance and approval integrity; add crawl/job/webhook records only when the adopted flow needs them. Planner tables track real production, not duplicate Mastra workflow runs or OpenBot routines. Choose one authorized reference for media, do not copy binary files into Supabase.

### Verified FK hazards and decisions

- public.assets references public.brands, legacy public.shoots via shoot_id, modern shoot.shoots via v2_shoot_id, and public.image_specs. image_specs depends on image_type_defs and platforms. Either adapt to one canonical modern shoot relationship and deliberately omit the unused spec link, or retain the three spec tables when real channel validation requires them. Never recreate the old booking model to satisfy obsolete FKs. Document old ID mapping, nullability and deletion semantics; no silent orphaning.
- shoot.shoot_crew references talent.talent_profiles; defer both to talent package unless required earlier.
- planner.instances references workflows and organizations; tasks reference instances/phases and parent tasks; dependencies link tasks. Preserve instance/phase/workflow ownership, same-instance task edges, no dependency cycles and immutable tenant ownership; do not copy ID-only FKs as security guarantees.
- brand_intake_drafts references users and brands; profile approvals reference brands and organizations. Prevent cross-org draft/decision links.
- shoot.shot_deliverable_links references shots and deliverables independently; both parents must belong to the same shoot. Enforce this in the database, not just the UI.
- Global reference catalogs should be read-only to allowed consumers and written only through reviewed seed/admin paths; private Cloudinary assets must not become public just because their metadata is readable.

## 5. MVP and advanced — defer until a consumer is ready

| Domain | Candidate tables | Decision |
| --- | --- | --- |
| Campaign and creative | public.campaigns, public.campaign_deliverables; proposed briefs, moodboards, moodboard_items, campaign_shoots | Adapt existing two; new four only after cardinality/brief ownership review |
| Talent and bookings | talent.talent_profiles, talent.talent_profile_sources, talent.talent_availability, talent.talent_shortlists, talent.talent_shortlist_items, talent.agency_talent, talent.bookings, talent.booking_status_history, shoot.shoot_crew | Adapt all nine as a bounded slice |
| CRM | public.crm_companies, crm_contacts, crm_deals, crm_activities | Adapt four; OpenBot assists follow-up |
| Commerce | public.commerce_product_links; existing shopify/amazon product projections if chosen | Provider owns catalog/orders, store minimum scoped links and sync evidence |
| Publishing and analytics | Proposed content_posts, publication_records, asset_performance, campaign_performance | Human approval and provider-confirmed outcomes; no invented metrics |
| Brand research | public.brand_social_channels, brand_competitors, brand_crawls, brand_crawl_results, brand_agent_results, processed_firecrawl_webhooks | Add only for actual retained research or verified delivery deduplication |
| Knowledge/semantic | brand_graph_nodes, brand_graph_edges, proposed asset_embeddings | Defer pgvector until actual retrieval and evaluation justify it; no blanket legacy Mastra import |
| Platform specs | platforms, image_type_defs, image_specs, recommendation_rules | Adapt on real consumer need; may become dependency of media earlier |
| Events | Legacy event/show/ticket/sponsor/venue tables | Defer entire module until approved requirements |

EXCLUDE from initial migration: public.shoots/shoot_items/shoot_assets/shoot_payments (old booking model), deprecated media_size_specs, duplicate public.supabase_migrations, legacy chatbot conversations/messages/events and runtime logs/memory/agent configuration. Consolidate legacy fashion_brands/model_profiles/model_availability into canonical brands/talent only after data mapping review. Evaluate onboarding_sessions, lead_intake_drafts, agent_decision_log, asset_variants/asset_links, notifications/notification_reads, planner.notification_rules/view_configs/planner_thread_claims and old integration connections individually: native reuse first, retain business-specific evidence only if necessary. Do not delete these from legacy. IPI-1512 still owes the complete per-object KEEP/ADAPT/MERGE/DEFER/EXCLUDE manifest (including omitted tables, policies and all consumers); this is a scope proposal, not that final manifest.

## 6. Correct the approval contract in the older plan

Live catalog and function-body inspection confirms all three public RPCs are SECURITY DEFINER, owned by postgres, with empty search_path. They do not share the same execute ACL.

| RPC and existing signature | anon | authenticated | service_role | Intended target |
| --- | --- | --- | --- | --- |
| stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) | No | No | Yes | Trusted server-only staging after verified actor/brand membership; consider narrower dedicated execution role if supported |
| decide_shoot_plan_revision(uuid,integer,text,text,text,text) | No | Yes | No | Real human actor, exact revision/hash, decision/idempotency key |
| save_approved_shoot(uuid) | No | Yes | No | Real authorized actor, exact approved revision, transactional idempotency |

The current stage function checks existence of brand and optional staged user, not proof of that user's membership on its own. Require trusted caller to bind the actual verified actor and brand, and prefer enforcing that relationship within the narrowed transaction too. Never allow arbitrary p_staged_by from the model/browser. Do not grant all three RPCs to authenticated, or decide/save to service_role. Do not blindly copy postgres ownership or grant a new owner ALL. Review least privilege and actual RLS behavior of the owner. Use SECURITY INVOKER where sufficient; when direct client writes are denied and an atomic privileged write is required, narrowly scoped SECURITY DEFINER implementation, fully qualified objects, fixed empty search_path, explicit EXECUTE revocations/grants, current membership and actor validation, and adversarial tests. A private helper may be necessary for nonrecursive membership lookup; do not ban justified helpers or expose them indiscriminately. Supabase API wrapper/exposure choice must be reviewed against actual native clients.

Actual legacy approval uniqueness is (workflow_run_id,revision), NOT (shoot_id,revision); the approval exists before the shoot. Actual shoots has UNIQUE(approval_id), NOT an index based on a nonexistent saved_at column. Preserve one save per approval and review tenant-scoped uniqueness (org/brand, workflow run, revision) if workflow IDs are not globally unique. Keep consistent lock ordering, latest-revision check, immutable plan/hash, idempotency request hash and actor-scoped decisions. Save must reject superseded/rejected/unapproved/corrupt revisions; same successful retry returns the same shoot with replayed=true, not a blanket HTTP 409. Verify expiry semantics and membership revocation during decision/save. Do not call AI/HTTP in SQL transaction. No direct insert/update/delete for approval-controlled shoots, deliverables, shot list or links through client-reachable APIs; govern any later edit path explicitly.

ADAPT exact legacy sources:
- [Approval migration](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/migrations/20260918000000_ipi1084_shoot_plan_approval.sql) — stage/decide, revision locks and validation; [service-role revoke](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/migrations/20260918000002_ipi1084_decide_revoke_service_role.sql) — preserve denial.
- [Atomic save migration](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/migrations/20260922090000_ipi1083_save_approved_shoot_once.sql) — canonical save, validation and replay; [client contract](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/lib/shoot/save-approved-shoot.ts) — preserve response semantics, adapt to verified actor transport.
- [Save SQL tests](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/tests/security/ipi1083-save-approved-shoot.sql), [concurrency runner](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/tests/security/ipi1083-save-approved-shoot-concurrency.sh), [approval ACL](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/tests/security/ipi1084-shoot-plan-approval-acl.sql), [brand permission matrix](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/tests/security/ipi1314-brand-permission-matrix.sql). Adapt tests to new schema/fixture, preserve positive and negative assertions. No direct copy of legacy migrations or credentials. Inspect all later alterations, function calls, extensions and seeds before generating final SQL.

## 7. Security and database design gates

Default deny. Keep one verified identity contract (IPI-1504/1492): validate issuer, audience, signature, expiry, user binding and current membership/role server-side. Supabase Auth user identity, OpenBot session and managed harness token are different credentials. No trust in editable user metadata, conversation/thread IDs, AI outputs, email matching, shared service tokens or client org IDs. Preserve current native API boundary. Prove authenticated direct access cannot bypass server controls. For reads, any proposed alternative server-mediated actor binding must prove its effective DB role and authorization before use. For the existing decision/save RPC contract, forward the real human's verified user-scoped Supabase JWT through a request-scoped client from the trusted server. If that credential cannot be obtained or forwarded securely, STOP; do not substitute a service-role or managed harness token or widen EXECUTE. Do not claim auth.uid()-based RLS works without actual actor proof.

- Use UUID primary keys consistent with source contracts; NOT NULL required tenant fields; FK/check/unique constraints; explicit deletion and retention rules. Composite tenant-scoped FK/unique parents or equally strong normalized invariant; no cross-tenant links, mutable ownership or cross-shoot links.
- Enable RLS in the same migration as business tables. Define effective grants and schema USAGE explicitly; no automatic broad grants to new tables. Separate API exposure from RLS. Expose only schemas/objects needed by actual consumers; older plan's public/shoot/planner exposure is a candidate, not automatic. Private helpers/internal tables stay unexposed. Views use security_invoker where appropriate.
- Minimum permission matrix: anon none for business records; authenticated own profile limited columns, own organization/brand reads, role-limited edits, no self-role elevation; approved shoot children read only via membership; stage trusted only; decision/save human only; reference reads authorized and writes reviewed. Avoid blanket service_role ALL as a proposed business access path; inspect actual effective inherited privileges and default ACLs. Supabase-managed roles may have elevated privileges; never expose them or assume RLS limits them.
- Index member lookup and FK columns, tenant/brand/status/date access patterns; avoid speculative indexes. Measure with synthetic representative data and EXPLAIN; connection pooling and statement timeouts based on actual runtime. Do not query production rows to benchmark.
- Cloudinary signing and asset ID validation server-side; verify tenant on each delivery/signature and webhook. Use provider's verified signature contract and replay controls, not a generic guessed HMAC/HTTP code.
- No Edge Function initially unless an existing consumer requires it. If needed, inspect shipped auth/SDK behavior and current provider docs, verify token/role, tenant, signature, replay and failure paths.

References — REFERENCE ONLY: [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [API grants](https://supabase.com/docs/guides/api/securing-your-api), [functions](https://supabase.com/docs/guides/database/functions), [Postgres 17 constraints](https://www.postgresql.org/docs/17/ddl-constraints.html), [Supabase pgTAP](https://supabase.com/docs/guides/local-development/testing/overview). Context7 Supabase source /supabase/supabase selected for maintained docs and pgTAP examples; adapt the membership pattern, not its example public-read policies.

## 8. Implementation sequence and deliverables

Use existing task owners; no new epics or parallel schema writer. This PR documents the approach only. Follow [development collaboration](../development.md); respect actual dependencies and existing schema write ownership. This documentation PR does not authorize inventory or schema implementation.

| Step | Existing task | Destination and result | PASS / STOP |
| --- | --- | --- | --- |
| A — parallel | [IPI-1512](https://linear.app/amo100/issue/IPI-1512) | docs/ipix/database/migration-manifest.md/json; catalog-first per-object dependency/consumer map, approved seed inventory | PASS full closure; STOP on unresolved referenced object |
| B — parallel | [IPI-1504](https://linear.app/amo100/issue/IPI-1504), [IPI-1492](https://linear.app/amo100/issue/IPI-1492) | docs/ipix/database/identity-contract.md, permission matrix; real actor forwarding proof using native runtime | PASS genuine identity and denials; STOP service token alone |
| C — parallel | [IPI-1506](https://linear.app/amo100/issue/IPI-1506) | supabase/config.toml, target guards, existing CI selector/verify job and empty independent migration ledger; tooling-only smoke tests, no business DDL, seeds or domain tests | PASS empty local replay, tracked migration path and agreed single-writer handoff; STOP mixed legacy ledger, business SQL or ambiguous target |
| D | [IPI-1513](https://linear.app/amo100/issue/IPI-1513) | sole business DDL owner after reviewed A/B/C handoff: schemas, versioned migrations, domain SQL/security tests, approved reference seeds, generated types | PASS manifest, actor contract and governance accepted before DDL; local tests; STOP missing grants, RLS or constraints |
| E | [IPI-1505](https://linear.app/amo100/issue/IPI-1505), [PR 16](https://github.com/amoai-tech/ipix-open/pull/16) | reuse approved local QA harness, adapt fixtures and prove true sessions | PASS actual API allow/deny, not only SQL role simulation |
| F | [IPI-1493](https://linear.app/amo100/issue/IPI-1493), [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1495](https://linear.app/amo100/issue/IPI-1495) | native UI and Planner integration under IPI-1493; destination subject to approved architecture/isolation decision (PR 30 and existing Mastra skill); authorized reads; trusted server-only stage; decide/save with verified human user-scoped Supabase JWT, exact revision/readback | PASS approved Planner destination and same native journey/replay; STOP pending architecture/isolation approval, missing product/asset dependency, absent human JWT or service-role decide/save |
| G | [IPI-1490](https://linear.app/amo100/issue/IPI-1490), [IPI-1496](https://linear.app/amo100/issue/IPI-1496), [IPI-1497](https://linear.app/amo100/issue/IPI-1497) | independent native DB certification, recovery and hosted pilot approval | PASS exact deployed SHA, restore and signed-in tests; STOP unapproved production writes |

IPI-1512 formally blocks IPI-1513 in live Linear; both Todo. IPI-1506 Todo. Independent read-only inventory, identity proof and tooling preparation can continue after owners agree the boundary. IPI-1506 may not write business schema or domain tests, and IPI-1513 must wait for the accepted manifest, identity contract and single-writer handoff. An empty ledger means no fabricated applied migration rows; directories/CI scaffolding only. IPI-1490 certifies separate OpenBot DB, not a prerequisite to counting legacy business tables. No schema package without its RLS/grants and tests. Do not delay security to a later milestone.

Inventory uses pg_class/pg_namespace, pg_attribute, pg_constraint, pg_index, pg_policies, pg_proc/ACL, pg_trigger, pg_depend with correct classid/refclassid joins and all object types, extension and type catalogs. SQL function-body/dynamic SQL dependencies need explicit source analysis, not pg_depend alone. Inspect actual effective roles and inherited grants (has_table_privilege/has_function_privilege), views, defaults, seed consumers and Edge entrypoints. Compare pinned migrations against live metadata; record drift, not a forced reconciliation. Use a schema-only dump only from approved isolated copy, not customer rows. Per-object manifest records source SHA/path/symbol, dependencies, consumers, decision, target object, security, seed source and test. Stop on unresolved closure.

### Decisions required before business DDL

These are proposals, not approved contracts. Record the decision in the named task and manifest before the indicated gate.

| Open decision | Owner / gate | Safe default until resolved |
| --- | --- | --- |
| Single migration writer, target and deployment ownership | IPI-1506; before IPI-1513 starts | Tooling only; no business migrations |
| Single or multiple organizations per user; actual actor and active-brand authorization | IPI-1504/1492 + product owner; before IPI-1513 policies | No arbitrary org selection or customer access |
| Reference catalog global vs tenant ownership; approved seed rights | IPI-1512/1494; before manifest acceptance | No unverified seed or broad client read |
| Draft table, channel specs, media and product dependencies | IPI-1512/1494; before each package DDL | Narrow preconfigured synthetic workflow; add required objects explicitly |
| API exposure, RPC owner/ACL, approval revision uniqueness and expiry/replay | IPI-1513/1495; after identity contract, before schema review | Deny direct writes; human JWT for decide/save; no new grant without test |
| Planner service location, storage, credential and service isolation | IPI-1489/1493/1505; approve PR 30 topology or reconcile alternative with current rules and Mastra skill before Step F/discovery/stream | Isolated nonproduction stores or verified disabled operations; no generic harness registration |
| Hosted QA/production targets, RPO/RTO and launch | IPI-1497/1506 + owner; before hosted activation | Local synthetic QA only; no hosted writes |

## 9. Migration workflow and tests (planned, not executed)

Use the installed CLI 3.2.0, confirmed with --version and declarative sync --help. Its sync is local-only and -f is an output file, not a schema package filter. Reuse Supabase native tooling before writing inventory or deployment automation. The new project's migration history starts independently; legacy 350 migration files at pinned tree are provenance, not versions to mark applied. Do not replay them wholesale. Track new migrations, SQL and generated types in git. Do not fix ignored migrations by force-adding an entire copied legacy tree.

REFERENCE: [declarative schema docs](https://supabase.com/docs/guides/local-development/declarative-database-schemas), [database migrations](https://supabase.com/docs/guides/local-development/database-migrations), [CLI workflows](https://supabase.com/docs/guides/local-development/cli-workflows), [environment management](https://supabase.com/docs/guides/deployment/managing-environments). Review CLI help and current changelog before implementing. Supabase Postgres best-practices and Superpowers planning/verification skills consulted. Current repo skill still controls production safety.

- [ ] Verify isolated local Docker target, approved fixture and exact CLI flags; fail if either hosted ref, remote DB URL, wrong issuer or shared media/memory is selected. Never reset a hosted project.
- [ ] Write failing structural/security tests and review manifest before schema SQL. Set declarative source paths in supabase/config.toml only after verifying support. Generate reviewed migration via native declarative sync --no-apply --strict-coverage with verified file/name flag; explicitly version unsupported objects and seed/DML. Never suppress coverage failures without documented ownership.
- [ ] Apply and replay migrations twice only in disposable local DB; use existing pgTAP runner for TAP suites and reviewed shell/SQL runners for legacy non-TAP/concurrency tests. Run local lint/advisors/types and verify effective privileges, replay and schema drift. Use exact help-verified local flags. No assumption that a clean diff proves live drift or that RLS enabled means policies work.
- [ ] IPI-1506 prepares the existing CI selector and verify gate with tooling-only smoke coverage; IPI-1513 adds domain replay, denied paths, generated type diff and advisor coverage after the handoff. No competing migration workflow or skipped critical checks.
- [ ] Hosted QA migration only after separate explicit approval, exact target and dry-run, recovery proof and reviewed migration owner. New hosted project is not automatically production. Define separate approved production environment before customer cutover. No direct hosted SQL editor DDL or migration repair. Legacy remains read-only for this work.
- [ ] Backup and restore into isolated instance, prove rows, schema, grants, Auth handling and media references with safe test data; RPO/RTO are proposed until approved and measured. Forward-only repair; no blind down migrations or image-only DB rollback. No credentials in logs/PR.

Review focus / required test matrix:
- Two real QA users in distinct organizations: own records allowed; cross-org table/view/RPC/REST/GraphQL (if exposed)/storage and signed media denied. Test wrong issuer, anonymous, expired, revoked membership and spoofed role.
- Direct writes to all approval-controlled tables denied; service-only stage denied to authenticated; service-role decision/save denied; actual eligible human can decide/save using the user-scoped JWT. Assert no fallback to a service credential after an RPC denial; verify the real request-scoped client and authenticated role. Validate owner/editor/viewer and privilege inheritance, not just policy text.
- Cross-org FK and cross-shoot links denied, tenant reassignment denied, no parent/dependency cycles where required. Global seed references are immutable for clients.
- Stage v1 and v2; stale hash/revision, reject/cancel/expiry, forged staged actor and unauthorized approve/save denied. Concurrent valid saves and retry return same canonical ID; malformed deliverable link rolls back entire save, no partial children. Verify exact budget/currency and shot counts/readback.
- Signed-in native OpenBot/Mastra workflow with real streaming, approval, refresh/restart, retry and Stop; test provider failure, user switching and no side effects after rejection. Distinguish local SQL proof, real auth proof and hosted proof.

## 10. Implementation corrections and remaining blockers

| Rejected assumption | Correction / decision |
| --- | --- |
| 153 app tables / 350 migrations | 115 app-domain + 38 Mastra = 153; migrations are pinned repository files, not new target ledger |
| Complete PR 24 | Already merged at inspected main; deployed version, runtime and restore still need independent proof |
| Inventory can start without ownership | Read-only inventory subject to existing queue/ownership gate; no automatic claim or duplicate task |
| Delay RLS until after schema packages | Ship policies/grants with each package; activation waits for real identity |
| Grant authenticated all three RPCs / service_role ALL | Contradicts live ACL; stage trusted only, decide/save authenticated only; narrow owner privileges |
| unique(shoot_id,revision) and saved_at predicate | Actual approval is keyed by workflow run/revision; unique approval_id on shoots; no saved_at column |
| Retry should return 409 | Same valid retry is a successful replay with same shoot ID; conflicting request rejected |
| Always expose public/shoot/planner | Decide minimum needed schemas and explicit grants with actual consumers |
| Broad new tooling and relocation of all legacy SQL | Reuse existing inventory/QA/CI and official CLI; only new tooling proven necessary, never import all old SQL |
| One org per user is universal | Actual legacy unique user_id; explicit product decision required before multi-org support |

**Completed in this review:** fresh live schema counts, RLS flags, new migration/Edge list, targeted FK graph, actual approval RPC signatures/ACL/body access patterns, key/index and budget columns, planning reconciliation and live task dependencies. No DB writes. **Not verified:** complete transitive object dependencies, row/data migration, individual RLS policies, exact target owner/grants, identity handoff, source-vs-live full drift, native runtime/restore, provider and browser integration. The proposed 10/27 scope is not approved final DDL. No implementation test or production certification claimed.

**Next:** review this document, then finish IPI-1512 dependency manifest and IPI-1506 governance while identity proof progresses. Only then implement dependency-closed Core under IPI-1513. Once approved, this plan replaces conflicting earlier working drafts as the implementation guide; the repository rules and live acceptance gates still take precedence. Do not merge or deploy automatically.
