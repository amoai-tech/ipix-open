# 11 — Chief of Staff and the iPix fashion AI team

**Status:** Proposed product and engineering plan for review; not a release, grant, new ADR or implementation approval.
**Date:** 2026-12-15. **Owners:** [IPI-1541](https://linear.app/amo100/issue/IPI-1541) (Core coordination), [IPI-1488](https://linear.app/amo100/issue/IPI-1488) (pilot), [OpenBot project](https://linear.app/amo100/project/ipix-openbot-d956647af610/issues).
**Baseline:** iPix main [716a7bb0](https://github.com/amoai-tech/ipix-open/commit/716a7bb0e099e9e40d417ea6f553ed3879a85f4f); legacy [13bf2af3](https://github.com/amoai-tech/ipixai/commit/13bf2af385ebbe68a78c652daf5cffa3db95df24). Latest stable upstream releases inspected: [OpenBot v1.2.22](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.22) (Dec 13) and [Mastra Core 1.89.0](https://github.com/mastra-ai/mastra/releases/tag/@mastra/core@1.89.0) (Dec 10). Latest is not installed/deployed proof. IPI-1541 reports v1.2.22 running and a synthetic native handoff PASS; not independently recertified here.
**Read first:** [engineering rules](engineering-rules.md), [ADR 001](adr/001-migrate-ipix-into-openbot.md), [feature catalog](01-openbot-feature-catalog.md), [roadmap](02-openbot-implementation-roadmap.md), [database plan](supa/03-Supabase-business-schema-plan.md), [app guidelines](../app-guidelines.md), [design system](../design-system.md) and [API/migration rules](../api-and-migrations.md).

## 1. Summary and smallest valuable product

Ask iPix is the one visible Chief of Staff: it understands a fashion team's goal, delegates bounded work, combines cited findings, shows decisions and missing information, and returns a reviewable result. It does not become the user's superuser. Humans own the creative and commercial decisions.

Core stays exactly three roles: Chief of Staff, Brand Knowledge and Production Planner. Prove a six-look shoot with a human-approved exact revision and durable save. MVP expands from the shoot into creative, content, assets and crew collaboration. Advanced adds governed commerce, publication, analytics and events. This plan proposes 13 logical roles (3 Core, 6 additional MVP, 4 additional Advanced), not 13 services or a commitment to launch 13 Bots. Content Planner is an explicit new logical role; stakeholder workspaces are permissions and skills first, not a separate Bot per person, provider or channel.

**Faster/better:** OpenBot native Bot handoffs, scoped skills, components, conversations, approvals, activities and routines; Mastra typed tools/workflows only for actual fashion business logic. Reuse one existing Production Assistant as the specialist entry point when supported; preserve existing Bot identity and history. No legacy production backend, second chat/router, blanket tools, duplicated memory, scheduler, approval engine or separate service per specialist. One approved private Planner service under services/ipix-planner/; extensions to that boundary require explicit architecture review, not silent service proliferation.

## 2. Current evidence versus proposal

| Item | Evidence and decision |
| --- | --- |
| Legacy actual agent | [runtime.ts](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/runtime.ts) registers only Production Planner as default, with brand-intelligence and shoot-plan-review workflows. ADAPT useful logic, not the old runtime. |
| Legacy planned agents | [IPI-1473](https://linear.app/amo100/issue/IPI-1473) specifies Concierge, Shoot Planner, Brand, Research, CRM, Ecommerce and Campaign. Legacy plan/spec review is not delivery. |
| Native seed | [agents.yaml](https://github.com/amoai-tech/ipix-open/blob/716a7bb0e099e9e40d417ea6f553ed3879a85f4f/config/ipix/agents.yaml) defines Production Assistant and Brand Knowledge; [skills.yaml](https://github.com/amoai-tech/ipix-open/blob/716a7bb0e099e9e40d417ea6f553ed3879a85f4f/config/ipix/skills.yaml) includes fashion research, creative brief, shoot plan and document skills. Chief of Staff is a reported runtime Bot, not a seed entry. |
| Current handoff | IPI-1541 / [IPI-1538](https://linear.app/amo100/issue/IPI-1538) record synthetic Chief of Staff → Production Assistant child run, matching persisted output and parent linkage. Real actor isolation/approval/recovery remains unproven. Compare apparent duplicate Production Assistants before any consolidation; no deletion or grant change now. |
| Planner | [PR #17](https://github.com/amoai-tech/ipix-open/pull/17) draft head bd4400c4a9f696f5355adc6c1cb7d45f9de7f41b at inspection: private compute files, Core 1.89.0 dependency, shootName and brief now present. No live specialist registration shown. Don't redo corrected compute or schema work; verify the actual new head before editing. |
| Identity | [PR #15](https://github.com/amoai-tech/ipix-open/pull/15) open; signed provenance blocker reported in Linear. [IPI-1504](https://linear.app/amo100/issue/IPI-1504) identity, [IPI-1492](https://linear.app/amo100/issue/IPI-1492) secure tools and [IPI-1505](https://linear.app/amo100/issue/IPI-1505) genuine QA identities remain acceptance gates. |
| Native adapter | [generic harness](https://github.com/amoai-tech/ipix-open/blob/716a7bb0e099e9e40d417ea6f553ed3879a85f4f/agent-mastra/src/mastra/index.ts) is reference only. Packaged server implementation cannot be assumed from frontend types. Verify exact released artifact, installed adapter and real run. |

## 3. Native-first architecture and delegation

```mermaid
flowchart TD
  U[Authorized operator] --> UI[Native OpenBot React and CopilotKit UI]
  UI --> G[OpenBot API and policy gateway]
  G --> C[Chief of Staff Bot]
  C -->|Allowed handoff| B[Brand Knowledge Bot]
  C -->|Allowed handoff| P[Production Assistant specialist]
  P --> M[Private Mastra Planner]
  B --> R[Authorized evidence tools]
  M --> T[Typed planning tools and workflows]
  R --> A[Trusted actor and domain authorization]
  T --> A
  A --> D[(Supabase business data)]
  T --> V[Reviewable structured proposal]
  B --> V
  V --> UI
  UI --> H{Human approves exact revision?}
  H -->|Reject| N[No business write]
  H -->|Approve| S[Authenticated domain action]
  S --> D
  D --> Q[Durable readback]
  Q --> UI
  G --> O[(Native OpenBot Postgres and Intelligence)]
  A --> F[Authorized Cloudinary references]
```

This is a target flow, not a live call graph. OpenBot routes named Bots with directional grants. Temporary helper subagents are not the same as independently configured Bots: helpers inherit bounded job context and the asking Bot's authority, not new permissions. Mastra subagents can be used within a specialist only for proven specialist complexity; never make another top-level Concierge.

| Primitive | Choose when | iPix example |
| --- | --- | --- |
| OpenBot Bot handoff | Stable specialist identity, separate role and grants | Chief of Staff asks Brand Knowledge, then Planner |
| Native helper/subagent | Independent read-only subtasks inside a single Bot's scope | Compare three public fashion sources; consolidate citations |
| Skill | Repeatable instructions; no new authority | /shoot-plan, /creative-brief, /content-calendar (proposed) |
| Tool | Typed operation with predictable inputs/results | Calculate coverage or retrieve approved brand facts |
| Mastra workflow | Ordered/branching business sequence, validated state and recovery | Brand research → draft → review; plan → review → exact commit |
| Native routine | Recurring read/check-in, explicitly opted in | Weekly upcoming shoots and missing approvals summary |
| Native component/artifact | Inspectable output and review | Shot list, contact sheet, creative brief, content calendar |

Use the v1.2.22 [configuration](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/configuration.md#one-bot-handing-work-to-another) and [architecture](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/architecture.md#one-bot-handing-work-to-another). Vendor defaults: BOT_HANDOFF_MAX_DEPTH=1, BOT_HANDOFF_MAX_PER_RUN=3; verify actual deployment; keep Core one-way Chief → two specialists, no reverse/cycles, only admins grant. Native helper defaults (10 concurrent, 100 per answer, 6 task helpers) are not iPix targets; leave helpers unavailable for Core unless needed and set smaller supported caps after eval/owner review. No model-generated permissions; no fallback around denial. Do not use helper fan-out to evade handoff limits. For a multi-domain MVP job beyond the cap, stage reviewable work in subsequent authorized turns; do not bypass caps.

## 4. Chief of Staff and specialist roster

| Phase / logical role | Features and example | Implementation choice and owner/dependency |
| --- | --- | --- |
| Core — Chief of Staff (Ask iPix) | Intent, scoped delegation, clarification, combined result, sources, decisions, risks, next step; “Plan six denim looks under USD 5,000.” | Existing native Bot + bounded policy, IPI-1541; no second supervisor |
| Core — Brand Knowledge | Approved DNA, product context, audience, visual guidelines, citations; “Which colors and crops are approved?” | Existing Bot; read only first. IPI-1494/1518; brand generation separate approved workflow |
| Core — Production Planner | Shoot type, deliverables, shot list, estimate, missing inputs; “Build six-look plan.” | Reuse Production Assistant + private Mastra, IPI-1493/1494/1495 |
| MVP — Fashion Research | Public trend/competitor analysis with source dates and confidence | Native research skill first; standalone Bot only for separate grants/workload; IPI-1510, legacy IPI-1477 |
| MVP — Creative Director / Campaign Planner | Brief, concept, moodboard, audience, channel objectives, launch strategy | Existing creative-brief skill first; IPI-42/1521, legacy IPI-1480 |
| MVP — Content Planner | Content pillars, reusable calendar, channel briefs, asset gaps, post variations, review | Skill under Creative Director first; distinct Bot only after recurring usage/evals; publishing remains separate |
| MVP — Asset Intelligence | Contact sheets, approved selections, QC, rights and crop suggestions, missing shots | Cloudinary delivery + authorized metadata; IPI-1069/1520/1392; human signs off |
| MVP — Talent & Studio Coordinator | Search authorized crew/studios, draft availability requests, compare quotes, call sheets | One coordinator with role-specific skills; IPI-1071/1522; no auto booking |
| MVP — CRM & Sales | Authorized contact/deal context, quote/follow-up drafts, client review | IPI-1070/1523, legacy IPI-1478; no unsolicited send |
| Advanced — Commerce | SKU/variant linkage, listing readiness, product copy from approved assets | IPI-1524, legacy IPI-1479; real catalog adapter and ownership |
| Advanced — Publishing | Previews, approved account/target/schedule, receipt, retry and reconciliation | IPI-195/1525; Postiz candidate; no model-triggered public post |
| Advanced — Analytics | Provider metrics, budget variance, attribution limits, recommended improvements | IPI-1073/1526; read-only routines first |
| Advanced — Fashion Events | Runway/event briefs, sponsor deliverables, contest logistics | Future approved domain scope; no speculative database or Bot |

Do not create separate Bots for Shot Planner, Video Planner, photographer, studio, stylist, Instagram, TikTok, etc. Shot and video planning are sub-capabilities of Production Planner. Stakeholder views are different projections of the same approved plan. Channel-specific skills produce content variations; one Publishing capability handles approved external effects. Promote a skill to a named Bot only when sustained usage, different least-privilege grants, ownership or measured routing quality justifies it.

### Chief of Staff operating policy (proposed, not runtime prompt)

1. Determine actor and authorized active brand/project through server evidence; never accept model/browser IDs as authority.
2. For a simple question, answer directly from authorized evidence. For a brand question ask Brand Knowledge. For a shoot ask Production Planner; brand-to-shoot uses brand result first. Delegate only necessary bounded work.
3. Send purpose, minimal approved context/record references, expected result schema, limits and correlation. Do not send secrets, raw JWTs to model, unrelated history or private brand information to public search.
4. Validate specialist response and provenance; mark confirmed, estimate, missing, denied, partial or failed. Do not turn an estimated quote, availability or draft into a fact.
5. Return one consolidated response in the parent conversation with review cards and source links. Ask only for missing decisive information; do not execute consequential actions.
6. On Stop/revocation/timeout, halt or cancel through native supported APIs; show partial result and do not silently retry a write. A retry uses the existing operation identity and rechecks actor, membership and revision.

Proposed response contract: request reference; task status; specialist identity; source references and timestamps; typed result; missing inputs; assumptions and estimates; proposed next actions; optional draft/revision reference. Parent/child run IDs link evidence only, never authorize. Validate structured outputs at trusted server boundaries; model text cannot create a record or declare success.

## 5. Shot Planner — one actual production plan

Distinguish shoot plan (what, why, budget, crew and timeline) from shot list (individual captures) and content plan (where and when approved media is used). Production Planner owns thematically related shot/video planning, not downstream public content scheduling.

| Feature | Minimum useful outcome |
| --- | --- |
| Inputs | Authorized brand, exact product/variant or look, shoot type, channels, brief, budget/currency, dates, references, location and constraints; unknowns explicitly marked |
| Deliverables | Required asset type, quantity, ratio, usage, channel and version; no hard-coded platform spec without verified source |
| Shot list | Stable shot reference, look/SKU, priority, framing/angle, pose/action, lighting, setup, background, props, channel coverage, estimated duration, captured/approved status |
| Video extension | Story beat, sequence, shot size, action, duration estimate, audio/voiceover, orientation, cutdown targets, consent/rights, captions and edit instructions |
| Schedule | Group by setup, look and crew constraints; setup/tear-down, breaks, buffers, dependencies; no invented availability |
| Budget | Itemized rates, hours, currency, subtotal, contingency and confirmed quote versus estimate; deterministic sum |
| Call sheet | Date/location/access, individual call times, crew, equipment, emergency details, schedule and approved contact visibility |
| On-set / post | Check off captures against authorized plan; missing shot/retake flags, upload and contact sheet, review and approve asset revision |
| Output | One validated structured draft, reviewable shot table, budget, coverage, gaps and assumptions. Core save only through existing approved contract. |

Example (synthetic): six denim looks × front, back, detail and lifestyle = 24 planned still captures. Add four vertical video clips in MVP only if budget/time permit. Proposed allocation: photo 1,600; studio 700; models 1,100; stylist/HMU 600; post 400; contingency 300 = USD 4,700 estimate; not actual vendor quotes. 300 remains against 5,000. A 24-capture list is not a claim of 24 approved assets or every platform format. Human confirms rights, actual quotes and coverage.

Reuse [legacy tools](https://github.com/amoai-tech/ipixai/tree/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/tools) recommendShootType, planDeliverables, generateShotListDraft, estimateShootBudget, composeShootPlan; COPY+CLEAN deterministic computation from PR #17. ADAPT the typed result, request-scoped readers and approval boundary. Do not copy old Next.js APIs, broad agent grants or memory defaults. Review the project's fashion-production skill and shot-list template.

```mermaid
flowchart LR
  I[Brand and brief] --> D[Channel deliverables]
  D --> S[Shot and video list]
  S --> B[Budget and schedule]
  B --> R{Producer reviews}
  R -->|Edit| S
  R -->|Reject| X[No save]
  R -->|Approve| V[Server checks revision and actor]
  V --> W[Save once and read back]
  W --> C[Call sheet and capture checklist]
  C --> A[Asset upload and QC]
  A --> G{Coverage complete?}
  G -->|No| T[Retake proposal]
  G -->|Yes| P[Approved assets for content]
```

References (MODEL, not copy): [Milanote photoshoot plan](https://milanote.com/guide/photoshoot), [StudioBinder photo call sheets](https://www.studiobinder.com/photo-call-sheet/). Their brief, moodboard, shot list, call sheet and contact-sheet patterns support the workflow; iPix must retain its own authorization, IDs and business truth.

## 6. Content Planner — connect the shoot to marketing

**MVP:** Plan and preview only; no automatic publishing. The approved campaign objective, audience, product and visual direction define content pillars; map approved assets and usage rights to each content item. A missing asset generates a shot request proposal for Production Planner, not an invented image or direct booking. Store approved content plans only when the domain owner confirms a canonical contract; otherwise use a labeled draft artifact. Do not invent a content table before reviewing IPI-1521/1525.

| Feature | Example |
| --- | --- |
| Calendar | Two-week campaign calendar; teaser, launch, styling, behind-the-scenes and reminder |
| Channel strategy | Instagram carousel, Reels/TikTok vertical storyboard, YouTube Shorts cutdown, Pinterest lookbook, email and ecommerce hero; enable only supported connected accounts |
| Asset reuse | Link the same approved denim hero asset version to multiple permitted formats; verify crops/rights before adaptation |
| Content briefs | Topic, hook, CTA, audience, format, target date/timezone, product/asset IDs, required disclosures, approval state |
| Copy and variants | Brand-safe caption, alternative hooks, alt text, subtitles and localization; marketer edits before approval |
| Coverage | Flag missing vertical movement clip, missing size/variant image or expired usage rights |
| Preview | Visual calendar, channel-specific preview, exact revision comparison and explicit account/target |
| Advanced handoff | Approved publication request → Postiz or approved provider → receipt/status → reconciliation → analytics; no publishing from draft or unverified provider response |

Illustrative week (draft only):

| Day | Channel / purpose | Source |
| --- | --- | --- |
| Mon | Instagram carousel: collection teaser | 3 approved stills |
| Wed | TikTok/Reels: styling transition | 1 approved vertical clip; missing → propose capture |
| Fri | Ecommerce hero + email: launch | Approved hero crop and actual product variant |
| Sun | Pinterest lookbook: inspiration | Approved imagery and usage rights |

Use [Postiz product](https://postiz.com/) and [calendar/approval description](https://postiz.com/about) as provider patterns, not a verified iPix integration or promise all channels are supported. Verify the current API/MCP scopes, channel media constraints, account ownership, draft semantics, schedule/timezone and receipts under IPI-195 before connecting real accounts. Use official platform-specific specs when each adapter is implemented. Prefer existing [channel preview IPI-338](https://linear.app/amo100/issue/IPI-338) and [campaign copy IPI-77](https://linear.app/amo100/issue/IPI-77), not parallel implementations.

```mermaid
flowchart TD
  A[Approved campaign and assets] --> C[Content Planner draft]
  C --> M{Assets and rights valid?}
  M -->|Missing| S[Propose shot request]
  S --> C
  M -->|Yes| K[Calendar and channel previews]
  K --> H{Marketing approves exact post?}
  H -->|Edit| C
  H -->|Reject| X[No publication]
  H -->|Approve| V[Revalidate actor account version and rights]
  V -->|Advanced only| P[Governed publisher]
  P --> R{Provider confirms receipt?}
  R -->|Yes| L[Record receipt and status]
  R -->|Unknown or error| E[Reconcile before retry]
  L --> T[Read verified metrics]
```

## 7. Stakeholders, collaboration and access

Stakeholders are humans with different roles and scopes, not interchangeable agents. First build role-filtered projections from canonical records with server-enforced assignment/organization access. External invitations, signed media URLs and expiration/revocation require approved contracts. Never expose contact sheets, call-sheet contacts, finances, customer prompts or other client data simply because a user is a project collaborator.

| Stakeholder | What they see / do | AI assistance / boundaries |
| --- | --- | --- |
| Brand owner / executive | Approve DNA, budget, campaign, rights and final deliverables; review results | Chief of Staff summarizes decisions; no AI final approval |
| Producer | Manage assigned shoots, quotes, dependencies, call sheet and approvals within role | Planner drafts plan and flags blockers; no automatic booking |
| Creative director / stylist | Approved brief, moodboard, looks and visual references; suggest changes | Creative Director skill; no unrelated finance/CRM |
| Photo studio manager | Assigned shoot date, setup, equipment, capacity, quote and access requirements | Talent/Studio Coordinator drafts availability request; confirmed status only from real quote/response |
| Photographer | Assigned shots, reference images, lighting, capture checklist, upload and selects | Shot Planner skill; no full brand CRM or unassigned client data |
| Videographer / editor | Assigned storyboard, shot sequence, sound, versions and cutdowns; upload review | Video planning skill; no private other-crew contacts beyond need |
| Model / HMU / stylist | Own call time, wardrobe/look, assignment and approved logistics | Role-specific checklist; limited contacts, no budget unless explicitly authorized |
| Social media manager | Approved assets, content calendar, caption drafts, preview and account-scoped approval | Content Planner; publish only through separately authorized Advanced action |
| Ecommerce manager | Exact authorized SKU/variant, approved PDP imagery and proposed product copy | Commerce read/preview; provider owns inventory/price truth |
| Client reviewer | Expiring access to specific deliverables and feedback/approval if assigned | No access to underlying AI threads, internal notes or other clients |
| Administrator | Native grants, policies, app connections, activity, identity mapping | Admin is a human permission role, not a Chief of Staff capability |

**Journey A — studio:** Producer requests a quote → coordinator prepares requirements with agreed date/setup → human sends authorized request → studio confirms quote/availability → producer approves booking through future owner workflow → receipt/readback. Never mark booked from an email draft. Core only supplies requirements.

**Journey B — photographer/videographer:** Authorized assigned crew opens shoot → reads filtered call sheet and shot/video list → checks capture coverage → uploads to Cloudinary via authorized flow → producer approves asset version → content team sees approved versions. Missing shot remains flagged. MVP, not Core acceptance.

**Journey C — social team:** Select approved campaign and assets → Content Planner suggests channel calendar → marketer edits copy and preview → reviewer approves exact draft → Advanced publisher executes only verified account action → provider receipt and analytics. Failed or uncertain receipt is not success.

**Journey D — brand owner:** Ask Chief “What can launch this week?” → gather approved production/content status → show missing assets, owner, deadlines and decisions → human chooses changes. Advanced weekly native check-in can produce read-only report; do not auto-reschedule or spend.

## 8. Front end — native surfaces before custom pages

Use native React/Vite OpenBot conversations, Bots/Setup, Apps, Skills, activity and component catalog. Retain one Ask iPix entry point; authorized specialist direct conversation can remain available without a second mandatory agent picker. Current source references (verify exact shipped version): app/src/lib/copilot/provider.tsx, app/src/lib/copilot/a2ui.ts (OPENBOT_UI), gallery-registry.ts, gallery-tools.tsx, handoff-tool.tsx, approval-tools.tsx. Read app guidelines and design system; use semantic tokens only, keyboard access, light/dark and 390px mobile. Existing native catalog first under config/ipix/catalog/; specialized editing only after gap proof. No bespoke CopilotKit provider, competing chat, generic document editor or recreated dashboard suite.

| Surface | Core | MVP/Advanced extension |
| --- | --- | --- |
| Ask iPix conversation | User prompt, progress, source links, handoff outcome, error/retry/Stop | Multi-domain results, stakeholder summaries |
| Brand card | Approved DNA summary and missing evidence | Editable new DNA draft and citations |
| Shoot plan card | Looks, deliverables, shot rows, budget, assumptions, edit/review | Setup grouping, storyboard, call sheet, capture progress |
| Approval card | Exact version, edit/reject/approve, resulting saved ID | Content, asset, booking and publication-specific reviews |
| Dashboard / calendar | Existing shell and link to saved shoot | Production calendar, content calendar, assignments and approved assets |
| Stakeholder view | Out of scope for pilot | Authorized task list, filtered schedule, upload/review, expiry |
| Activity | Actual parent/child run result and readback | Provider receipts and routine status |

Wireframe (concept only):

```text
Desktop: native nav | active brand / shoot draft | Ask iPix conversation
                     shot table + reference grid   Chief: plan ready
                     budget and missing inputs     Brand / Planner results
                     [Edit] [Reject] [Review]     sources and next action

Mobile: native conversation
        brand selector / current scope
        summary → expandable shots → budget → missing inputs
        review exact revision → confirm / reject
        persistent saved/readback status
```

Rendering is never authorization. Show distinct loading, partial, missing, denied, failed, canceled, needs-review, approved and saved states. An approval UI interaction alone must not trigger domain writes without the server contract. Never show “saved”, “booked”, “published” until canonical readback/receipt. Stream must not overwrite user edits; stale revision must produce conflict with clear refresh/review path.

## 9. Back end, data and approvals

OpenBot native Hono/API + CopilotKit/AG-UI handles conversational work, governed apps/tools, Bot identity, native operational Postgres, Intelligence and activity. Private Mastra service owns deterministic computation, scoped specialist logic and workflow checkpoints as required. Supabase Auth + RLS + authorized server reads/writes own fashion truth; Cloudinary owns bytes/transforms with authorized asset metadata in Supabase. Railway owns deployed services. Keep native Postgres/Intelligence separate from business data; no legacy production dependency.

**Critical trust boundary:** A managed harness key authenticates a service, not the end-user. Verify supported trusted actor propagation for external AG-UI and MCP separately. Per-run guidance role/tool context is instruction, not authority. Every private tool/read/write resolves current actor, organization, assignment and resource permission independently; membership revoked mid-run stops new access. Native host-user MCP exchange is a candidate only where supported and verified; do not assume it covers direct AG-UI requests. No model-provided IDs, browser organization header, shared token, email-only identity, thread ID or AI message proves authorization. Deny by default. Keep external tools read-only unless separately governed; avoid public transmission of private records.

**Data ownership:** Core identity, brand, shoot, approved reference and media contracts remain IPI-1516/1517/1518/1520/1532; current deployed migration state is not verified by this plan. MVP campaign/brief/moodboard, crew/booking, CRM owners IPI-1521/1522/1523; Advanced commerce/publishing/metrics IPI-1524/1525/1526. Do not create duplicate agent, memory, approval or planning tables. If exact content/assignment fields are absent, domain owner proposes the smallest compatible schema change after read-only verification.

```mermaid
sequenceDiagram
  actor U as Producer
  participant O as OpenBot
  participant C as Chief of Staff
  participant B as Brand Knowledge
  participant P as Private Planner
  participant S as Authorized domain action
  participant D as Supabase
  U->>O: Plan six looks
  O->>C: Authenticated conversation
  C->>B: Bounded handoff
  B-->>C: Approved evidence or explicit denial
  C->>P: Scoped specialist request
  P->>S: Resolve actor and authorized inputs
  S->>D: Tenant-scoped reads
  D-->>S: Evidence or denial
  alt Authorized
    S-->>P: Real inputs
    P-->>C: Validated draft and assumptions
    C-->>O: Consolidated proposal
    O-->>U: Editable review
    alt User approves exact revision
      U->>O: Explicit approval
      O->>S: Approved artifact and revision
      S->>S: Reauthorize and validate exact revision
      S->>D: Idempotent transaction
      D-->>S: Canonical saved record
      S-->>O: Readback
      O-->>U: Saved confirmation
    else Reject or stale
      O-->>U: No write or review conflict
    end
  else Denied or unavailable
    S-->>P: Denial or missing inputs
    P-->>C: No bypass and no fake result
    C-->>O: Honest partial or refusal
  end
```

Illustrative contract, not actual endpoint names. Approval binds exact artifact, revision/hash, action, resource, organization, authorized actor and expiry; server validates revision and authorization again in transaction. Use existing idempotency mechanism and save contract. Duplicate/replay returns same record only when authorized and same operation; conflicting payload rejects. Reject/edit/expiry revocation causes no canonical write; an edit invalidates prior approval. Native computer/tool approval is not automatically a domain approval. For provider timeout after possible effect, reconcile provider receipt before retry; no blind publish/pay/booking retry.

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Review
  Review --> Draft: Edit creates new revision
  Review --> Rejected: Reject
  Review --> Approved: Human approves exact revision
  Approved --> Review: Stale or expired
  Approved --> Denied: Authorization revoked
  Approved --> Executing: Server validates
  Executing --> Saved: Commit and readback
  Executing --> Unknown: Timeout or lost response
  Unknown --> Saved: Reconcile existing operation
  Unknown --> Executing: Proven no effect and authorized retry
  Rejected --> [*]
  Denied --> [*]
  Saved --> [*]
```

## 10. Latest platform features and adoption

Sources are upstream capability evidence, not entitlement or runtime proof. Use exact installed exports/lockfile, vendor release notes and authenticated tests; current docs can describe newer APIs. Context7 resolved /mastra-ai/mastra and /copilotkit/copilotkit; its 1.89.0 version-specific lookup fell back to current docs. Mastra Docs and CopilotKit Docs corroborate suspend/resume and GenUI concepts. Do not paste example credentials, auto-approval logic or APIs that are not installed.

| Capability | iPix use | Decision / gate |
| --- | --- | --- |
| OpenBot v1.2.22 native directional handoffs and helpers | Chief requests two named specialists; independent public research later | Core handoff; MVP bounded helpers only; verify admin grants and child run evidence |
| Role and tool run guidance | Connect external Mastra specialist | Core. [Framework guide](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/agent-frameworks.md#mastra) documents @ag-ui/mastra 2.1.0+ receiver path. Check actual bundled version; do not double inject. Native capabilities endpoint behind same auth; older adapter uses documented fallback only if needed. Verify role + tool guidance exactly once every model run including continuation after tool result; not authority. |
| Native component catalog and AG-UI | Standard cards, tables, gallery and review | Core. [Architecture](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/architecture.md#components); catalog grants; only extend on gap |
| Native skills, apps/MCP, policies | Fashion research/document retrieval, narrow authorized iPix tools | Core read-only; [configuration](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/configuration.md#tenant-package); skills do not grant permissions |
| Native conversations, memory, artifacts, activity | Recover plan and cite evidence | Core; approved business truth remains Supabase; isolated specialist storage; disable unreviewed learning |
| Native routines, task threads and channel connectors | Weekly missing-deliverable check-in, approved collaboration | MVP/Advanced conditional; verify edition/license/feature flags/consent; no new scheduler or external messaging in Core |
| OpenBot v1.2.22 release improvements | Safer destructive UI confirmations, unattended-run limits, lower server memory and scheduled work spreading | Reuse released behavior; these are operational improvements, not proof of iPix HITL or security |
| Mastra typed tools, schemas, workflows | Deterministic deliverables, budgeting, structured draft and recovery | Core; [tools](https://mastra.ai/docs/agents/using-tools), [workflows](https://mastra.ai/docs/workflows/overview), [request context](https://mastra.ai/docs/server/request-context). Prove installed API and schema before using |
| Mastra suspend/resume and approvals | Pause reviewable operation, resume safely | Core where existing approved contract needs it; [Mastra HITL](https://mastra.ai/docs/agents/human-in-the-loop), [CopilotKit interrupts](https://docs.copilotkit.ai/human-in-the-loop/useInterrupt). Prefer native OpenBot approval surface where compatible; avoid dual approval engine |
| Mastra Core 1.89.0 run-level pinning | Consistent model route on evented/durable execution and resume | Candidate for specialist recovery; not automatic proof for plain agents or OpenBot. [release](https://github.com/mastra-ai/mastra/releases/tag/@mastra/core@1.89.0) |
| Mastra 1.89.0 gateway credit awareness | Better exhausted-provider error if using Mastra Gateway | Optional, only if actual gateway used. OpenBot model connection may differ |
| Mastra 1.89.0 Playground tool approval card | Reference for approval UX | Reference only; Playground changes are not OpenBot UI features. No Always Allow for consequential business actions |
| Mastra evals/observability | Routing, output quality, cost/latency, source grounding, security regressions | Focused evals in existing CI; verify package compatibility, including 1.89.0 eval reporter import change; no new trace infrastructure without gap |
| Mastra durable agents/background tasks, advanced memory, Factory, sandboxes | Long-running post-production or research | Defer; first prove native OpenBot routines/recovery and actual need. Factory is not needed for fashion planning; no second generic harness, memory engine or browser sandbox |

Main upstream documentation is a moving research reference; use matching tag/commit for implementation: [agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md), [architecture](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md), [configuration](https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md), [deployment](https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md). Release pages: [OpenBot](https://github.com/CopilotKit/OpenBot/releases), [Mastra](https://github.com/mastra-ai/mastra/releases). Current frontend docs: [GenUI](https://docs.copilotkit.ai/concepts/generative-ui-overview), [Mastra integration](https://docs.copilotkit.ai/mastra), [AG-UI](https://docs.ag-ui.com/). Exact release-guidance example: [AG-UI Mastra README at 96caee88](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md#per-run-guidance).

## 11. Delivery roadmap and implementation reference mapping

No new tickets or reprioritization in this document. Use existing owners; later roles need owner-approved scoped application tasks, not merely database migrations. Do independent synthetic work now; gate real customer activation on identity/isolation. Each row is a proposed destination and stop condition, not an instruction to edit another team's in-flight PR without coordination.

| Step / phase / owner | Destination, exact reference and reuse | PASS / STOP |
| --- | --- | --- |
| C1 IPI-1541/1491 | ADAPT existing config/ipix/agents.yaml, skills.yaml, existing Chief profile; [v1.2.22 handoff setup](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/configuration.md#one-bot-handing-work-to-another). Compare duplicate candidate, preserve stable IDs/history; no new router. | One canonical entry and bounded direction; existing child-run evidence reused. STOP unapproved grant/delete or unsupported topology. |
| C2 IPI-1492/1504/1505 | REFERENCE ONLY [v1.2.22 embedded sign-in and MCP user auth](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/configuration.md#embedded-sign-in), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security). Reuse native auth and authorized domain boundary, not shared service token as actor. | Two real QA identities; same-org and cross-org tests incl revocation. STOP unverified actor, entitlement or topology. |
| C3 IPI-1493 | COPY+CLEAN [PR #17](https://github.com/amoai-tech/ipix-open/pull/17/files) services/ipix-planner/src/compose-shoot-plan.ts, plan-schema.ts and existing planning functions/tests; ADAPT private agent registration and request-scoped readers; [native Mastra guide](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/agent-frameworks.md#mastra), [legacy agent](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/agents/production-planner.ts). | Validated real six-look draft; actual installed adapter sends guidance once, continuation/Stop. STOP if identity or storage uncertain. |
| C4 IPI-1494/1518/1520 | ADAPT authorized reference/brand readers, existing [shoot RPC source](https://github.com/amoai-tech/ipix-open/blob/716a7bb0e099e9e40d417ea6f553ed3879a85f4f/supabase/schemas/05_shoot_functions.sql); no speculative product schema. | Approved evidence and real reference IDs; denial and no-data paths. STOP if schema/permissions not ready; use isolated fixtures only. |
| C5 IPI-1508/1538/1509 | ADAPT config/ipix/catalog and native app/src/lib/copilot/a2ui.ts, gallery and handoff display; [native components](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/architecture.md#components), [GenUI](https://docs.copilotkit.ai/concepts/generative-ui-overview). Do not copy old Next UI. | One native conversation, validated result, edit and errors/recovery, 390px, accessibility. STOP if duplicate renderer needed without evidence. |
| C6 IPI-1495/1496 | ADAPT existing exact-revision domain approval writer and native review; [Mastra HITL](https://mastra.ai/docs/agents/human-in-the-loop), [CopilotKit interrupts](https://docs.copilotkit.ai/human-in-the-loop/useInterrupt). Existing save contract only. | Reject=0 writes; edit invalidates old revision; double click=1 record; restart/Stop/denial and readback. STOP stale approval or unverified persistence. |
| C7 IPI-1497/1490/1540/1514 | REFERENCE ONLY [signed deployment guide](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/deployment.md), existing Railway services and upstream automation. No new deployment platform. | Exact CI head, signed release/source/image identity, authorized rollout, health/logs, real pilot and rollback. STOP unmet gate. |
| M1 IPI-1510/42/1521 | ADAPT research/creative-brief skills; source legacy IPI-1477/1480. Add content calendar draft skill after owner approval; [Postiz calendar](https://postiz.com/about) MODEL only. | Cited research, campaign draft, calendar linked to approved assets, no publication. |
| M2 IPI-1069/1392/1520 | ADAPT existing Cloudinary references/gallery; [Cloudinary docs](https://cloudinary.com/documentation) and [native components](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/architecture.md#components). | Exact asset version/rights, restricted uploads, coverage gaps and QC review. |
| M3 IPI-1071/1522/1070/1523 | MODEL [call sheet](https://www.studiobinder.com/photo-call-sheet/) and [photoshoot](https://milanote.com/guide/photoshoot); adapt approved domain records, role-filtered assignments and quote drafts. | Crew only sees assigned project, no fake availability or unapproved send/book. |
| A1 IPI-1524/195/1525/338 | ADAPT approved product/variant adapter and publication contract; [Postiz](https://postiz.com/) reference only until actual API/provider scope certified. | Exact target/rights/revision, one provider receipt, reconcile unknowns; no auto publish. |
| A2 IPI-1073/1526 and future events | ADAPT provider metrics, native routines only if consented; [architecture routines](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/architecture.md#routines). Events require separate approved domain scope. | Real metrics provenance, limited read-only check-in, no fabricated ROI/attendance. |

Legacy migration: IPI-1474/1475 → 1541; 1482 → 1493; 1476 → 1494/1518; 1477 → 1510; 1478 → 1070/1523; 1479 → 1524; 1480 → 42/1521; 1481 → 1497. IPI-1473 remains reference. Do not close legacy work merely because a new plan mentions it.

## 12. Acceptance matrix and production release gate

| Test | Expected proof |
| --- | --- |
| Simple request | Zero unnecessary specialist handoffs |
| Brand lookup | One correct child run, real source, no fabricated DNA |
| Shoot + brand | Bounded allowed delegation, validated result, persisted parent/child linkage; no duplicate run |
| Wrong org / external crew / revoked user | Deny all unauthorized resources, memories, media and tool calls, including direct endpoint and continuation |
| Prompt injection / malicious tool result | Untrusted content cannot change roles, grants, scope or execute privileged operations |
| Missing channel specs / quote / rights | Explicit unknown/estimate, no invented provider data |
| Edit/reject/approve | Exact reviewed revision, reject zero writes, one save and readback, stale/double/replay denied or idempotent |
| Stop / timeout / refresh / restart | No lost final result, no runaway, no duplicate effect; clear partial state |
| Provider uncertain outcome | Reconcile operation before retry; no fabricated receipt |
| Native UI | Existing chat unaffected; keyboard/focus, 390px, desktop, light/dark, safe output |
| Evals | Labeled intent cases, expected tool choice, schema validity, grounded citations, negative cases, cost/latency baseline; no numeric KPI invented |
| Release | Signed artifact, exact commit CI, real QA actors, health/logs, safe rollback; explicit human merge and production permission |

Run cheapest proof first: static/Markdown and diagram parse for this document; focused Planner tests and actual package scripts for implementation; authenticated integration/RLS; types/lint/build; browser E2E; exact deployed SHA and live acceptance. Inspect worktree scripts before choosing test commands, don't invent commands. At implementation use the existing Bun scripts and target the owning service; never install a second test stack merely for a plan. Docs-only PR does not require a new customer migration or deploy. Do not mark IPI-1541 Done until its original gates pass. Preserve original acceptance checklist.

## 13. Operating model and next action

Core delivery is unchanged: complete the existing Chief of Staff, private Planner, actor/authorized data, native UI, exact review/save and pilot owners. Proposed MVP/Advanced work is a product backlog for approval, not authorization to create Bots, grant tools, add tables, book services or publish. Use native dashboard/configuration before custom code; run evidence, not assistant prose, establishes success.

Review limitations: this document is based on current GitHub sources, live Linear IPI-1541 and earlier project audit, public releases, upstream docs at v1.2.22, Mastra Docs, CopilotKit Docs, Context7 (current-doc fallback), Firecrawl and industry workflow references. Railway, real two-customer access, hosted Supabase schema and external channel permissions were not independently recertified. Product quantities, estimates, roles, labels and future sequencing are proposed examples. No new production capabilities are certified by this plan.
