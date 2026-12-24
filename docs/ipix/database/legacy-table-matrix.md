# Legacy table migration matrix

Status: proposal for [IPI-1513](https://linear.app/amo100/issue/IPI-1513). It approves no SQL, migration or data copy. It extends the [business schema plan](03-Supabase-business-schema-plan.md); [IPI-1512](https://linear.app/amo100/issue/IPI-1512) evidence stays in the [migration manifest](migration-manifest.md).

**Evidence.** Table names were matched against the legacy repository's migrations. Read-only hosted catalog inspection on 2026-12-24 confirmed 115 legacy business tables and 11 matching target table names, all with RLS enabled, and all five target migrations recorded. This is catalog evidence, not column parity, policy correctness or runtime acceptance. Private project identifiers and customer data are intentionally omitted. Columns, foreign keys, functions, grants and consumers must be inspected per package before any DDL.

| Decision | Meaning |
| --- | --- |
| Schema exists | A matching table exists in iPix Open (not a claim of column parity) |
| Adapt | Reuse the business shape; write new grants and RLS; review as a new migration |
| Native | Use what OpenBot, Mastra or Supabase already provide |
| Defer | No current consumer |
| Exclude | Do not recreate |

## Schema exists (11; runtime acceptance pending)

`public.profiles`, `public.organizations`, `public.org_members`, `public.brands`, `shoot.shoots`, `shoot.shoot_plan_approvals`, `shoot.shot_list`, `shoot.shoot_deliverables`, `shoot.shot_deliverable_links`, `shoot.shot_type_references`, `shoot.shot_type_reference_media`

## Adapt, in proposed order

| Order | Package | Tables | Gate |
| --- | --- | --- | --- |
| 1 | Brand Intelligence | `brand_intake_drafts`, `brand_profile_approvals`, `brand_scores`; only with a real consumer: `brand_crawls`, `brand_crawl_results`, `processed_firecrawl_webhooks`, `brand_social_channels`, `brand_competitors`, `brand_agent_results` | Reuse [PR 47](https://github.com/amoai-tech/ipix-open/pull/47) (IPI-1518); no cross-organization draft or approval links |
| 2 | Production planner | `planner.workflows`, `planner.phases`, `planner.instances`, `planner.tasks`, `planner.dependencies`, `planner.assignments`, `planner.gate_conditions`, `planner.gate_approvals`, `planner.events` | Business schedules only, not Mastra run state |
| 3 | Assets and Cloudinary | `assets`, `cloudinary_assets`, `asset_events`, `shoot.shoot_assets`; only with a real consumer and after native reuse review: `asset_links`, `asset_variants` | Redesign the `assets` links to the old booking and image-spec tables first; Cloudinary owns the bytes |
| 4 | Campaigns and image specs | `campaigns`, `campaign_deliverables`, `platforms`, `image_type_defs`, `image_specs`, `recommendation_rules` | Specs may be pulled into package 3 if asset validation needs them |
| 5 | Talent | `talent.talent_profiles`, `talent.talent_profile_sources`, `talent.agency_talent`, `talent.talent_availability`, `talent.talent_shortlists`, `talent.talent_shortlist_items`, `talent.bookings`, `talent.booking_status_history`, `shoot.shoot_crew` | Tenant-scoped shortlists and bookings; validate availability and authorized status transitions |
| 6 | CRM | `crm_companies`, `crm_contacts`, `crm_deals`, `crm_activities` | Tenant-scoped contacts, companies and deals; deny foreign-organization links |

**Order:** preserve the existing business schema plan: Brand Intelligence, Production Planner, then Media. Campaigns remain a later package; any change to this order requires owner approval. Complete authenticated shoot persistence before expanding scope.

Only if a consumer needs them: `onboarding_sessions`, `lead_intake_drafts`, `shoot.shoot_intake_drafts`.

## Native first (candidate replacements; verify feature parity before exclusion)

| Area | Tables |
| --- | --- |
| Agent runtime | the whole legacy `mastra` schema; the installed Mastra version manages its own storage |
| Chat, logs and notifications | `ai_agent_logs`, `agent_context_snapshots`, `agent_decision_log`, `chatbot_conversations`, `chatbot_messages`, `chatbot_events`, `notifications`, `notification_reads` |
| Planner runtime | `planner.view_configs`, `planner.notification_rules`, `planner.planner_thread_claims` |
| Social connections | `instagram_connections`, `facebook_connections` (keep business publishing records only if needed) |
| Supabase-managed | `auth`, `storage`, `realtime`, `vault`, `cron`, `supabase_migrations` |

## Defer

- Commerce: `shopify_shops`, `shopify_products`, `shopify_media_links`, `amazon_connections`, `amazon_products`, `amazon_media_links`, `commerce_product_links`. The provider stays the source of truth.
- Publishing: `instagram_posts`, `facebook_posts`.
- Knowledge graph: `brand_graph_nodes`, `brand_graph_edges`.
- Events: `events`, `event_phases`, `event_schedules`, `venues`, `venue_availability`, `ticket_tiers`, `registrations`, `payments`, `event_assets`, `organizer_teams`, `organizer_team_members`, `stakeholders`, `event_stakeholders`, `sponsor_organizations`, `sponsorship_packages`, `event_sponsors`, `event_models`, `event_designers`, `fashion_show_designer_profiles`, `call_times`, `designer_availability`, `event_rehearsals`.

## Exclude or consolidate

- Old booking model: `public.shoots`, `public.shoot_items`, `public.shoot_assets`, `public.shoot_payments`. `shoot.shoots` is the one shoot model.
- `media_size_specs`, `public.supabase_migrations`.
- `fashion_brands` into `brands`; `model_agencies`, `model_profiles`, `model_availability` into talent; `tasks`, `task_assignees` into planning. Map data before any copy.

## Rules for every package

1. Use small, dependency-ordered reviewed migrations per package, in the existing [declarative workflow](../../../supabase/README.md). Never replay the legacy ledger.
2. Deny by default. Do not copy legacy grants. Test allowed and denied CRUD, grants and RPCs with two organizations, anonymous access and revoked membership through real sign-ins. Never use a shared harness token as user authorization.
3. Copy table designs, not customer records, sessions or tokens.
4. Hosted application needs a backup with a tested restore, a dry run and owner approval ([IPI-1532](https://linear.app/amo100/issue/IPI-1532)).

## Coverage and delivery gates

Before each package is Ready, record the existing Linear issue, exact source and destination symbols, native capability evidence, schema and migration paths, focused tests and stop conditions. Core shoot acceptance is separate from later production scheduling. Require authenticated A/B isolation, stale-revision denial, rejection without a shoot, retry deduplication and persistence after refresh. These are release gates, not claims of completed tests.

Unqualified table names below and above refer to the public schema, except in the Agent runtime and Supabase-managed rows, where `mastra`, `auth`, `storage`, `realtime`, `vault`, `cron` and `supabase_migrations` are schema names. Compare qualified names against a read-only catalog of the four business schemas; reject missing, unknown or duplicate classifications. The historical migration manifest covers a narrower foundation scope and is not the full 115-table inventory.

Business table classification: public 85, shoot 10, planner 12, talent 8 (115 total). Managed and runtime schemas are outside this count.

```mermaid
flowchart TD
    A[Legacy catalog] --> B[Classify business tables]
    B --> C{Native capability meets need?}
    C -->|Yes| D[Reuse native capability]
    C -->|No| E{Approved consumer?}
    E -->|No| F[Defer]
    E -->|Yes| G[Adapt schema and grants]
    G --> H[Local replay and isolation tests]
    H --> I[Owner approved hosted release]
```

```mermaid
flowchart TD
    A[Authenticated customer] --> B[OpenBot]
    B --> C[Mastra draft proposal]
    C --> D[Human reviews exact revision]
    D -->|Approve| E[Authorized server operation]
    D -->|Reject| F[Record decision, no shoot created]
    D -->|Request changes| J[Record decision and revise]
    J --> C
    D -->|Cancel| K[Record cancellation, no shoot created]
    E --> G[Validate membership and exact approved revision]
    G --> H[Idempotent Supabase save]
    H --> I[Read back and verify]
    H --> L[Retry returns same shoot]
```

Use the existing [declarative schema workflow](https://supabase.com/docs/guides/local-development/declarative-database-schemas), [RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security) and [database tests](https://supabase.com/docs/guides/database/testing). Verify grants and allowed/denied operations, not just RLS flags. Private schemas remain inaccessible directly; test their authorized RPC boundaries. No hosted changes are authorized by this matrix.
