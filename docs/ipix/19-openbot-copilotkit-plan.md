# iPix OpenBot + CopilotKit master plan — Core, MVP, Advanced

> UI integration reference. Use [dashboard master plan](15-dashboards.md) for module scope and delivery.


Status: proposed documentation, 2026-12-20. No runtime certification. Linear remains the source of scope and dependencies. [GenUI epic IPI-1425](https://linear.app/amo100/issue/IPI-1425), [pilot IPI-1553](https://linear.app/amo100/issue/IPI-1553), [pilot PR #64](https://github.com/amoai-tech/ipix-open/pull/64), [Mastra companion PR #76](https://github.com/amoai-tech/ipix-open/pull/76). Keep one iPix OpenBot project; use existing workstream labels. Do not reopen legacy implementations or create a second pilot.

## Outcome and constraints

A fashion operator signs in, selects an authorized brand, asks the native Chief of Staff/Planner for a six-look shoot, sees accurate editable costs and references, approves the exact revision and reopens one saved shoot. MVP extends that journey to brand, campaign and assets. Advanced adds commerce, publishing, analytics and governed research, scheduled intelligence and learning only after demonstrated demand.

Read [repository docs](../README.md), [engineering rules](engineering-rules.md), [development](development.md), [app guidelines](../app-guidelines.md), [design system](../design-system.md), [API/migrations](../api-and-migrations.md). Native OpenBot first, installed dependency second, official example third, custom last. Keep config/ipix/ canonical; upstream examples unchanged. Target native shared Mastra destination agent-mastra/ (IPI-1489, PR #83 merged); services/ipix-planner/ is migration source and temporary rollback only. Plan separate Railway project ipix-openbot-v2 modeled on [MDE](https://railway.com/project/d456d918-b057-4685-ac5a-6f584ccf8ac5), one OpenBot and one private Mastra per isolated environment. IPI-1542 owns infrastructure; IPI-1552 owns migration. No deployment authorized. No legacy production dependency, second provider/runtime, parallel catalog, thread store or approval service.

## Architecture

Upstream [OpenBot](https://github.com/CopilotKit/OpenBot/tree/main) and [architecture](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md) describe React/Vite app, Hono server/runtime, AG-UI endpoints, governed gateway, native PostgreSQL and Intelligence threads/realtime. Main upstream is a reference, not proof of installed iPix release. Preserve native OpenBot session/organization authority and prove its mapping to Supabase identity and membership before business reads/writes. Supabase owns fashion records, Cloudinary media, commerce provider product/order truth. Native Intelligence owns conversation replay where configured; verify actual deployment and entitlement.

```mermaid
flowchart TD
 U[Signed-in fashion operator] --> A[Native OpenBot workspace and chat]
 A --> R[Existing CopilotKit runtime and server identity]
 R --> G[Native AG-UI connection to shared Mastra]
 G --> M[Mastra typed tools and workflows]
 M --> S[Authorized Supabase business data]
 M --> C[Cloudinary and commerce adapters]
 G --> I[Native Intelligence thread and realtime]
 I --> A
 A --> H[Human review of exact revision]
 H --> V[Server validates actor membership revision]
 V --> W[Idempotent business transaction and audit]
 W --> A
```

## Core — P0, existing pilot

| Slice / existing owner | Destination and implementation | PASS / STOP |
|---|---|---|
| Runtime and identity IPI-1552, IPI-1492, IPI-1504 | Existing server runtime; target shared agent-mastra/ under merged PR #83, subject to implementation acceptance; verify installed adapter, signed identity, native registration and scoped tools | Genuine A/B users, denied foreign/revoked identity, guidance once on continuation; STOP on shared-token authorization |
| Delegation IPI-1541 | Native Bot registration and Chief of Staff; no second router | Correct Planner selected, one run |
| Catalog IPI-1508 / IPI-1387 | Existing native component registry and config/ipix; allowlisted typed shoot summary, cost table, shot list, reference grid, approval status | Unknown component/action rejected; fixtures clearly labeled; no new renderer |
| Plan IPI-1493/1494 | Production Planner typed schema in shared Mastra and read tools; native tool result rendering | Six looks, deterministic totals, source provenance, missing rates explicit |
| Approval IPI-1495/1551 | Existing approval UI pattern, server-owned exact revision and existing save RPC | Edit invalidates approval, reject writes nothing, same actor/key/hash retry returns one ID, different actor denied |
| Recovery IPI-1496 | Native conversation/replay/Stop; verify durable storage | Refresh, reconnect, restart and pending approval; stale Stop cannot affect newer run |
| Dashboard IPI-1509 | Existing workspace/dashboard owner; read persisted records and show actual status | Saved shoot visible after reload; empty/error/loading states |
| Certification IPI-1497 | Existing focused and browser tests, two real accounts, staging then approved release | Exact deployed SHA, health/logs, Org A/B, approval/replay/readback; STOP if any gate fails |

Current-main source inspected: app/src/lib/copilot/conversation.tsx exports ConversationProvider/useConversation and carry-on context; use for transcript-to-conversation actions, not business authorization. app/src/lib/copilot/approval-tools.tsx imports useCopilotKit and useFrontendTool from @copilotkit/react-core/v2 and native server-owned interrupt/approval helpers; adapt presentation and lifecycle, not computer-specific permission semantics. Locate actual catalog, route, runtime, tests and config symbols with Graphify and installed types before editing; no invented paths. Existing app/src/components/ui primitives and tokens are the UI foundation.

```mermaid
sequenceDiagram
 participant U as Operator
 participant O as OpenBot
 participant P as Planner
 participant S as Authorized server
 participant D as Supabase
 U->>O: Plan six looks
 O->>P: Scoped run
 P->>S: Read authorized references
 S->>D: Tenant-scoped read
 P-->>O: Typed draft and costs
 O-->>U: Editable plan
 U->>O: Approve exact revision
 O->>S: Approval and idempotency key
 S->>S: Validate identity membership revision
 alt Valid approval
 S->>D: Atomic save
 D-->>S: Durable shoot ID
 S-->>O: Authorized durable shoot ID
 else Invalid or stale
 S-->>O: Reject without write
 end
```

## MVP — P1, business dashboards

Reuse existing product owners; reconcile IPI-1425 children IPI-1387, 1426–1430, 1449, 1240, 1390, 1444–1446 before creating tasks. These are proposed slices, not status changes. One catalog across pages; shared state is a draft/view projection, not business truth.

| Dashboard | Components and interactions | Mastra / data | Acceptance |
|---|---|---|---|
| Brand Brain | Brand scorecard, guideline cards, citation list, editable Brand DNA | Scoped research/retrieval; IPI-1518/1318 | Approve sourced DNA; reopen saved version |
| Intelligence | Competitor comparison, trend chart, evidence table | Read-only research tools | Sources/dates visible, unknown data explicit |
| Campaign | KPI cards, timeline, budget table, campaign canvas | Campaign planning workflow | Edit dates/budget; review exact brief |
| Creative brief | Moodboard, concept comparison, editable form | Creative draft workflow | Preserve edits and asset references |
| Shoot | Shot list, schedule, talent cards, cost breakdown, approval panel | Existing Planner | One approved saved shoot |
| Assets | Image grid, filters, detail sheet, rights/status | Cloudinary + authorized metadata | No cross-brand media; no unapproved deletion |

Desktop/web first; mobile scope follows app guidelines. Use native page shell, tokenized shadcn/Base UI primitives, accessible keyboard/focus, light/dark, responsive tables and image alt text. No second theme or UI kit.

```mermaid
flowchart LR
 B[Brand Brain] --> I[Intelligence] --> C[Campaign] --> F[Creative brief] --> S[Shoot] --> A[Assets] --> P[Commerce and publishing] --> N[Analytics] --> L[Reviewed learning]
```

## Advanced — P2, gated

Per [doc 15](15-dashboards.md), these dashboards are Advanced, owned by IPI-1524/1525/1526.

| Dashboard | Components and interactions | Mastra / data | Acceptance |
|---|---|---|---|
| Commerce | Product cards, SKU mapping, inventory table | Commerce provider reads | Correct product association; no autonomous changes |
| Publishing | Content calendar, channel preview, approval status | Draft workflow; provider adapter only after approval | No autonomous publication |
| Analytics | Metric cards, charts, comparisons, source/date filters | Read-only aggregated data | Numbers reconcile to source; no invented metrics |

Native routines and background tasks for weekly intelligence; native subagent delegation only when a specialist has distinct tools/permissions; approved learning with retention controls; governed WebMCP/MCP apps for narrowly scoped integrations; research/browser via native gateway; optional multi-agent canvas only after real multi-artifact need. Reuse IPI-993/997/1001/1003/780 activation gates. No unattended publishing, payments, deletion, self-approval or arbitrary model-generated executable UI.

## Component selection and official documentation map

The following are implementation reference instructions, not a claim that all pages or APIs are available in the pinned version. Current CopilotKit Docs search confirmed useComponent for display-only components, tool rendering for backend tools, catalog/surfaces with transports and state/actions. Context7 returned useAgent shared-state and frontend-tool/interrupt examples; some were React Native or other frameworks, so do not copy imports. Verify React web exports from the installed lockfile and types. Native registry and existing server-owned approvals take precedence over standalone SDK demos.

| Reference | Phase / destination / use and avoid | PASS |
|---|---|---|
| https://docs.copilotkit.ai/mastra/frontend-tools | Core / existing app copilot tools: useFrontendTool for scoped navigation/filtering; no privileged browser handler | Validated parameters, unauthorized action denied |
| https://docs.copilotkit.ai/mastra/generative-ui/tool-based | Core / native catalog: useComponent concept for display-only typed summary; no handler | Unknown props rejected |
| https://docs.copilotkit.ai/mastra/generative-ui/tool-rendering | Core / native tool result renderer: useRenderTool pattern for actual Planner result, loading/error/success | Result and status match tool |
| https://docs.copilotkit.ai/mastra/generative-ui/state-rendering | MVP / dashboard: Render typed draft state; not persisted truth | State updates without losing edits |
| https://docs.copilotkit.ai/mastra/generative-ui/components | Core / native catalog: Reuse components/surfaces; no parallel provider | One catalog |
| https://docs.copilotkit.ai/mastra/generative-ui/components/surfaces | Core / chat and dashboard: Scoped surface lifecycle and stable IDs | Replay no duplicate surface |
| https://docs.copilotkit.ai/mastra/generative-ui/components/catalogs | Core / native registry: Allowlist only approved components and props | Unknown type rejected |
| https://docs.copilotkit.ai/mastra/generative-ui/components/state-and-actions | Core/MVP / catalog: Bind draft fields and typed action IDs; server validates writes | Concurrent edit conflict visible |
| https://docs.copilotkit.ai/mastra/generative-ui/components/theming | Core / tokens: Map to existing theme; no demo colors | Light/dark and focus |
| https://docs.copilotkit.ai/mastra/generative-ui/components/transports | Core / native transport: Use existing transport; do not add parallel stream | Replay and ordering |
| https://docs.copilotkit.ai/mastra/generative-ui/components/markdown-mode | Advanced / renderer: Optional safe display only; no executable markup | Malicious markup inert |
| https://docs.copilotkit.ai/mastra/generative-ui/components/from-a2ui | Core / compatibility: Check migration mapping before replacing legacy renderer | Existing transcript replay |
| https://docs.copilotkit.ai/mastra/generative-ui/a2ui/dynamic-schema | Advanced / isolated evaluation: Avoid unrestricted schemas; evaluate only if fixed catalog insufficient | Allowlist enforced |
| https://docs.copilotkit.ai/mastra/generative-ui/a2ui/fixed-schema | Core / catalog: Prefer constrained schema if native version supports it | Invalid payload rejected |
| https://docs.copilotkit.ai/mastra/generative-ui/json-render | Advanced / evaluation: Alternative renderer reference only; no second renderer by default | Demonstrated gap |
| https://docs.copilotkit.ai/mastra/generative-ui/hashbrown | Advanced / evaluation: Alternative reference only | Demonstrated gap |
| https://docs.copilotkit.ai/mastra/generative-ui/mcp-apps | Advanced / native MCP: Sandbox, consent, origin and tool allowlist | Cross-tenant and unsafe action denied |
| https://docs.copilotkit.ai/mastra/generative-ui/open-generative-ui | Advanced / evaluation: No arbitrary generated code in production | Security review before adoption |
| https://docs.copilotkit.ai/mastra/shared-state | MVP / existing draft owner: useAgent state/setState candidate; revisioned draft | No lost edits |
| https://docs.copilotkit.ai/mastra/shared-state/rendering-in-app | MVP / dashboard: Render same draft beside chat | Consistent state |
| https://docs.copilotkit.ai/mastra/shared-state/streaming | MVP / native stream: Apply ordered updates; preserve user edits | Reconnect converges |
| https://docs.copilotkit.ai/mastra/shared-state/agent-readonly | Core / context: Read-only authorized page context, no browser authority | Foreign ID denied |
| https://docs.copilotkit.ai/mastra/human-in-the-loop | Core / approval owner: Reuse native approval lifecycle | Reject and approve tested |
| https://docs.copilotkit.ai/mastra/human-in-the-loop/useInterrupt | Core / approval presentation: Evaluate installed hook for server-owned interrupt; not authority | Exact revision only |
| https://docs.copilotkit.ai/mastra/human-in-the-loop/headless | MVP / dashboard: In-page review presentation; no transient promise as durable approval | Refresh restores pending |
| https://docs.copilotkit.ai/mastra/human-in-the-loop/governed-actions | Core / server gateway: Native policy and audit; deny by default | No unauthorized effect |
| https://docs.copilotkit.ai/mastra/webmcp | Advanced / browser tools: Scoped read/navigation tools only initially; verify browser support | Consent and permission negative tests |
| https://docs.copilotkit.ai/mastra/threads-import | MVP / migration only: Authorized opt-in import; no second history | Dedup and tenant scope |
| https://docs.copilotkit.ai/mastra/background-tasks | Advanced / native routines: Reuse existing scheduler/run owner | Restart and cancel |
| https://docs.copilotkit.ai/mastra/multi-agent/subagents | Advanced / native delegation: Distinct specialist roles only when needed | No duplicate runs |
| https://docs.copilotkit.ai/mastra/intelligence/overview | Core / native threads: Verify entitlement, replay and retention | Actual hosted recovery |
| https://docs.copilotkit.ai/mastra/backend/copilot-runtime | Core / existing server: Reference existing runtime only | One runtime |
| https://docs.copilotkit.ai/mastra/backend/custom-ag-ui-agent | Core / shared Mastra: Reference only unless native adapter gap proven | Protocol contract |
| https://docs.copilotkit.ai/mastra/backend/agent-runner | Core / existing run owner: Verify run/stop lifecycle; no second registry | Exact run Stop |
| https://docs.copilotkit.ai/mastra/backend/self-managed-agents | Core / shared Mastra: Native registration and signed ingress | Unauthenticated denied |
| https://docs.copilotkit.ai/mastra/backend/ag-ui | Core / stream: Validate event lifecycle and state | Replay/order tests |
| https://docs.copilotkit.ai/mastra/runtime-server-adapter | Core / Hono runtime: Reference only; no Next.js route transplant | Existing runtime compatible |
| https://docs.copilotkit.ai/mastra/auth | Core / server identity: Verify real session and membership; no browser org trust | Org A/B isolation |
| https://docs.copilotkit.ai/mastra/deploy/agentcore | Advanced / reference only: Railway stays; no AWS migration | Separate approved need |
| https://docs.copilotkit.ai/mastra/inspector | Core / local QA: Use installed Inspector if supported; redact traces | Capture catalog and stream evidence |
| https://docs.copilotkit.ai/cookbook | All / find smallest compatible recipe | Pin source before use |
| https://docs.copilotkit.ai/reference/v2 | All / confirm installed exports and signatures | Typecheck |

## GitHub example adoption matrix

All supplied directories are candidate source references; exact file names, current availability and commit pins must be resolved before Ready. Do not claim example compatibility from main. For each: inspect README/package manifest, locate symbol with git grep, record commit permalink, compare installed APIs, copy only listed pattern, run checkpoint. Use COPY+CLEAN only for pure presentational components/tests; ADAPT for state/runtime integration; REFERENCE ONLY for alternative infrastructure.

| Source URL | Destination / exact search target / adoption | Do not copy / verification |
|---|---|---|
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra | Core private Planner and existing app renderer; locate useFrontendTool, useRenderTool, useAgent, agent registration and approval examples; ADAPT typed contracts | No sample runtime/auth; stream and exact approval tests |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/canvas/mastra | MVP creative brief/shoot canvas; locate useAgent and state update handlers; ADAPT draft state and edit UI | No demo persistence; concurrent edits/reload |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/canvas/mastra-pm | MVP campaign timeline and task list; locate canvas/task state and edit actions; ADAPT | No project-management backend; dates and revision checks |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/canvas | MVP canvas layout reference; locate panel composition; COPY+CLEAN pure layout if native primitives insufficient | No second shell; responsive/accessibility |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/shadcn | Core dashboard primitives; locate card/table/form components; COPY+CLEAN only compatible Base UI variants | No duplicate kit or tokens; design-system tests |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/a2a-a2ui | Advanced protocol reference; locate A2UI schema/transport | No A2A infrastructure unless required; native replay |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/v2 | Core API reference; locate current hooks and provider examples | No version upgrade by copying; installed typecheck |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/v1 | Historical migration reference only | No new v1 API |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/showcases | MVP visual reference; locate chart/table/artifact patterns | No demo data; source reconciliation |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations | Reference index for compatible framework examples | No extra agent framework |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples | Reference index; select minimal example | No wholesale clone |
| https://github.com/CopilotKit/open-multi-agent-canvas | Advanced multi-artifact UX reference; locate state ownership and delegation | No parallel runtime/router |
| https://github.com/CopilotKit/agents-everywhere-starter-kit | Advanced contextual assistant reference; locate page context and tool registration | No replacement app/auth |
| https://github.com/orgs/CopilotKit/repositories | Discovery only; check maintenance/license/version | No dependency without demonstrated gap |
| https://github.com/mastra-ai/template-genui-data-explorer | Advanced analytics; locate chart/table schemas and renderer | No duplicate runtime or database; reconcile metrics |

## Execution checkpoints and evidence

1. Baseline: inspect current Linear owner, primary PR, origin/main, worktrees, Graphify, installed package exports and lockfile, actual deployed release. Pin upstream references and exact destination symbols. PASS: version/source matrix. STOP: incompatible or unknown security boundary.
2. Native Core catalog: extend existing IPI-1508 fixtures; typed shoot summary, costs, shot list, references. PASS: valid/invalid payload, stable replay, theme/accessibility. STOP: second catalog or unsafe action.
3. Connect real Planner: use IPI-1552/1493/1494/1541; authorized tools, real six-look plan. PASS: exact totals, source evidence, signed actor. STOP: cross-tenant read or fabricated costs.
4. Approve and persist: IPI-1495/1551. PASS: exact revision, rejection, stale approval, concurrent retry, original actor binding, durable readback. STOP: unauthorized write.
5. Recover and certify: IPI-1496/1497/1509. PASS: refresh/restart, exact Stop, real A/B, dashboard readback, CI and staging SHA. STOP: fixture-only proof or missing approval.
6. MVP: reuse product owners one dashboard at a time; first Brand Brain then campaign/brief, assets. PASS: each real journey, source data, edit conflict, accessibility; each new screen has a docs/ passage, app/src/routes/-screen-guide.json entry and server how_do_i guide; each new job has a governed OpenBot tool; route-guide CI and stock AG-UI agent end-to-end proof pass per AGENTS.md. STOP: duplicate owner or unapproved scope.
7. Advanced: measured need, security/entitlement review, native-first comparison, small pilot and rollback. PASS: measurable benefit and safe cancellation; apply checkpoint 6 screen-guide, tool and stock AG-UI gates to every Advanced dashboard. STOP: speculative infrastructure.

Before implementation use existing Bun scripts from manifests; focused unit/contract tests, API/RLS/RPC tests where affected, lint/typecheck/build, authenticated browser E2E, exact-head required CI. Do not invent script names. Use a clean worktree under the configured sibling ipix-open-wt/ directory per [development.md](development.md). Preserve upstream examples. Before merge human approval of exact head; after approved deployment verify Railway SHA, health/logs, actual accounts, replay, one saved shoot, no cross-brand exposure. Roll back via prior approved release and compatible migrations, not destructive resets.

## Evidence and limitations

Reviewed live iPix main docs/README.md, AGENTS.md, engineering rules, development, app guidelines/design-system excerpts and two copilot source files; live Linear IPI-1425; open PR search found companion #76 and pilot #64. Firecrawl retrieved upstream architecture; CopilotKit Docs retrieved component/surface/tool descriptions; Context7 /copilotkit/copilotkit retrieved shared-state and interrupt examples (mixed frameworks). Other supplied URLs are mapped candidate references, not individually fetched or pinned. Local worktree, Graphify, exact installed versions, full example source, actual deployment and CI not verified in this documentation contribution. Superpowers skill not loaded. No production code, database, task priority/status/dependency or deployment changes. Reconcile this plan with existing owners and pin references before implementation; do not treat documentation as a release.
