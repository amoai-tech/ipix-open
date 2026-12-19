# 01 — OpenBot features and fashion use cases

**Status:** Research and reuse plan, not an implementation or release approval.
**Owner:** [IPI-1489](https://linear.app/amo100/issue/IPI-1489); [live roadmap](https://linear.app/amo100/view/ipix-open-e511a4531c9d).
**Snapshot:** 2026-12-06 (Bogotá). [iPix main 7e80e73f](https://github.com/amoai-tech/ipix-open/commit/7e80e73fb877934255d6906f7b9e32947739fb4a), OpenBot v1.2.7, [recorded upstream 843b8029](https://github.com/CopilotKit/OpenBot/commit/843b8029f210eee732b52f9458e4b23582111d44), CopilotKit React 1.88.0 (v2 entry points), AG-UI core 1.0.2, Mastra Core 1.87.0 / CLI 1.41.0, Bun 1.4.3. Latest stable upstream inspected: [v1.2.12](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.12), [source 91145953](https://github.com/CopilotKit/OpenBot/commit/91145953e00c36cc91876de6c168b05c11f79d33). Recheck main, deployed SHA, actual image and installed adapter before implementation.

## 1. What is OpenBot and why use it?

OpenBot supplies the shared AI workplace. iPix supplies real fashion business data and specialist workflows. The upstream guide describes eight native primitives: conversations and routines (work), memory and skills (learn), apps and computer (use), approvals and activity (govern). Bot setup, team administration and the vault configure these capabilities; artifacts and interfaces are outputs of work, not another business database.

Example: a producer asks for a six-look summer campaign. Brand Knowledge reads authorized guidelines, Production Assistant prepares a draft, a connected Mastra Planner calculates the shot list and budget, and the producer approves the exact revision. iPix stores one canonical shoot in Supabase and delivers authorized media through Cloudinary. The assistant cannot book, publish, pay or delete by itself.

**Source:** [official OpenBot docs index](https://github.com/CopilotKit/OpenBot/tree/main/docs) (moving research reference), [eight primitives at v1.2.12](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/how-openbot-works.md).

### Reading the catalog

- **Core** = first secure photoshoot journey; **MVP** = next customer value; **Advanced** = optional after evidence and explicit scope.
- **Baseline** = upstream capability in or before v1.2.7, not proof it is enabled in iPix. **Candidate** = newer v1.2.8–12; do not use before approved upgrade and exact-version proof. **Conditional** = entitlement, edition, configuration, grants or provider required. **Spec-only** = not shipped server behavior.
- Value scores /100 are subjective planning estimates (business impact, reuse, first-pilot relevance), not measured speed or readiness. Do not add scores to acceptance criteria.
- All examples are proposed use cases, not demonstrations of deployed iPix. Sources are release notes and documentation; confirm runtime capability and actual consumer before committing scope.
- Read [engineering rules](engineering-rules.md), [ADR 001](adr/001-migrate-ipix-into-openbot.md) and [implementation plan](02-openbot-implementation-roadmap.md) before coding.

## 2. Core: one secure AI workspace

| Capability | Availability / value | Fashion example | Best use / acceptance proof |
| --- | --- | --- | --- |
| Native workspace, Bot setup, team and individual visibility | Baseline · 97 | A producer uses Production Assistant and Brand Knowledge | Preserve stable seed IDs, config/ipix; two starts do not duplicate Bots. Certify team grants and private conversations. IPI-1491 |
| Native chat, streaming, files, voice where supported | Baseline / conditional · 96 | Ask for a six-look shoot, attach a brief, see work stream | Use existing conversation UI and API, not another chatbot. Verify refresh, resume, mobile, unsupported provider states. IPI-1496/1509 |
| Embedded sign-in | Candidate 1.2.8 · 99 | Sign in with Supabase then enter the AI workspace without another prompt | Evaluate native signed assertion exchange first; issuer/JWKS/audience/origins, account and organization mapping, expiry/signout/identity switch. IPI-1504 |
| MCP host-user token exchange | Candidate 1.2.9 · 99 | Brand A reads its catalog; Brand B gets denied | Native hostToken on supported MCP app, trusted token endpoint, verified identity and RLS; not proof of direct AG-UI identity. IPI-1492/1494 |
| Native Bot roles and remote AG-UI registration | Baseline · 98 | Production Assistant invokes a real private Mastra Planner | Reuse native discovery/transport; verify roster, exact per-run role and tool guidance, grants and isolation. IPI-1493 |
| Knowledge and public research | Baseline / conditional · 95 | Compare seasonal trends and quote approved brand guidelines | Use authorized docs and native Parallel/Exa/Firecrawl search/fetch; evidence and citations, no invented scores. IPI-1510/1518 |
| Skills and reusable methods | Baseline · 94 | /shoot-plan consistently prepares looks, deliverables and assumptions | Version reviewed skills in config/ipix; skills are instructions, not privileges. IPI-1491/1510 |
| Native A2UI/generative UI and gallery | Baseline · 98 | Editable budget, shot cards, table and image shortlist | Reuse OPENBOT_UI, gallery and existing provider. Verify authorized tool output, invalid inputs, draft edits, refresh and accessibility. IPI-1508/1454 |
| Published Playground rendering and native guidance | Candidate 1.2.8–9 · 98 | AI chooses a useful budget table or chart, plain prose otherwise | Test authorized published component, denied component and guidance exactly once; not an arbitrary code execution surface. IPI-1508 |
| Native review/approval interface | Baseline; candidate 1.2.12 improvements · 98 | Edit the brief, inspect action and approve or reject | Native interaction first; server checks exact current revision and role, saves once via domain transaction. Never use an always-allow rule for consequential actions. IPI-1495 |
| Native activity and audit | Baseline; candidate 1.2.10 stronger coverage · 96 | See which operator approved or denied a shoot | Native action trail plus durable domain approval/receipt. Verify failed or denied calls and actor type, no secret or cross-brand leak. IPI-1495/1496 |
| Conversation recovery, progress and Stop | Baseline 1.2.3–6; candidate 1.2.8–12 · 97 | Resume a research run after losing network; stop a draft | Reuse run IDs, native snapshots and cancellation. Test Stop, reconnect, approval continuation, retry and no duplicate writes. IPI-1496 |
| Tenant security, per-Bot grants and boundaries | Baseline; candidate Cedar 1.2.10–12 · 99 | Research Bot cannot read another brand or publish | Native controls supplement server membership and RLS; deny broad tool access and test direct bypass. IPI-1492/1504/1510 |
| Native operational storage and upgrade controls | Baseline · 99 | Conversation history survives an approved upgrade | Keep native PostgreSQL separate from business Supabase; signed image, exact fork SHA, isolated backup/restore, licensed staging, human release. IPI-1490/1497 |

## 3. MVP: deliver useful fashion work

| Capability | Availability / value | Fashion example | Best use / acceptance proof |
| --- | --- | --- | --- |
| Image generation and edits in chat | Baseline 1.2.4 / conditional · 95 | Generate four denim creative directions and edit a reference | Configure approved image provider; label AI-generated concepts; rights review, output version and consent before Cloudinary promotion. IPI-158/1392 |
| Versioned artifacts (documents, slides, sheets, pages) | Baseline 1.2.5 / conditional · 97 | Create a campaign proposal, revise it, export PDF/Word/Markdown or presentation | Native artifact store requires dedicated versioned object bucket and isolated artifact origin; verify enabled formats and access controls. Do not duplicate a generic document editor. IPI-42/1509 |
| Artifact comments, sharing, version history | Baseline 1.2.5–6 / conditional · 94 | Creative director comments on v2 of a moodboard | Default private/organization access; test version readback, revoked share and no unsafe public link. Domain approval binds exact business revision. IPI-42/158 |
| Interactive page artifacts | Baseline 1.2.5 / conditional · 91 | Prototype a brand DNA overview or interactive production budget | Use native page artifact design system for exploratory views; real dashboard reads authorized typed business APIs; do not let page scripts bypass controls. IPI-1354/1451 |
| Memory and user-confirmed learning | Baseline memory; candidate 1.2.10 confirmation · 96 | Remember approved brand tone and preferred lighting | Memory is not brand truth; confirm learned facts, keep personal/Bot/org scopes, check revocation and no cross-brand leakage. IPI-1496/1518 |
| Routines, goals and check-ins | Baseline; candidate 1.2.12 timezone · 93 | Weekly competitor brief, daily shoot deadline check-in | Native routine, explicit owner/scope, schedule/timezone, notify-only default, stop/disable and dedup; respect documented limits and missed windows. IPI-1510/1172 |
| Long-run checklist / update_plan | Candidate 1.2.8 / tool capability · 94 | Research → draft → calculate → review status | Native plan progress is not the production schedule. Verify tool advertised and progress survives continuation. IPI-1493/1496 |
| Bot-to-Bot and model delegation | Candidate 1.2.11 · 97 | Production Assistant asks Brand Knowledge for evidence and Planner for a budget | Verify each Bot's own grants, identity, tool results, cancellation; use native delegation only if compatible, not a duplicate business workflow engine. IPI-1493/1510 |
| Model selection and provider connections | Baseline; candidate 1.2.9 simplified picker, 1.2.10 Cloudflare · 88 | Select a fast research model or creative model | Existing model lock/provider config; no new defaults or unverified provider capability; test Gemini separately. IPI-1507/1514 |
| Connected apps (Google Drive, Notion, Composio, Arcade, MCP) | Baseline / conditional · 95 | Read a brand's consented Drive collection brief | Prefer direct API/MCP over browser, read-only initially; consent, tool allowlists, revocation, provider scope and citations. IPI-1510/1494 |
| File generation/download and large uploads | Candidate 1.2.10/12 · 92 | Download a budget from connected Planner, upload a long catalog in parts | Advertised capability only, file size/type/ownership checks, retry/cancel and download authorization. Existing upload remains compatible. IPI-1508/1520 |
| Native mobile experience and notifications | Baseline notifications; candidate 1.2.9–12 cards · 85 | Producer reads a campaign brief and sees waiting approvals on phone | Reuse supported web/mobile UI; 1.2.9 mobile interactive question cards are read-only, not a complete mobile approval flow. IPI-1509/1496 |

## 4. Advanced: optional, not first-pilot dependencies

| Capability | Availability / value | Fashion example | Best use / acceptance proof |
| --- | --- | --- | --- |
| Automatic Learning and recorded skills | Native / entitlement conditional; candidate 1.2.9 UI · 88 | Learn a repeatable catalog QA method from approved examples | Review proposed skill, evaluate on synthetic fixtures, publish only after human review; no automatic customer-data training or unapproved behavior changes. IPI-1510/1518 |
| Governed computer, browser, files and shell | Baseline; candidate 1.2.10–11 takeover UX · 84 | Research a supplier site lacking an API | Prefer approved API; restrict egress and commands, private sign-in and human takeover; no customer credentials in model context. IPI-1510 |
| Vault, private sign-in and linked accounts | Baseline; candidate 1.2.11 private form fixes · 87 | Human signs into a supplier portal without giving AI the password | Native vault only where supported; no model-visible secret, no copied credential store. Desktop-specific 1Password integration is edition/platform gated, distinct from engineering CLI. IPI-1510 |
| Shared/team Bots and group conversations | Native / team edition · 86 | Producer, stylist and Brand Knowledge collaborate on draft | Explicit participants, ownership, per-Bot grants, no accidental cross-brand share. IPI-1491/1492 |
| Slack/Teams, inbound email and linked GitHub triggers | Native / configuration conditional; candidate 1.2.12 full webhook URLs · 82 | Internal studio notification when approved deliverables are due | Native channel adapters; authenticated/signed event, dedup, human approval for outbound changes. IPI-1510/1172 |
| Event-triggered goals and check-ins | Native / conditional · 86 | Alert when provider-confirmed media delivery is late | Use native routines, verified event source and owner; no parallel scheduler or autonomous publishing. IPI-1172/1525 |
| Cedar/CEL boundaries and audit replay | Candidate 1.2.10–12 · 93 | Prevent AI from sending payment or deleting photos | Use supported policy representation, replay and compare old/new outcomes; migrate deprecated fields without breaking clients. IPI-1510/1492 |
| Admin provisioning, model limits, SCIM/SSO where supported | Native / edition conditional · 80 | Agency admin provisions producers with limited tools | Confirm license and issuer; least privilege, offboarding/revocation, no second identity provider. IPI-1504/1492 |
| App error reports, telemetry and observability | Baseline + candidate 1.2.8–12 · 85 | Trace failed campaign UI or WebSocket without private prompts | Use sanitized native reports, route patterns and Railway metrics; opt-in data rules, retention and no token logging. IPI-1497 |
| API payload references, cheaper polling and mobile performance | Candidate 1.2.8–9 · 89 | Large shoot plan chat loads with less transferred data | Capability negotiate; validate compatibility, no claims of measured iPix speed until benchmarked. IPI-1496/1509 |
| Native voice and dictation | Conditional; candidate 1.2.12 browser fixes · 76 | Dictate a brief while on a shoot | Provider/permission/consent check; text fallback; no recording without consent. IPI-1509 |
| Desktop, local computers and managed Windows computers | Native / platform-specific; 1.2.9 managed Windows conditional · 55 | Studio operator reviews files locally | Defer desktop packaging, Azure Windows and local filesystem access; web-first pilot. IPI-1497 only if separately approved |
| Managed Kubernetes upgrades, personal edition and installers | Native / deployment-specific · 45 | Enterprise deploys its own installation | Reference only; Railway team deployment is current target. No Kubernetes migration or unsigned installer work for first pilot. IPI-1490 |

## 5. Release changes that matter most

The release notes below are the authoritative source for change details. A patch release's no-downtime statement describes its supported previous-version transition, not a proven direct iPix jump.

| Version | Main changes / risk for iPix |
| --- | --- |
| [1.2.3](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.3) | Long tasks report progress; search fallback, retry/rate-limit behavior, per-app concurrency, custom MCP header and governance fixes. |
| [1.2.4](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.4) | Image creation/editing, conversation caching, subagent recovery, request limits and mobile catch-up. Review audit redaction guidance. |
| [1.2.5](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.5) | Artifacts, revision history, collaboration, export and isolated page serving; optional dedicated versioned object store and separate host. |
| [1.2.6](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.6) | Artifact permission/sign-in fixes and stale waiting-state fixes. |
| [1.2.7](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.7) | Hosted Desktop sign-in fixes. Current pin; not evidence of all features enabled. |
| [1.2.8](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.8) | Embedded sign-in, published Playground components, native progress plan, better long conversations and API polling. |
| [1.2.9](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.9) | Host-token MCP, native interface guidance, Stop API, capability-based payload references, bug reports, mobile cards. |
| [1.2.10](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.10) | Learned memory waits for confirmation; stronger activity trail and credential type, file outputs, Cedar rule support, updated onboarding and accessibility. |
| [1.2.11](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.11) | Delegate to another Bot/model, incremental replay, private sign-in fixes, error messages and Cedar policy conversion. |
| [1.2.12](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.12) | Native approval continuation, abandoned-approval cleanup, multipart upload, latest run outcome, reconnect events, timezone-aware runs, WebKit fixes. Automatic model retries are documented for built-in and TypeScript LangGraph engines; Mastra must prove its own retry behavior. |

Candidate migration target moves from baseline 0206_artifacts_collab to 0226_close_moved_on_approvals across releases 1.2.8–12. Verify the actual starting schema and signed candidate policy before choosing direct vs staged upgrades. Old boundary deny/allow/labels fields are deprecated; upstream states a sunset no earlier than 2028-01-03. Do not assume schema rollback is safe. The 1.2.12 lastTurnInitiator field is **spec-only** in the release notes; do not implement a UI depending on server delivery yet.

## 6. Official reference map (version-pinned)

All links below use the inspected candidate commit, not unreviewed moving main. **REFERENCE** = contract, not permission to use; **ADAPT** = reuse only in the existing owner task. Compare against the actual installed release. See [roadmap](02-openbot-implementation-roadmap.md) for destinations and stop conditions.

| Reference | How to use / what not to copy |
| --- | --- |
| [How OpenBot works](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/how-openbot-works.md) | REFERENCE: eight primitives, scopes and vault. Do not create duplicate primitives. |
| [Architecture](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/architecture.md) | REFERENCE: gateway, service boundaries, audit, memory, components and computer. |
| [Configuration](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/configuration.md) | ADAPT: tenant package, auth, embedded sign-in, model/image/voice, grants, routines/channels. Do not copy secrets or change package identity. |
| [Bots](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/coworkers.md) | ADAPT: role, visibility and external AG-UI registration. |
| [Agent frameworks / Mastra](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/agent-frameworks.md#mastra) | ADAPT: version-aware role/tool guidance; inspect bundled adapter, never add guidance twice. |
| [Approvals](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/approvals.md) | ADAPT: native approval/deny UX; retain business transaction and stricter iPix rules. |
| [Routines](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/routines.md) | ADAPT: schedule, owner and scope, stop and cap. |
| [Automatic learning](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/automatic-learning.md) | REFERENCE: review, entitlement and published skills; no automatic approval. |
| [Public web research](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/web-research.md) | ADAPT: search/fetch and per-Bot grants; public data is not private brand data. |
| [Connector documentation](https://github.com/CopilotKit/OpenBot/tree/91145953e00c36cc91876de6c168b05c11f79d33/docs/plugins) | ADAPT: direct Drive/Notion, Composio/Arcade and MCP by URL, consent and failures. |
| [API spec](https://github.com/CopilotKit/OpenBot/tree/91145953e00c36cc91876de6c168b05c11f79d33/api) | REFERENCE: OpenAPI/AsyncAPI, generated client; negotiate advertised capabilities. |
| [App guidelines](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/app-guidelines.md) / [Design system](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/design-system.md) | ADAPT: native UI/shadcn, responsive and accessible, light/dark. No second design system. |
| [API/migrations](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/api-and-migrations.md) / [Versioning](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/api-versioning.md) | REFERENCE: compatibility and migration discipline; preserve released clients. |
| [Deployment](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/deployment.md) / [Upstream integration](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/upstream-upgrades.md) | ADAPT: signed runtime and separate integration/deployment; do not enable automation prematurely. |
| [Telemetry](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/TELEMETRY.md) / [Personal edition](https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/personal-edition.md) | REFERENCE: opt-in/privacy and edition differences; not a team isolation substitute. |

**Stop condition:** unsupported runtime version, absent entitlement or configuration, unknown identity, unauthorized tool or unresolved migration/recovery risk. Defer that feature; continue independent approved work.
