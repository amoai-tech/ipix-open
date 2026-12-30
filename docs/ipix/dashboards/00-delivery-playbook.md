# 00 — Dashboard delivery and reuse playbook

Proposed execution guidance; documentation only. Read [foundation](../15-dashboards.md) and [dashboard index](README.md). Existing Linear ownership and approved ADRs take precedence. No new framework, schema, task or runtime authorized.

## 1. Delivery sequence and ownership

| Gate | Outcome | Existing owners | Evidence before proceeding |
| --- | --- | --- | --- |
| A | Native signed runtime, authenticated tenant and extension path | IPI-1490, IPI-1540, IPI-1504, IPI-1542, IPI-1492 | Exact deployed SHA, installed versions, two genuine accounts, approved extension |
| B | One shared shell and authorized Brands/Shoots list | IPI-1509, IPI-1494, IPI-1517, IPI-1172 | Real rows, filters, deep links, AI-disabled browsing |
| C | Native connected-agent chart/table/form | IPI-1508, IPI-1538, IPI-1541 | Actual catalog, streaming, replay, text fallback, delegation grants and continuation |
| D | Six-look Planner draft and exact approval/save | IPI-1493, IPI-1494, IPI-1454, IPI-1495, IPI-1520 | Authorized reference persistence and read-back; reject/stale/foreign writes nothing; current session and membership plus exact-request validation before committed-result replay; no second save |
| E | Private pilot acceptance | IPI-1497, IPI-1505 | Authenticated staging journey and isolation |
| F | Expand approved MVP modules | Numbered plans and existing Linear owners | Consumer, schema, permission and provider proof |

Core delivery is Overview, Brands, Shoots, Planner and native Settings. Required authorized reference media is a Core data dependency, not a requirement to build the full Assets dashboard. Completed Shoots starts as a filtered view. A–D can prepare independently where contracts are stable; live integration follows dependencies. Proposed 5–7 working day Core target starts only after prerequisites are verified; not a commitment. Do not block unrelated read-only UI work on optional media/vector features. Do not transfer legacy tasks without owner approval.

Four proposed lanes: platform/auth; shared shell/read pages; native GenUI; Planner/data/approval. Follow [development workflow](../development.md): one primary PR per deliverable, separate worktrees based on the current primary PR or integration branch (otherwise main), coordinate actual overlapping writes; no routine coordinator approval. No duplicate tasks. Before Ready record exact destination symbol, immutable reference, COPY/ADAPT/MODEL/REFERENCE ONLY classification, verification command and STOP condition.

```mermaid
flowchart TD
 A[Platform and identity proof] --> B[Shared shell and real records]
 A --> C[Native GenUI proof]
 A --> D[Planner and approval contract]
 B --> E[Integrated pilot]
 C --> E
 D --> E
 E --> F{Acceptance passes}
 F -->|Yes| G[Approved MVP expansion]
 F -->|No| H[Fix smallest failing contract]
 H --> E
```

## 2. Five page patterns

Use native React/Vite layout and existing design-system primitives; these are compositions, not a new framework.

| Pattern | Modules | Deterministic content | Contextual GenUI |
| --- | --- | --- | --- |
| Overview | 01, 13 | KPIs, source dates, recent activity | Card, Table; Chart only if supported and needed |
| Records | 02, 04, 09, 10, 12 | Search, filters, paginated list, detail | Table, Card, Form |
| Gallery | 06, 08 | Media grid, selection, preview | ImageGrid, Carousel |
| AI workspace | 03, 05, 07 | Brief, evidence, revision, review | Form, Table, ImageGrid |
| Calendar | 04, 11 | Schedule, status, detail | Table, Card, DateTimeInput |

14 Settings reuses native account/org controls. 08 Completed Shoots starts as a filtered Shoots view if existing navigation permits; retain separate plan but avoid duplicate data/service. Calendar is deterministic UI; no assumption of native GenUI calendar component.

```text
Desktop: [Native navigation] [Header + filters + main content] [Ask iPix]
Overview:                    [KPI row | trends | activity]
Records:                     [Filters | list | selected detail]
Gallery:                     [Filters | media grid | preview]
AI workspace:                [Brief | evidence | revision review]
Calendar:                    [Date controls | schedule | detail]
Mobile: native header > filters > content > detail > optional chat
```

## 3. Reuse inventory and implementation gates

| Need | Reuse first | Build only if missing |
| --- | --- | --- |
| Shell, navigation, identity | OpenBot native app and config/ipix | Fashion module links and verified extension |
| Headers, filters, records | Existing app primitives/design tokens | Small shared compositions after second real consumer |
| AI cards, forms, charts | Installed native standard catalog | Narrow domain component after catalog gap proof |
| Conversation, tools, approvals | Native OpenBot and PR #17 Planner compute; private registration/save pending | Typed fashion tool or exact-revision adapter only |
| Media | Cloudinary and existing authorized references | Domain gallery composition |
| Data | Existing Supabase contracts and generated types | Approved migration only for proven gap |
| Reporting | Existing BI evaluation patterns | Fashion-specific fixtures and real acceptance |

Do not build speculative generic CRUD engine, separate chat provider, approval registry, vector store or scheduler. Verify catalog support in signed runtime; no HtmlView or arbitrary executable content. Keep permanent controls deterministic. Use KpiCard when registered and enabled. Fall back to labeled text when unavailable.

## 4. Shared context and agent contract

The [canonical business authorization and execution contract](../15-dashboards.md#canonical-business-authorization-and-execution-contract) governs all fourteen plans. PR #17 proves reusable Planner compute only; registration, trusted identity and authorized save remain release gates.

One Ask iPix entry point. Core reuses PR #17 Planner compute and native Bot role/tool grants; private Planner registration and authorized save remain pending; Brand Intelligence, Asset Intelligence and Business Intelligence are capability groupings, not mandatory new agents. Add specialist only for distinct instructions, permissions or tools. Prefer deterministic SQL/authorized API reads for counts, dates and filters; use AI for interpretation and proposals. No model call on ordinary page load.

Context hints: module, selected record, brand, normalized filters, date/timezone, visible reference hints, revision. Server derives actor and membership from trusted identity, validates record scope every call, rejects foreign hints, clears stale context on org/brand change. No secrets or browser-supplied authorization. Bound queries, stable pagination, cancel stale requests, cache by verified tenant/membership, module, brand/record, normalized filters, date range/timezone and revision and invalidate on writes, membership or scope change. Do not reuse private cached results across tenants.

Native discovery and guidance: verify installed search_tools/call_found_tool, capability negotiation, trusted ingress, exact-once guidance on initial run and continuation. No duplicate middleware. Structured search first; pgvector only after measured semantic gap, with permission-aware retrieval and provenance. AI output is never authority.

```mermaid
flowchart LR
 A[Native page] --> B[Context hints]
 B --> C[Ask iPix]
 C --> D[Existing granted tool]
 D --> E[Server identity and scope]
 E --> F[Authorized Supabase read]
 F --> G[Native visual response]
 G --> H{Write requested}
 H -->|No| I[Show result]
 H -->|Yes| J[Human exact revision review]
 J --> K[Required verified authorized save]
 K --> L[Read back and refresh]
```

## 5. Shared acceptance and cost controls

Supabase business membership is authoritative for business access; OpenBot workspace identity alone is insufficient. Verify trusted per-user actor propagation, not a shared harness credential. Revalidate membership and exact approved revision inside the authorized transaction; deny revoked or mismatched replay before returning any result. Provider and media permissions are independently checked. Native-first configuration follows [IPI-1544](https://linear.app/amo100/issue/IPI-1544), [IPI-1545](https://linear.app/amo100/issue/IPI-1545), [IPI-1546](https://linear.app/amo100/issue/IPI-1546), [IPI-1547](https://linear.app/amo100/issue/IPI-1547); no standalone skin application.

| Test | PASS evidence |
| --- | --- |
| Real data and AI disabled | Authorized rows and filters work without model |
| Tenant isolation | Synthetic QA A/B accounts in approved nonproduction, anonymous/revoked denied; foreign record, media and tool hints rejected |
| Context | Brand switch, refresh, back, filter reset and stale response cannot leak or overwrite scope |
| Native GenUI | Grounded numbers, units, source/date, accepted operations, follow-up and text fallback |
| Approval | Exact revision, reject/stale/wrong actor no write; current session/membership and exact-request validation before replay; revoked/foreign/mismatched requests denied; committed result returned without second write |
| Accessibility | Keyboard, focus, mobile, loading/empty/error/denied |
| Efficiency | Record query count, response size, page latency and model/tool calls on representative pilot; no model call for browsing, no unbounded query or retry loop |
| Recovery | Stop correct run, refresh/replay, durable read-back, no duplicate business execution |

Reuse existing focused tests and BI eval patterns; run full CI once candidate stabilizes. Verify actual scripts before running Bun checks. Scripted fixtures are not live proof. Establish measured baseline before setting latency/cost budgets; no invented targets. Feature activation follows existing release mechanism and authorization; do not create another flag service. Roll back via existing deployment process if regression; disable optional AI surface without breaking business browsing.

Module-specific proof: Overview reconciles counts; Brands rejects foreign record; Intelligence cites evidence; Shoots filters and sorts real records; Planner saves approved revision once; Assets enforces media visibility; Campaigns separates draft/approved brief; Completed Shoots shows approved deliverables only; Talent respects availability and permissions; CRM scopes contacts; Publishing requires exact approved content and provider receipt; Commerce reconciles provider truth; Analytics reconciles totals and units; Settings denies unauthorized changes. These are proposed gates, not verified results.

## 6. Official references

Moving URLs below are research only, not implementation pins. Use the signed runtime manifest and record exact compatible commits/symbols in the owning task before Ready.

- Research only — native shell (ADAPT after verified pin): https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md and https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md
- Research-only framework guide (ADAPT after pinning); generic harness REFERENCE ONLY: https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md and https://github.com/CopilotKit/OpenBot/tree/main/agent-mastra
- MODEL reporting tests: https://github.com/CopilotKit/OpenBot/tree/main/examples/business-intelligence
- Research only — catalog (ADAPT after verified pin): https://docs.copilotkit.ai/generative-ui/components/standard-catalog and https://docs.copilotkit.ai/generative-ui/components
- REFERENCE workflow patterns: https://mastra.ai/docs/workflows/overview
- Research only — data boundaries (ADAPT after verified pin): https://supabase.com/docs/guides/database/postgres/row-level-security and https://supabase.com/docs/guides/ai/rag-with-permissions
- REFERENCE existing delivery: https://github.com/CopilotKit/OpenBot/blob/main/docs/development.md and https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md

Pin exact versions and source symbols during owning task preflight. STOP on unverified extension, identity, approval or schema contract. No local/runtime/CI verification claimed by this plan.
