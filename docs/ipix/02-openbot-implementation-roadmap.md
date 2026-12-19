# 02 — iPix OpenBot implementation roadmap: Core → MVP → Advanced

**Status:** Proposed product/reuse roadmap for review. Does not change ADR, Linear dependencies, task ownership, service topology or production authorization.
**Owner:** [IPI-1489](https://linear.app/amo100/issue/IPI-1489); [IPI-1488 epic](https://linear.app/amo100/issue/IPI-1488). Read [01 feature catalog](01-openbot-feature-catalog.md), [Phase 2 plan](phase-2-upgradeable-architecture.md) and [03 Supabase schema plan](supa/03-Supabase-business-schema-plan.md). The first journey remains six-look shoot planning, not all dashboards.

## 0. Current execution overlay — 2026-12-19

This section supersedes older release recommendations below, not the ADR or Linear dependencies. Main inspected: [b5c87f2](https://github.com/amoai-tech/ipix-open/commit/b5c87f2af91599ef1983a9f2190b30d0b70c0b6d). The runtime manifest pins v1.2.25 ([source](https://github.com/CopilotKit/OpenBot/tree/e0fd8e72519c9cd28cda3f15e1651a509e409dc2)), managed Mastra 1.82.0 / CLI 1.38.0; private Planner declares 1.89.0 / CLI 1.43.0 and AG-UI Mastra 2.1.0. Latest release [v1.3.0](https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.0) is a candidate, not deployed proof. No upgrade is required by this document.

IPI-1488 is In Review. PRs [60](https://github.com/amoai-tech/ipix-open/pull/60), [61](https://github.com/amoai-tech/ipix-open/pull/61), [62](https://github.com/amoai-tech/ipix-open/pull/62), [63](https://github.com/amoai-tech/ipix-open/pull/63) are open drafts at inspection; coordinate overlapping NVIDIA QA rather than create another harness. PR60 owns the detailed security plan. The private Planner default authorizer denies execution; synthetic tests do not establish customer identity. Hosted database, deployment and browser acceptance were not freshly checked for this documentation change. Use [14 delivery tracker](14-roadmap-v2.md) and live Linear for status; no aggregate completion percentage without acceptance evidence.

### Native building blocks: configure once, reuse across modules

Use the [feature catalog](01-openbot-feature-catalog.md) for the full historical inventory. The following is the execution mapping, not a claim that every feature is enabled. Native setup references: [architecture](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/architecture.md), [configuration](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/configuration.md), [development](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/development.md), [deployment](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/deployment.md).

| Phase / owner | Native block and destination | Fashion use / proof |
| --- | --- | --- |
| Core / IPI-1491 | CONFIGURE config/ipix/agents.yaml, channels.yaml, brand.yaml | Stable Production Assistant and Brand Knowledge; verify roster after restart |
| Core / IPI-1504,1492 | ADAPT native embedded identity and MCP; existing Supabase identity tests | Brand A/B access, revoked member denied; shared key is not actor |
| Core / IPI-1552,1493 | ADAPT agent-mastra/src/mastra/index.ts into existing services/ipix-planner/src/mastra/index.ts; preserve createPlanner and PlannerGrant | Authorized native gateway, actual model/tool continuation, Stop; no second agent or permissive fixture in deployment |
| Core / IPI-1508 | REUSE app/src/lib/copilot/provider.tsx, a2ui.ts (OPENBOT_UI), gallery-registry.ts | Budget and shot list from validated tool output; mobile, invalid component and refresh proof |
| Core / IPI-1551,1495 | ADAPT app/src/lib/copilot/approval-tools.tsx; domain RPC in supabase/schemas/05_shoot_functions.sql and security in 06_shoot_security.sql | Review exact revision; reject, stale, duplicate and revoked retries tested |
| Core / IPI-1496 | REUSE native conversations, Stop, activity and recovery | Reload and restart without losing approved records; no duplicate memory store |
| MVP / IPI-1510,1544 | CONFIGURE config/ipix/skills.yaml, knowledge.yaml, catalog/ | Research and approved brand documents; consent, grants, evidence, missing-source behavior |
| Core / IPI-1541 | REUSE native Chief of Staff specialist delegation | Authorized specialist handoff, bounded execution and no cross-tenant access |
| Core / IPI-1509 | REUSE native shell and contextual dashboard | One secure shoot dashboard slice before pilot certification; responsive and accessible |
| MVP / IPI-1509,1508 (extension only) | REUSE native canvas, artifacts and gallery subject to supported storage/origin | Campaign brief and moodboard; authorized versions and accessibility |
| MVP / IPI-1545,1546 | CONFIGURE native routines and Bots | Weekly trend brief, shoot reminder; verify owner, cost cap and disable |
| Advanced / IPI-1547 | CONFIGURE governed computer/browser only when API unavailable | Supplier research; isolate execution, human takeover, no shared customer secrets |
| Advanced / IPI-1527 | ADAPT reviewed learning and pgvector only after retrieval evaluation | Similar references; tenant-filtered retrieval, citations and human review |
| Advanced / IPI-1524–1526 | ADAPT approved commerce, publication and analytics providers | Verified receipts and metrics; Stripe/WhatsApp only after scope and consent |

OpenMuse and OpenDot: availability and entitlement not established; research only, no dependency. Skills are instructions, not permission grants. Native operational storage is separate from fashion business data. Cloudinary remains media truth; native artifacts need their supported storage and origin.

### Exact example reuse

| Source (pinned) | Mode / destination | Change and acceptance |
| --- | --- | --- |
| [Fintech expense-review.yaml](https://github.com/amoai-tech/ipix-open/blob/b5c87f2af91599ef1983a9f2190b30d0b70c0b6d/examples/fintech/catalog/expense-review.yaml) | ADAPT role_description/system_prompt into existing config/ipix/agents.yaml under IPI-1493; reuse config/ipix/skills.yaml for skill instructions and tool references, with separate explicit tool grants | Cite real rates and policy; report missing values; never approve expenses. Do not copy finance Bot ID or pretend the example contains a calculation engine. Test unknown rates and rejected approval. |
| [BI template evaluation README](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/README.md), [score.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/score.ts) | ADAPT evaluation pattern under IPI-1508/1526; existing native catalog and UI tests | KPI, Chart, Table, SourceNote; every figure grounded in data, follow-up updates same surface, no fake chart on empty result. Verify installed catalog first; do not copy RevOps fixture or Python stock agent. |
| [BI capture.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/capture.ts), [harness.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/harness.ts) | REFERENCE ONLY for IPI-1508/1538 | Capture real catalog/guidance and correlate tool results; use existing CopilotKit middleware, no duplicate renderer or transport. |
| [Native Mastra harness](https://github.com/CopilotKit/OpenBot/tree/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/agent-mastra), [framework contract](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/agent-frameworks.md) | ADAPT existing private Planner index.ts and index.test.ts | Verify installed assertion/route contract, guidance once per model call, cancellation and exact structured result. Never copy shared process credentials as customer authority. |
| [Existing composeShootPlan](https://github.com/amoai-tech/ipix-open/blob/b5c87f2af91599ef1983a9f2190b30d0b70c0b6d/services/ipix-planner/src/compose-shoot-plan.ts) | REUSE deterministic logic; extend existing tests only for verified gaps | Six looks, 24 photos and 3 videos requested; actual quantities and cost from tool, explicit gaps; no fabricated coverage. |

### Release candidate v1.3.0 — prioritize fixes, not feature churn

Source: [release notes](https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.0), [tag commit](https://github.com/CopilotKit/OpenBot/tree/7165e4020aebaf0b17558483e682bba416cb10b2).

| Upstream change | iPix value / owner | Gate |
| --- | --- | --- |
| Organization-scoped Needs you, tasks and notices | Core isolation / IPI-1497 | Test native organization switch; RLS alone is insufficient |
| allowedDecisions on approvals | Core review / IPI-1495 | Verify exact installed API; still validate domain revision |
| Provider mid-stream recovery and parallel tool arguments | Core reliability / IPI-1496 | Verify no duplicated tool or write; connected Mastra separately |
| parts-not-loaded AG-UI event | Core diagnostics / IPI-1538 | Verify actual UI consumer and missing-tool behavior |
| Chief of Staff links, approvals and check-ins | Core delegation / IPI-1541; MVP routines / IPI-1545 | Verify native routing and cost limits; candidate features are not Core upgrade prerequisites |
| Bounded busy-conversation retry and context cleanup | Operations / IPI-1490 | Migration 0320, recovery, load and retention proof |
| Reasoning object storage and version deletion permission | Conditional operations | Verify storage configuration, lifecycle and least privilege; no bucket change here |

Do not upgrade as part of roadmap work. Review the full release and signed manifest under the existing release process.

### Execution gates and next actions

| Order | Existing task | Outcome / next action | Evidence state |
| --- | --- | --- | --- |
| 1 | IPI-1549,1489,1490 | Accept runtime and architecture; collect existing evidence | Pin verified; live acceptance not refreshed |
| 2 | IPI-1505,1504 | Collect existing QA results; verify native identity mapping | Customer proof outstanding |
| 3 | IPI-1491,1492 | Native workspace and authorized reads | Integration outstanding |
| 4 | IPI-1514,1552,1542 | Reconcile PR61/62/63; finish isolated gateway/tool QA and private connectivity | Draft PRs; no new live test |
| 5 | IPI-1493,1494 | Planner connection and authorized fashion references | Compute exists; integrated proof outstanding |
| 6 | IPI-1541,1508,1551 | Secure native specialist delegation, native UI and actor-bound replay | Prepare independently; prove before save |
| 7 | IPI-1495,1509,1496,1497 | Exact approval, Core dashboard slice, recovery, then isolated customer pilot certification | Not certified |
| 8 | IPI-1518,1521 | MVP brand, campaign and brief; extend accepted shared dashboard | Follow accepted Core dependencies |
| 9 | IPI-1520,1522,1523 | Assets, casting and CRM as approved | Separate domain acceptance |
| 10 | IPI-1524–1528 | Advanced commerce, publishing, analytics and learning | Deferred until relevant MVP gates |

This is a proposed sequence, not a replacement for formal Linear dependencies. IPI-1550 standalone upgrade is separate. Identity and isolated gateway QA may proceed in parallel; customer data stays denied until both pass. For each task use its existing worktree, pinned Bun, focused tests, exact SHA, CI and PASS/FAIL/BLOCKED/NOT VERIFIED evidence. Do not estimate completion from PR counts.

```mermaid
flowchart LR
 A[Native OpenBot workspace] --> B[Verified actor and membership]
 B --> C[Private Mastra Planner]
 C --> D[Authorized Supabase reads]
 C --> E[Native AG-UI draft]
 E --> F{Human reviews exact revision}
 F -->|Reject| G[No final write]
 F -->|Approve| H[Server revalidates actor and revision]
 H --> I[Idempotent domain transaction]
 I --> J[Durable readback]
 J --> K[MVP campaign and assets]
 K --> L[Advanced provider integrations]
```

Target journey, not current live proof. Native OpenBot owns conversations and approval UI; Supabase owns domain records; Cloudinary owns media. No public shared-computer SaaS until separate isolation and entitlement gates pass.

## 1. Product outcome and faster approach

Keep OpenBot as the AI workplace. Use CopilotKit for native UI, Mastra for specialist fashion computation, Supabase for approved fashion facts and membership, Cloudinary for authorized media, and Railway for runtime. Postiz is the proposed publishing provider under IPI-1525/195, subject to approved scope and verified provider contract. The legacy iPix code is a migration source only. Never duplicate generic auth, chat, approvals, agent transport, memory, scheduler, document editor, media delivery or business writes.

Build one vertical slice: **sign in → choose brand → research authorized evidence → draft six looks, 24 images and budget → edit → approve exact revision → save once → read back after restart**. All quantities/prices in this document are illustrative until real data returns. The six looks and 24 photos are requested deliverables, not a claim that the current Planner produces them.

| Layer | Owns | Does not own |
| --- | --- | --- |
| OpenBot / CopilotKit / AG-UI | Native Bot profile, conversation, approved tool access, UI, progress, approvals, routines, activity | Canonical brand or shoot data |
| Private Mastra | Specialist planning, tool composition, workflow state where needed | Tenant identity from model output, another chatbot, autonomous write authority |
| Supabase Auth + Postgres | Verified actor, membership, exact approved revision, domain records, RLS and atomic transaction | Native OpenBot operational database or conversation engine |
| Cloudinary / provider | Authorized asset version, delivery transforms and external commerce/publication truth | Generic artifact editor, fabricated analytics |
| Railway / GitHub / Linear | Deployment, CI, review, requirements | Human consent by implication of green CI |

## 2. Core — first secure pilot (P0)

Read the [current Linear view](https://linear.app/amo100/view/ipix-open-e511a4531c9d) before each step. Existing in-flight PRs take precedence; do not create duplicates. This order is a proposal, not a change to the tracker. C3 inventory/tooling and C4 identity-contract proof may proceed in parallel within approved scope. Accept the manifest, identity contract and single-writer handoff before C3 business DDL; complete C4 business-data isolation tests against the resulting local schema.

| Step / owner | Outcome and exact reuse destination | Official reference / mode | PASS / STOP |
| --- | --- | --- | --- |
| C1 — [IPI-1490](https://linear.app/amo100/issue/IPI-1490), [IPI-1497](https://linear.app/amo100/issue/IPI-1497), [IPI-1514](https://linear.app/amo100/issue/IPI-1514) | Approve a safe target release; existing Dockerfile.railway, release-policy.json, .openbot-upstream.json, upstream scripts and Renovate; preserve config/ipix and existing pins until candidate approved | ADAPT [upstream integration](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/upstream-upgrades.md) and [deployment](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/deployment.md); no second updater | PASS exact signed source/image, CI, credential scope, protected publication, explicit deployment approval, licensed isolated backup/restore, health/release identity. STOP if any missing; keep flags off. |
| C2 — [IPI-1491](https://linear.app/amo100/issue/IPI-1491), [IPI-1509](https://linear.app/amo100/issue/IPI-1509) | Load existing Production Assistant and Brand Knowledge in config/ipix/agents.yaml, channels.yaml, skills.yaml and knowledge.yaml; native shell; preserve IDs and history | ADAPT [tenant package](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/configuration.md#tenant-package) and [Bots](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/coworkers.md); no examples/ production move | PASS correct branding, two stable Bots after restart, no duplicate seed/grant. STOP on seed drift or wrong volume. |
| C3 — [IPI-1512](https://linear.app/amo100/issue/IPI-1512), [IPI-1506](https://linear.app/amo100/issue/IPI-1506), [IPI-1513](https://linear.app/amo100/issue/IPI-1513), [IPI-1529](https://linear.app/amo100/issue/IPI-1529), [IPI-1516](https://linear.app/amo100/issue/IPI-1516), [IPI-1517](https://linear.app/amo100/issue/IPI-1517) | Review dependency closure and one migration owner; inventory/tooling can proceed in parallel with C4 identity proof. Defer business DDL and business-schema migration until the 03 schema plan's manifest, IPI-1504/1492 identity contract and single-writer handoff are accepted; first 10 tables are candidates, not a fixed cap | ADAPT [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and [CLI workflows](https://supabase.com/docs/guides/local-development/cli-workflows); no duplicate native OpenBot tables or blind legacy replay | PASS constraints, grants, RLS, RPC, local migration and two tenant fixtures; STOP on missing accepted identity contract or unclear owner/schema/ACL. |
| C4 — [IPI-1504](https://linear.app/amo100/issue/IPI-1504), [IPI-1492](https://linear.app/amo100/issue/IPI-1492), [IPI-1505](https://linear.app/amo100/issue/IPI-1505) | Evaluate native embedded sign-in in v1.2.8 and MCP host-token in v1.2.9 (details below); prove the actor contract before C3 business DDL, then verify business-data isolation on the resulting local schema. Existing auth/client and approved private identity boundary; no arbitrary service-token actor | ADAPT [configuration](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/configuration.md#embedded-sign-in), [v1.2.9 release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.9); preserve ADR and resource-bound MCP contract | PASS real account A/B, direct cross-org denial, stale/revoked identity denial, scoped read-only brand list; STOP if native flow cannot meet security/entitlement. |
| C5 — [IPI-1493](https://linear.app/amo100/issue/IPI-1493), [IPI-1494](https://linear.app/amo100/issue/IPI-1494) | Reuse PR #17 compute once; private native Mastra registration under approved destination, generic agent-mastra remains reference only until topology reconciled; typed authorized brand/reference readers for the narrow synthetic pilot; live product/media readers only after approved dependency expansion (including required commerce/media packages) | ADAPT [Mastra integration](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/agent-frameworks.md#mastra) and [per-run guidance](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md#per-run-guidance); do not copy service credentials or new transport | PASS exact agent roster, role/tool guidance once on every run including tool continuation, six requested looks or explicit missing inputs, no fake availability, isolated memory. Synthetic pilot proof does not pass live IPI-1494/1495 product/media acceptance; if required by accepted scope, expand C3 before testing those reads. STOP on topology/identity/adapter or required dependency uncertainty. |
| C6 — [IPI-1508](https://linear.app/amo100/issue/IPI-1508), [IPI-1454](https://linear.app/amo100/issue/IPI-1454), [IPI-1495](https://linear.app/amo100/issue/IPI-1495) | Reuse native provider, OPENBOT_UI and gallery in app/src/lib/copilot; exact draft review, one server transaction on authorized revision | ADAPT [app guidelines](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/app-guidelines.md), [approvals](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/approvals.md); native UI is not authorization | PASS editable six-look draft, reject=0 writes, stale or concurrent edit denied, approve/retry=1 canonical shoot and children, read-back; STOP on stale revision, missing permission or partial save. |
| C7 — [IPI-1496](https://linear.app/amo100/issue/IPI-1496), [IPI-1497](https://linear.app/amo100/issue/IPI-1497) | Verify native conversation.tsx, channel-chat.tsx, persisted state, Stop and restart; authenticated isolated browser journey then separate production approval | ADAPT [v1.2.12 release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.12), [deployment](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/deployment.md); no custom replay without evidence | PASS refresh/restart, network interruption, rejected/retried approval, two identities, backup restore, exact deployed fork SHA and signed release; STOP if runtime fails or /release cannot prove identity. |

### Identity and tools — evaluate the native seam first

Candidate configuration from official v1.2.12 docs: OPENBOT_EMBED_ISSUER, OPENBOT_EMBED_JWKS_URL, OPENBOT_EMBED_AUDIENCE, OPENBOT_EMBED_ORIGINS and configureEmbed. Embedded sign-in trades a short-lived signed host assertion for an OpenBot session. For host-user MCP the candidate release additionally documents OPENBOT_EMBED_HOST_TOKEN_KEY (private P-256 JWK), OPENBOT_EMBED_HOST_TOKEN_ENDPOINTS and the per-app hostToken setting. These are **candidate names**, not instructions to set live secrets or proof that Supabase can directly issue the required assertion. Review issuer, audience, signature, expiry, replay, organization/account mapping, token endpoint allowlist and current membership. Host-token exchange applies to supported MCP apps, not automatically to direct remote Mastra requests. Use existing server identity/authorization paths; if an adapter is needed, seek a reconciled ADR first. No browser orgId, model message or shared harness token authorizes business data.

The official Mastra guide specifies @ag-ui/mastra 2.1.0+ guidance processor/authority/capability registration and a different older-adapter fallback. Inspect the actual lockfile and installed exports before selecting the path; do not duplicate guidance processors or remap context and system messages together. Verify role and tool guidance exactly once, including after tool results, with real streaming. Read the local [Mastra skill](../../.claude/skills/mastra/SKILL.md) and [CopilotKit skill](../../.claude/skills/copilotkit/SKILL.md). The owner accepted services/ipix-planner on 2026-12-07 in IPI-1489; implementation and identity/memory/tool isolation remain separate gates.

### Example first shoot contract

1. Producer A signs in, selects Brand A and requests six looks, four images each, maximum budget USD 2,500.
2. Native conversation and authorized data tools provide approved synthetic Brand DNA and vetted references for the narrow first proof; Planner computes a draft with line items and assumptions. Live product/media evidence requires the approved dependency expansion before the full accepted journey can pass. Unknown studio/model prices are estimates, not bookings.
3. Native cards show six looks and 24 deliverables; producer edits one shot or price; server stages a new revision. The review surface must identify that exact revision.
4. Human approves. A single transaction checks the verified human actor, current organization membership and role, and brand/resource ownership. Under consistent locking, replay an already-committed matching authorized request before testing whether the draft is latest; a valid retry returns the same canonical shoot with replayed=true, even after a newer draft. For a new save only, atomically check the approved revision/hash against the current draft, validate all data and write once. Reject stale/unapproved revisions, conflicting edits, mismatched retries, revoked access and wrong-brand requests without new writes. A Stop is not rollback of a committed action.
5. Refresh and restart; same conversation and canonical shoot read back. Brand B is denied through UI and REST/RPC; verify asset-path denial when the approved media dependency is included. No external sending/payment/publishing is authorized.

## 3. MVP — reusable fashion product surfaces (P1)

| Feature / existing task | Practical journey | Reuse and boundary |
| --- | --- | --- |
| [IPI-1518](https://linear.app/amo100/issue/IPI-1518), [IPI-1354](https://linear.app/amo100/issue/IPI-1354), [IPI-1510](https://linear.app/amo100/issue/IPI-1510) Brand DNA | Read permitted brand documents, cite claims, review brand draft | Native research/skills and authorized readers; real approved profile/scores in Supabase; no memory as truth. |
| [IPI-42](https://linear.app/amo100/issue/IPI-42), [IPI-158](https://linear.app/amo100/issue/IPI-158), [IPI-1521](https://linear.app/amo100/issue/IPI-1521) Campaign and creative | Produce three directions, image moodboards, versioned PDF/deck | Native image/artifact functions where licensed and configured; authoritative campaign revision remains business data; no public sharing by default. |
| [IPI-1451](https://linear.app/amo100/issue/IPI-1451), [IPI-1509](https://linear.app/amo100/issue/IPI-1509), [IPI-1454](https://linear.app/amo100/issue/IPI-1454) Dashboard and Planner | Contextual chat, visual budgets, image-first shoot cards | Native OPENBOT_UI, existing gallery and design system; one contextual shell. Don't build 14 dashboards as prerequisite. |
| [IPI-1519](https://linear.app/amo100/issue/IPI-1519), [IPI-1172](https://linear.app/amo100/issue/IPI-1172) Operations | Casting before fitting before shoot, deadline reminder | Native progress/routines/activity for AI; actual dependencies/assignments belong to production schedule records. No second generic scheduler. |
| [IPI-1520](https://linear.app/amo100/issue/IPI-1520), [IPI-1069](https://linear.app/amo100/issue/IPI-1069), [IPI-1392](https://linear.app/amo100/issue/IPI-1392), [IPI-1360](https://linear.app/amo100/issue/IPI-1360), [IPI-1120](https://linear.app/amo100/issue/IPI-1120) Assets | Shortlist approved photos, review named versions, deliver only approved transforms | Native visual UI plus Cloudinary access controls and business version/receipt; artifact files are not canonical media. |
| [IPI-1522](https://linear.app/amo100/issue/IPI-1522), [IPI-1071](https://linear.app/amo100/issue/IPI-1071), [IPI-1523](https://linear.app/amo100/issue/IPI-1523), [IPI-1070](https://linear.app/amo100/issue/IPI-1070) Talent/CRM | Shortlist three available models and track client inquiry | Native research/assistants and review; real bookings/availability/contacts in business tables. Consent, human action and conflict-safe transaction. |
| [IPI-1507](https://linear.app/amo100/issue/IPI-1507), [IPI-1514](https://linear.app/amo100/issue/IPI-1514) Models | Use appropriate approved model for research or image | Existing provider config and managed pins; do not assume all provider support from upstream. Test actual Gemini, model behavior and cost limits. |

MVP acceptance: authorized source and version, reliable UI states, human revision approval, real data read-back, provider failures handled, two-org denial. Each workstream must have a verified consumer before schema expansion. No invented metrics, free-form approval execution or automated external writes.

### Practical artifact and image setup (conditional)

Reuse the official [v1.2.5 artifact contract](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.5) and [configuration](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/configuration.md). Start with a private synthetic campaign brief. Verify supported versioned object storage and separate artifact origin, edition/license, quotas, export formats and native artifact sharing controls in isolated QA. Do not reuse Cloudinary as an S3 bucket without a supported contract; don't create a second media system or enable public artifact sharing. Generated concepts are drafts; approved commercial asset references remain Cloudinary/Supabase.

## 4. Advanced — only after MVP gates (P2)

| Feature / owner | Example | Reuse / remaining business responsibility |
| --- | --- | --- |
| [IPI-1527](https://linear.app/amo100/issue/IPI-1527), [IPI-1510](https://linear.app/amo100/issue/IPI-1510) Deep intelligence/learning | Weekly competitor report, suggested research skill | Native routines/check-ins and reviewed learning, provider evidence; retain only required records, defer vector/graph until measured. |
| [IPI-1528](https://linear.app/amo100/issue/IPI-1528), [IPI-1120](https://linear.app/amo100/issue/IPI-1120) Channel specs | Instagram 9:16 vs Shopify square | Reuse verified channel rules and Cloudinary transforms; do not duplicate provider spec catalog. |
| [IPI-1524](https://linear.app/amo100/issue/IPI-1524), [IPI-882](https://linear.app/amo100/issue/IPI-882), [IPI-1096](https://linear.app/amo100/issue/IPI-1096) Commerce/booking | Link approved jacket images to actual product; deposit confirmation | Official provider/Stripe prebuilt flows after scope; no model-generated payment success, no autonomous pay. |
| [IPI-1525](https://linear.app/amo100/issue/IPI-1525), [IPI-338](https://linear.app/amo100/issue/IPI-338), [IPI-195](https://linear.app/amo100/issue/IPI-195) Publishing | Approve exact Instagram post and see provider receipt | Native approval UI plus the proposed idempotent Postiz provider contract, subject to owner approval and provider verification. No parallel publisher/scheduler, always review exact channel/copy/media/time. |
| [IPI-1526](https://linear.app/amo100/issue/IPI-1526), [IPI-1073](https://linear.app/amo100/issue/IPI-1073) Analytics | Compare campaign asset clicks and conversions | Provider-confirmed actual metrics, date and denominator; native charts/report artifacts, no fake ROI. |
| [IPI-1510](https://linear.app/amo100/issue/IPI-1510) Multi-agent automation | Research Bot delegates to Brand Knowledge or specialist model | Native delegation, limited per-Bot grants and user confirmation; no autonomous publishing. Verify v1.2.11+ compatibility before use. |

Desktop packaging, Azure Windows, Kubernetes management and consumer personal edition are reference-only/deferred unless a business requirement justifies a new approved task. Do not launch a second orchestration platform.

## 5. How the existing tasks change

These are **proposed edits**, not status changes. Reconcile active PRs #14–17, current criteria and dependencies before executing. The 51 issues in the inspected view include architecture, DB, product and legacy cross-reference items; cross-reference tasks remain owned by their current implementation until migration destination is approved. No automatic reassignment or new duplicate epic.

| Task group | Proposed simplification |
| --- | --- |
| IPI-1489 / IPI-1488 | Keep existing architecture and private pilot; use this catalog for prioritization, not a new architecture. |
| IPI-1490 / IPI-1497 | Review v1.2.12 as one candidate; preserve release policy and backup/restore, do not jump blindly. |
| IPI-1504 / IPI-1492 / IPI-1505 | Test native embedded sign-in and host-user MCP before custom identity transport; keep actual auth/RLS and two-account certification. |
| IPI-1493 / IPI-1494 | Reuse real Planner and native AG-UI; no second agent or unsupported delegation. Verify exact version and grants. |
| IPI-1495 / IPI-1496 | Native approval UI/Stop/replay/reconnect; retain exact domain transaction and real Mastra lifecycle proof. |
| IPI-1508 / IPI-1509 | Native components/Playground and shell; no parallel rendering runtime. |
| IPI-1511 / IPI-1512 / IPI-1513 / IPI-1529 / IPI-1506 | Retain reviewed schema handoff and narrow dependency closure; native operational tables are not business tables. |
| IPI-1516–1528 | Keep necessary domain tables, test first real consumer; reduce generic duplicated state, not required business records. |
| IPI-42 / 158 / 1354 / 1451 / 1454 / 1172 / 1069 / 1392 / 1360 / 1120 | Reuse native images/artifacts/cards/progress, retain product-specific data and exact approvals. |
| IPI-1070 / 1071 / 1096 / 195 / 338 / 1073 / 882 | Keep CRM, booking, commerce, publishing and analytics provider truth. Later scope only. |

## 6. Upgrade and implementation gates

At the earlier post-merge inspection PR #26 was merged, v1.2.7 signed pin passed, but live /release returned 404, publishing controls remained incomplete, no isolated restore was proven and the native candidate had not been certified. A later Railway deployment success for 0107b56b does not prove signed release identity or licensed tenant workflows. Recheck live state once under the owning release task, not on every docs edit.

Before considering the v1.2.12 candidate: verify independent reviewer and scoped App, retire old repository secret in coordinated rotation, keep automatic publishing off until approved; check protected paths and exact main, signed manifest/source/image, direct migration compatibility, database backup and isolated restore, licensed QA runtime and secure release gate. Official release notes specify 0206 → 0226 across five releases; determine direct vs staged path from actual candidate manifest, schema and evidence. Avoid schema writes in business Supabase during native OpenBot upgrade. Do not redeploy an old build or a dirty worktree.

### Test commands and evidence (planned; run in appropriate owner task)

Use the existing scripts and exact pinned dependency set, not a new test framework.

    bun test tests/ipix-upstream-check.test.ts tests/upstream-integration.test.ts tests/upstream-upgrade-checks.test.ts tests/upstream-upgrade-publish.test.ts
    bash scripts/verify-ipix-release-pin.sh
    bash scripts/check-ipix-railway-image.sh

After separately approved deployment, use the existing post-deploy verification workflow and script; verify linked environment and exact SHA before any Railway operation. Do not relax /release assertion. Use the existing QA fixtures and authenticated Playwright, database runner and focused Planner tests in their owning tasks.

| Gate | Required evidence |
| --- | --- |
| Source and deployment | Exact head, signed manifest/image, CI, reviewed candidate, Railway fork SHA, health/release and bounded sanitized logs |
| Isolation | Two real authorized QA accounts, negative direct API/RPC/Storage, expiry and revocation, no shared service token as actor |
| Planner | Actual connected agent and tools, role/guidance once, six-look coverage, estimates vs provider facts |
| Review | Edit exact revision, reject, stale revision, concurrent edit, approve and matching retry (including after a newer draft); revoke access or mismatch replay and verify denial; one durable record, no partial write |
| Recovery | Reload, interruption, Stop, restart, licensed isolated backup restore; do not assume rollback-compatible schema |
| UI | Accessible keyboard flow, mobile/desktop, component grant denial, loading/error/reconnect states; no second runtime |
| Governance | Native deny controls plus server permission checks, no secrets in chat/logs, no unapproved external action |

Record PASS/FAIL/BLOCKED/NOT VERIFIED and exact evidence in Linear and GitHub. Documentation merge is not runtime certification. Any unmet required gate stops affected execution; independent approved work can continue. No worktree deletion until verified.

## 7. Maintainability

Review this roadmap when a new upstream stable release is considered, not every day. Update [01 catalog](01-openbot-feature-catalog.md) version/source/status only where new behavior affects an existing task. Keep this roadmap short and link the owning technical plan instead of duplicating it. Follow [documentation index](README.md), preserve the [engineering rules](engineering-rules.md) and current ADR. Update existing issues after owner approves scope; no automated ticket creation.

Sources: [official current docs index](https://github.com/CopilotKit/OpenBot/tree/main/docs), [release list](https://github.com/CopilotKit/OpenBot/releases), [version-pinned feature references](01-openbot-feature-catalog.md#6-official-reference-map-version-pinned), [Linear roadmap](https://linear.app/amo100/view/ipix-open-e511a4531c9d).

## 8. Master prompt coverage and release review (2026-12-19)

The [master prompt](phases/01-native-openbot-master-prompt.md) is the acceptance checklist, not a second execution roadmap. This PR is documentation only. Sections 1–7 contain historical baseline details; v1.2.12 is no longer the upgrade target. Section 0 governs current release selection.

| Prompt section | Evidence / remaining gate |
| --- | --- |
| 1–4 | Objective, native-first rules and pinned references in sections 0–2; full vendor/version audit pending |
| 5–6 | Catalog and example mappings exist; installed capability-by-capability runtime proof and exact BI/Fintech symbols still pending |
| 7–9 | Phases mapped; MVP includes product association, content draft and basic budget metrics before external commerce/publishing automation |
| 10 | Existing owner tasks and PASS/STOP gates mapped; individual live criteria, effort, commands and symbols not fully reconciled |
| 11 | Security design documented; fresh two-account, RLS, approval and runtime proof pending |
| 12 | Six target diagrams below; renderer validation pending |
| 13 | Dependency sequence exists; verified acceptance denominator and per-task percentages pending |
| 14–15 | Reuse decisions documented; full Graphify/vendor/Linear review pending |
| 16–18 | Canonical roadmap and PR64 exist; index cross-reference added; full URL validation, CI and independent review pending |

### Additional v1.3.0 release changes to evaluate

Source: [official release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.0). These are release-note claims, not iPix acceptance evidence. Keep NVIDIA and connected Mastra tests separate from built-in GPT/Claude behavior.

| Candidate / owner | Fashion use | Required proof |
| --- | --- | --- |
| Organization-scoped queues and app removal / IPI-1497 | Brand A removes an app without breaking Brand B | Switch organizations; verify questions, notices, counts and app access |
| Approval decision parity across channels / IPI-1495 | Manager can reject a shoot without being offered unauthorized permanent permission | Compare allowedDecisions and server denial; exact domain revision remains mandatory |
| Source citation correction / IPI-1510 | Never cite an unread competitor page | Unreachable source excluded; accessible evidence linked |
| Tool discovery restrictions / IPI-1492 | Research assistant sees only authorized fashion tools | Search and execution deny ungranted tools |
| Helper cancellation and failure propagation / IPI-1496 | Stop a campaign research run and its helpers | Reload shows stopped state; no subsequent side effects |
| Provider quota errors and failed-run status / IPI-1538 | Explain exhausted AI credit rather than wrong key | Inject quota and terminal failures; no false success |
| Context compaction and cache / IPI-1496 | Long campaign retains early facts | Repeat compaction; verify guidance and earlier facts; measure cost rather than promise savings |
| Deployment notSetUp / IPI-1490 | Explain unavailable artifact or messaging feature | Distinguish missing setup from permission denial |
| Time zone normalization / IPI-1493 | Cartagena shoot schedule shown on operator clock | Preserve original timestamp and verify local time |
| Artifact author anonymization / IPI-1520 | Account removal retains approved asset history without former author identity | Isolated retention and deletion-policy test; no production deletion |
| Gemini Helium picker / IPI-1507 | Optional model evaluation | Verify entitlement, actual provider and tool support; no default switch |
| Built-in GPT/Claude harness changes | Potential research quality gains | Not evidence for NVIDIA or connected Planner; defer separate benchmark |

### Official documentation review

Retrieved v1.3.0 architecture, configuration, development, deployment and agent-frameworks headings through GitHub; inspected reserved context and trusted ingress text. Full body and installed source verification remains a gate. [Architecture](https://github.com/CopilotKit/OpenBot/blob/v1.3.0/docs/architecture.md), [configuration](https://github.com/CopilotKit/OpenBot/blob/v1.3.0/docs/configuration.md), [development](https://github.com/CopilotKit/OpenBot/blob/v1.3.0/docs/development.md), [deployment](https://github.com/CopilotKit/OpenBot/blob/v1.3.0/docs/deployment.md), [agent frameworks](https://github.com/CopilotKit/OpenBot/blob/v1.3.0/docs/agent-frameworks.md). The upstream example directory lists business-intelligence, fintech, langgraph-bot, mastra-bot, personal and pydantic-ai-bot. Prefer [mastra-bot](https://github.com/CopilotKit/OpenBot/tree/v1.3.0/examples/mastra-bot) for comparison; do not add another framework. OpenMuse/OpenDot not established by this inventory.

For IPI-1552: reserved Mastra context includes signed run assertion and model route. Trusted ingress requires exclusive network reachability, not merely a private IP; shared bearer authenticates the transport, not the human. Inspect [native index.ts](https://github.com/CopilotKit/OpenBot/blob/v1.3.0/agent-mastra/src/mastra/index.ts) and index.test.ts against the installed v1.2.25 contract before adapting. No configuration change authorized here.

### Six target diagrams

Existing native surfaces are reused; arrows describe target integration, not production certification.

```mermaid
flowchart LR
 U[Brand operator] --> O[OpenBot and CopilotKit]
 O --> M[Private Mastra]
 M --> S[Supabase domain records]
 S --> C[Cloudinary asset references]
 O --> R[Railway runtime]
```

```mermaid
sequenceDiagram
 participant O as OpenBot
 participant M as Private Mastra
 participant S as Supabase
 O->>M: Authenticated run and scoped assertion
 M->>M: Validate actor and tool grant
 M->>S: Authorized domain read
 S-->>M: Tenant-scoped records
 M-->>O: Structured draft and progress
```

```mermaid
flowchart TD
 R[Release acceptance] --> I[Identity contract]
 R --> G[Private gateway QA]
 I --> T[Authorized tools]
 G --> P[Planner integration]
 T --> P
 P --> U[Native review UI]
 U --> A[Exact approval and save]
 A --> E[Two-account end-to-end proof]
```

```mermaid
flowchart LR
 B[Brand] --> I[Intelligence]
 I --> C[Campaign]
 C --> F[Brief]
 F --> S[Shoot]
 S --> A[Approved assets]
 A --> P[Product association]
 P --> D[Content draft]
 D --> K[Basic metrics]
```

```mermaid
flowchart TD
 D[Draft revision] --> H{Human approves}
 H -->|No| N[No final write]
 H -->|Yes| V[Server validates actor and exact revision]
 V --> Q{Authorized matching replay}
 Q -->|Yes| R[Return existing record]
 Q -->|No| C{New valid approved request}
 C -->|Yes| W[Atomic save]
 C -->|No| X[Deny without write]
 W --> R
```

```mermaid
flowchart TD
 M[Verified MVP] --> K[Governed knowledge retrieval]
 M --> A[Provider-confirmed analytics]
 M --> P[Approved publishing integration]
 M --> C[Commerce and billing]
 K --> S[Specialist collaboration]
 A --> T[Scheduled reports]
 P --> N[Consented notifications]
```

## 9. Fashion BI and policy-review implementation slices

Planning only; section 0 gates and formal Linear dependencies prevail. Authoritative BI reference: official CopilotKit/OpenBot v1.3.0 commit 7165e4020aebaf0b17558483e682bba416cb10b2 (same as section 0; reference only). Fintech uses the existing local examples, not a fork. Runtime remains OpenBot v1.2.25. No new agent framework, UI engine, tracker or production dependency.

### Exact reuse map

| Pinned source and symbol | Destination / adaptation | Owner and PASS |
|---|---|---|
| [capture.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/capture.ts) captureBrowserRun | EXTEND proposed new app/tests/native-ui-guidance.test.tsx only if existing UI tests cannot cover native capture; reuse existing fixtures and capture actual provider/catalog. The approval-reviewer-guidance test is not a native capture test. | IPI-1508: real tools/context, no duplicate provider |
| [harness.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/harness.ts) standingRole, grantedTools, runTurn | REFERENCE existing services/ipix-planner/src/mastra/index.test.ts; native continuation, not another transport | IPI-1552: guidance once, scoped tool continuation |
| [score.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/score.ts) surfaceState, drawnFigures, queriedNumbers, grounded, scoreTurn | ADAPT focused tests beside existing Planner and UI tests; strengthen number matching to metric identity, currency, period and source | IPI-1493/1508/1509: exact figures and same surface |
| [eval.test.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/eval.test.ts), [scripted-model.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/scripted-model.ts) startScriptedModel | ADAPT deterministic test pattern; reuse existing QA fixtures | IPI-1508: positive and deliberately incorrect answers |
| [fixture-app.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/fixture-app.ts) startFixtureApp, [stand-ins.ts](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/examples/business-intelligence/eval/stand-ins.ts) STAND_IN_COMPONENTS | TEST ONLY; verify app/src/lib/copilot/a2ui.ts and gallery-registry.ts actual catalog; KpiCard/FilterBar/SourceNote may be stand-ins | IPI-1508: no fake production data or unsupported components |

### Ten verified Fintech definitions

All use system_prompt as a behavior reference, not authorization. ADAPT existing config/ipix/agents.yaml and catalog; preserve stable IDs, use existing skills and explicit grants. Do not install ten Bots by default.

| Source | Fashion capability / example | Phase |
|---|---|---|
| [expense-review](../../examples/fintech/catalog/expense-review.yaml) | Production Assistant checks retrieved policy, quotes the clause, reports within policy, over-limit, not covered or incomplete; never decides | Core |
| [vendor-review](../../examples/fintech/catalog/vendor-review.yaml) | Supplier review: actual contract notice and spend, no invented savings | MVP |
| [research-desk](../../examples/fintech/catalog/research-desk.yaml) | Swimwear trend brief with sources and gaps | MVP |
| [meeting-follow-ups](../../examples/fintech/catalog/meeting-follow-ups.yaml) | Draft creative meeting actions with recorded owners | MVP |
| [feedback-digest](../../examples/fintech/catalog/feedback-digest.yaml) | Campaign feedback themes, distinct accounts and evidence | MVP |
| [onboarding-buddy](../../examples/fintech/catalog/onboarding-buddy.yaml) | Brand onboarding answers from approved handbook | MVP |
| [ticket-triage](../../examples/fintech/catalog/ticket-triage.yaml) | Missing asset triage, no automatic closure | MVP |
| [release-notes](../../examples/fintech/catalog/release-notes.yaml) | Draft campaign launch summary, human publishes | Advanced |
| [interview-notes](../../examples/fintech/catalog/interview-notes.yaml) | Casting notes, separate observations from facts; no sensitive traits or hiring decisions | Advanced |
| [oncall-handover](../../examples/fintech/catalog/oncall-handover.yaml) | Production handover from recorded issues, no autonomous actions | Advanced |

### Product slices and workflows

Core (IPI-1491/1493/1494/1541/1508/1551/1495/1509/1496/1497): native Chief of Staff delegation and Production Assistant with budget-review capability. One contextual dashboard: six looks, 24 images, illustrative USD 5,000 cap, 4,400 estimated (1,400 photography + 1,200 models + 800 studio + 600 styling + 400 contingency), 600 remaining. Actual values must originate from authorized readers and deterministic composeShootPlan. Edit studio cost in same surface; show missing rates and policy source. Human approves exact revision; server validates actor, current membership and request binding; authorized matching replay returns existing record; new write validates exact approved revision and saves atomically. No final write on reject.

MVP: extend accepted native catalog to brand intelligence, campaign/brief, asset coverage, supplier review and product association. Compare studio/location costs; identify missing product shots; draft launch content. Reuse existing MVP owners after live scope reconciliation; no new Core blockers.

Advanced: provider-confirmed commerce and campaign trends, profitability, scheduled read-only reports and specialist collaboration. Native routines only after entitlement and grants verified; external publish/pay requires separate human approval. No invented attribution or automated consequential decisions.

```mermaid
flowchart LR
 U[Brand operator] --> C[Native chat and dashboard]
 C --> P[Chief of Staff and Planner]
 P --> T[Authorized facts and policy]
 T --> D[Validated draft and budget]
 D --> H{Human review}
 H -->|Edit| C
 H -->|Reject| N[No final write]
 H -->|Approve| S[Server validates and saves once]
 S --> R[Dashboard readback]
```

```mermaid
flowchart TD
 A[Core secure shoot] --> B[MVP brand and campaign]
 B --> C[Asset coverage and supplier review]
 C --> D[Advanced commerce and analytics]
 D --> E[Scheduled read-only reports]
```

### Acceptance order

1. IPI-1491/1541: verify stable native roster and explicit grants; policy review is existing role capability, not a new registry.
2. IPI-1552/1493/1494: consume identity and tool gates; test exact six-look arithmetic, missing rate, foreign references, four policy states and unreachable policy. Never invent policy or authorize from YAML.
3. IPI-1508/1509: inspect installed catalog/types, adapt existing chart/table tests; verify exact metric/source/date/currency, ranked breakdown, time-ordered trend when applicable, same-surface follow-up, empty/unreachable no fabricated chart, invalid component rejection, mobile/keyboard.
4. IPI-1551/1495/1496: exact revision approval, actor-bound replay, rejection/revocation denial, Stop and refresh/restart; no duplicate record.
5. IPI-1497: two genuine accounts, authenticated staging journey, actual provider/tool evidence, durable readback; consume prior QA, no repeat full audit. Reference-only example command (run from the root of a separate CopilotKit/OpenBot checkout at the pinned v1.3.0 commit above, with its dependencies installed): `bun test ./examples/business-intelligence/eval/eval.test.ts`. This directory is absent in iPix; scripted model results are not live proof. Run only existing relevant iPix tests in owner worktree; verify destinations and installed APIs before edits. STOP dependent work on failure. No implementation, upgrade, migration or deployment authorized here.

## 10. Exceptional full-source integration candidate — v1.3.0 (planning only)

IPI-1548 owns this candidate; do not reopen predecessor releases or block the current v1.2.25 pilot. Source baseline v1.2.7 (843b8029f210eee732b52f9458e4b23582111d44), runtime v1.2.25, target [v1.3.0](https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.0) at 7165e4020aebaf0b17558483e682bba416cb10b2. [Release policy](https://github.com/CopilotKit/OpenBot/blob/7165e4020aebaf0b17558483e682bba416cb10b2/release-policy.json) allows v1.2.25, native migration 0319 to 0322_item_work_conversation_index, API/schema versions 1, rollback false, restore-backup. Upstream agent lock Core 1.82.0, CLI 1.38.0, dev adapter 2.1.1; actual signed image and private Planner compatibility remain unverified. No runtime pin change.

Reuse scripts/integrate-upstream.ts and docs/upstream-upgrades.md exceptional manual procedure; no new updater. Reconcile every path using three-way ancestry, including deletions and modes. Inventory upstream-only changes, iPix-only changes, conflicts and intentional exclusions; record disposition and evidence. app/api/shared/tokens: integrate compatible native changes, preserve tenant behavior; examples: restore all 18 BI files, reconcile Fintech skills.yaml, preserve upstream examples; agent-mastra and other agent-* directories: sync reference implementations, never replace services/ipix-planner; docs/assets: update upstream docs, preserve docs/ipix; scripts/tests/root manifests and lockfiles: reconcile together; mobile/desktop/extension/management-agent: inventory and retain upstream compatibility, no activation; .claude/.github: review individually, preserve approved skills, scoped CI and protected publication. Preserve config/ipix, Supabase migrations/RLS, Railway Dockerfile, signed provenance and security contracts. Never wholesale overwrite or advance baseline metadata before accepted integration.

After separate execution approval, check worktrees, fetch origin, verify ancestry and exact signed release. Use the reviewed existing local integration CLI from a clean trusted checkout in an isolated environment with no secrets, credential mounts or production access (new isolated output path). First verify the baseline and create the candidate with a trusted no-op only:

```sh
set -e
# Run in the clean trusted clone inside the isolated environment.
cd /home/sk/ipix-open
test -z "$(git status --porcelain)"
git worktree list --porcelain
git fetch origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
git fetch --no-tags https://github.com/CopilotKit/OpenBot.git refs/tags/v1.2.7
test "$(git rev-parse FETCH_HEAD^{commit})" = 843b8029f210eee732b52f9458e4b23582111d44 || exit 1
git merge-base --is-ancestor 843b8029f210eee732b52f9458e4b23582111d44 origin/main || exit 1
bun scripts/integrate-upstream.ts --repository . --output /home/sk/ipix-open-wt/ipi-1548-v130-candidate --branch upgrade/upstream-v1.3.0 --base refs/remotes/origin/main --baseline 843b8029f210eee732b52f9458e4b23582111d44 --upstream https://github.com/CopilotKit/OpenBot.git --tag refs/tags/v1.3.0 --commit 7165e4020aebaf0b17558483e682bba416cb10b2 --checks '[["/usr/bin/true"]]' --report /home/sk/ipix-open-wt/ipi-1548-v130-report.json
```

The no-op report is candidate creation evidence only, not regression or acceptance proof; the script may record the proposed baseline on the isolated candidate, never on main. Review the exact candidate diff, dependencies, hooks and CI commands before executing any candidate code. After review, run the relevant static and test commands from the candidate CI workflow in a disposable no-secret environment without credential mounts or production access; record the tested SHA, commands and results separately. Do not publish or accept based on the no-op report. STOP on ancestry mismatch, conflict, failed signature, security regression or unsupported compatibility. Existing script retains conflict candidate; no force reset. Focused provenance, native BI fixture, Mastra guidance/continuation, API and tenant tests before required CI; no duplicate paid runs. BI command in section 9 remains upstream-only until candidate actually contains examples. After accepted source integration use local examples/business-intelligence and examples/fintech, keeping immutable official reference links. IPI-1490 foundation, IPI-1514 compatibility, IPI-1552 private Planner, IPI-1508/1509 UI, IPI-1542 infrastructure and IPI-1497 acceptance retain existing scope and dependencies. IPI-1550 standalone upgrade stays deferred. Separate approval for candidate implementation, merge, runtime adoption, migration and deployment. No new pilot progress credit.
