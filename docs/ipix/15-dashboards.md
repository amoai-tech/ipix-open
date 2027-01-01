# 15 — iPix AI-native dashboards

Status: Proposed product and engineering plan · 2026-12-15; delivery status updated 2026-12-31. Documentation only; not authorization to migrate legacy tasks, change schema, deploy or enable multi-customer production.

## 1. Outcome and scope

One secure fashion workspace: Brand → Intelligence → Campaign → Brief → Shoot → Assets → Commerce/Publishing → Analytics → Learning. Core pilot is deliberately smaller: an authenticated producer selects an authorized brand, plans six looks, reviews the exact revision, saves once and reopens the shoot. The dashboard must work for ordinary business browsing even if AI is unavailable.

Reuse the existing OpenBot shell, native conversations, Bots, routines, tools, approvals and generative UI. Adapt legacy presentation and pure logic only; never depend on legacy ipixai at runtime. The historical AI-native dashboards plan informs the human-first center workspace and contextual assistant pattern; its old routes, hooks, stack and task statuses are not current implementation authority.

Linear: https://linear.app/amo100/project/ipix-openbot-d956647af610. IPI-1488 owns the pilot; IPI-1509 owns the shell; IPI-1508 owns native visual responses. As of 2026-12-29, main pins v1.3.1 in [runtime configuration](../../config/openbot-runtime.json), managed Mastra Core 1.82.0 and migration target 0323. Deployment and acceptance remain unverified here; IPI-1540 owns predecessor reconciliation. Integrated source and signed runtime may differ. Confirm actual capability negotiation and approved architecture before coding.

Deliver Overview, Brands, Shoots and Production Planner as one Core vertical slice; reuse native Settings. Do not implement all fourteen plans before pilot acceptance. Brand Intelligence, Assets, Campaigns, Completed Shoots, Talent and CRM are subsequent MVP surfaces; Publishing, Commerce and Analytics are Advanced. Core approved Brand DNA and reference-media persistence may be needed independently of their full dashboards (IPI-1518/1520); do not defer required data or authorization. System architecture follows [ADR 001](adr/001-migrate-ipix-into-openbot.md) and engineering rules. [PR #50](https://github.com/amoai-tech/ipix-open/pull/50) merged on Dec 19 as an integration plan; runtime acceptance remains separate.

<a id="shared-architecture"></a>

## 1A. Shared dashboard architecture (direction set 29 Dec 2026; final approval follows a local proof)

Applies to all 14 plans. Where this conflicts with later sections or a numbered plan, this section wins. Checked against the pinned v1.3.1 release, plus a partial local run of an uncommitted Brands screen (29 Dec 2026). **Evidence update (31 Dec):** Brands is merged in #147 and included in staging; the read tool has live evidence. Two-company signed-in screen acceptance and refresh/sign-out checks remain open. Earlier local findings below are historical, not current blockers unless explicitly retained.

### Rules

1. Every dashboard runs inside the OpenBot workspace: its sidebar, chat, conversations, sign-in, approvals and theme. No second application, shell, chatbot, sign-in or approval system.
2. **Permanent business dashboards are native screens** (`app/src/routes`). **Pages and artifacts are for AI-generated reports, presentations and temporary interactive work.** Every new route needs an entry in `app/src/routes/-screen-guide.json` in the same change, which CI checks.
3. Copy and adapt the owner's existing designs (table below). Their own sidebar, intelligence panel and chat dock are **not** rebuilt: OpenBot provides those.
4. Reuse native primitives (`app/src/components/ui`) and tokens, light and dark ([design system](../design-system.md)). The design set's "no dark mode" and hard-coded colors do not apply.
5. A score, image or metric with no authorized source is left out in real use. Simulated values appear only in a labeled local preview.
6. The selected brand sent to chat is a hint. The server rechecks identity, membership and ownership on every read and write.

### What the source and the local run show

| Need | Finding |
| --- | --- |
| Sidebar entry | Add a route and an entry in `app/src/lib/navigation.ts` |
| Chat beside the screen | Reuse `ChannelChat` in the screen's detail panel; do not mount CopilotKit's sidebar or popup |
| Selected-brand context | CopilotKit `useAgentContext`. LOCAL: the connected Mastra Bot named and summarized the open sample brand from it |
| Read brand data | `POST /api/plugins/call` with `{ ref, agentId, args }`, as the signed-in person. Verified live on staging, 30 Dec 2026 (see Data access). Call it from the screen's query factory, with no carrier Page. Component `/call` runs only OpenBot's own data functions |
| Shipping | Solved by [#147](https://github.com/amoai-tech/ipix-open/pull/147), merged 30 Dec 2026: one reviewed list of files that CI accepts and `Dockerfile.railway` copies into the build. How to add a screen: [native screens](native-screens.md) |
| Screen guide | The server's guide is in the upstream image, so a Bot cannot yet explain a new screen |

Stop and ask the owner if reading data needs a server change, tenant isolation fails, or deployment would need more than the approved release-check exception and build change.

### Reusable screen patterns (local run, sample data)

| Part | Use | Local result |
| --- | --- | --- |
| Navigation | Route under `_authed/_app`, entry in `lib/navigation.ts`, entry in `-screen-guide.json` | Seen in the sidebar |
| Frame | `PageShell width="wide"` inside `DetailPanel` | Desktop, dark and 390px phone checked |
| Chat | "Ask iPix" creates a conversation; `ChannelChat` in the panel, `ConversationApprovals` as `waiting` | Opens beside the screen; full screen on phone |
| Data | `lib/<entity>/queries.ts` factory, the shared `queryClient`, render nothing while pending | Factory proven with sample data only |
| Cards | `Card` has no padding of its own: add it on `CardContent`. `Progress` for scores, `SearchInput`, `Badge`, `PageEmpty` | Checked |
| Context | `useAgentContext` with a short description and the name only | Reached the server |

Local run: a separate Compose project for the database and storage and the released v1.3.1 server image serving the built frontend. A single-user container needs `OPENBOT_INSTALL_TOKEN`, as `scripts/start.sh` sets it.

### Model and Mastra path (local run)

iPix uses NVIDIA, through OpenBot's OpenAI-compatible route: `BOT_PROVIDER=openai`, `OPENAI_BASE_URL=https://integrate.api.nvidia.com/v1` and `BOT_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b`. Supply the NVIDIA key as `OPENAI_API_KEY` only to an isolated local test process, as [Mastra upgrades](mastra-upgrades.md) allows; a shared or hosted route needs its own approval. LOCAL, 30 Dec 2026, with sample brand data:

- A Mastra server built from `agent-mastra`, connected through OpenBot's New Bot form, answered from the Brands screen on `nvidia/nemotron-3.5-lightning-30b-a3b`: it described the open brand from the screen's context and ran the read-only `how_do_i` tool.
- OpenBot's built-in Production Assistant replied on `nvidia/nemotron-3.5-super-vl-120b-a12b`, chosen in the composer.
- No request went to OpenAI. Word-by-word streaming and generated conversation titles are not verified.
- At 390px wide, a long model name overlapped the microphone button. Taking OpenBot v1.4.3's own composer styles fixed it locally.

Connecting the Production Assistant to the shared Mastra service is already owned by [PR #144](https://github.com/amoai-tech/ipix-open/pull/144) (IPI-1493). Do not build it again here. The `production-planner` agent refuses every run by design until a customer sign-in is wired to it.

Company isolation: the "iPix Supabase local replay" job passed on PR #144's head on 30 Dec 2026, with the same `supabase/` as main (tenant isolation, two companies in the brand tool). That proves the database and tool layer on synthetic data, not this screen.

### Data access: use `/api/plugins/call`

**Corrected 30 Dec 2026.** Earlier text here said no released operation lets a screen run a connected app's tool. That was wrong: it came from checking only the API description and the app code.

OpenBot v1.3.1 serves `POST /api/plugins/call`. Its changelog (1.1.0) lists it among the addresses kept outside `/api/v2` on purpose: "an outside app calling a tool as the signed-in person". The v1.4.3 changelog keeps the same line. It is not in `api/openapi.yaml`.

Request `{ "ref": "ipix-brands/show_brand_profile", "agentId": "<Bot>", "args": {} }`; answer `{ text, isError }`, where `text` is the tool's JSON. The server checks the session, that the person may use the Bot, and that the Bot was given the tool, then makes the same governed call a chat makes. No model request.

Live on staging, iPix Studio owner:

| Call | Answer |
| --- | --- |
| Signed in, Production Assistant | 200, the six iPix Studio brands |
| Same, with another company named in `args` | 200, the same six |
| No session cookie | 401 |
| Unknown Bot | 404 |
| A Bot without the app, or an unknown tool | 403 |

Rules for the screen:

- Empty fields are **left out**, not sent as `null`. Treat missing as not set.
- Check every brand's shape before drawing it.
- A call the approval rules would ask about is refused; keep screens to read-only tools.
- It is a hand-written address, so it needs one entry in `api/client-boundary.allow.ts` with the rule it follows.

No CopilotKit request, second sign-in, service key, carrier Page or database change is needed. Browser access to Supabase stays ruled out. The per-person sign-in is the Supabase OAuth server the iPix brands app already uses ([docs](https://supabase.com/docs/guides/auth/oauth-server/getting-started)).

### Official OpenBot examples (checked 30 Dec 2026)

Neither example is a dashboard screen, so neither replaces the native screens above.

| Example | What it is | Reuse |
| --- | --- | --- |
| [Business Intelligence](../../examples/business-intelligence/README.md) | An evaluation of the built-in Business Intelligence Bot template (`shared/bot-templates/business-intelligence.ts`): a Bot reads a connected read-only app and draws `KpiCard`, `Chart`, `Table` and `SourceNote` on the canvas. It has no screens of its own. LOCAL: its offline test passed 4, skipped 2 | Questions, analysis and reports from real data in chat, without a server change. Each view is generated by a model |
| `examples/fintech` | A tenant package (Bots, skills, a catalog of coworkers to copy), the format `config/ipix` already uses | Patterns for new iPix Bots and skills |

`show_brand_profile` returns brand basics only, so a Business Intelligence Bot over it can list and count brands, not score them.

Other references, read on 30 Dec 2026 and not run:

| Reference | What it is | Take | Leave |
| --- | --- | --- | --- |
| [Mastra GenUI Data Explorer](https://github.com/mastra-ai/template-genui-data-explorer) | Next.js app: the agent picks charts and tables from a catalog, and the server fills them only with checked query results | The rule that the model chooses the view and never writes the numbers. Use it for Brand DNA and scores | Its app, runtime and sample database. The standalone repository declares no licence: confirm before copying code |
| [OpenBot v1.4.3 `agent-mastra`](https://github.com/CopilotKit/OpenBot/tree/v1.4.3/agent-mastra) | The harness iPix already runs. iPix adds the planner, verified costs and tests, and differs in `index.ts` | Merge through the upgrade (IPI-1592) | Replacing the iPix folder |
| [CopilotKit `canvas/mastra`](https://github.com/CopilotKit/CopilotKit/tree/main/examples/canvas/mastra) | Older Next.js card canvas with shared agent state | The card and shared-state ideas | The code: CopilotKit 1.10, Mastra 0.16 |
| [CopilotKit `integrations/mastra`](https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra) | Current starter app with its own runtime and page | A version reference for `@ag-ui/mastra` 2.1.1, which iPix already pins | The app shell |
| [CopilotKit `canvas/mastra-pm`](https://github.com/CopilotKit/CopilotKit/tree/main/examples/canvas/mastra-pm) | Project board that follows the agent's working memory | A pattern for a later production task board | The app. Whether OpenBot draws a connected Bot's shared state is not verified |

### Historical review, 30 Dec 2026

| Finding | Where | Fix |
| --- | --- | --- |
| A native screen added to this repository could not merge or ship. CI required `app/src` to be identical to the official release, and the image built the web app from the release download | `scripts/verify-ipix-release-pin.sh` (`git diff --exit-code` against the baseline), `Dockerfile.railway` frontend stage | Fixed: [#147](https://github.com/amoai-tech/ipix-open/pull/147) merged 30 Dec 2026 with one reviewed list of tracked single files, copied into the build |
| The local Brands screen read through a carrier Page, and did not check each brand | Local, uncommitted files, not in this repository: `app/src/lib/brands/queries.ts` and `app/src/routes/_authed/_app/brands.tsx` | Fixed locally, 30 Dec 2026: it calls `/api/plugins/call` with the person's Bot that has the app (if several do, the lowest Bot ID, so list order never changes which rules and audit record apply), and checks the answer. Not yet tried in a running OpenBot |
| One brand without a name crashes the page (reproduced) | `app/ipix-pages/brands.tsx` `readBrands` (#141); same check in `overview.tsx` (#138) | Check each brand before accepting the answer |
| In one shared test process all five Brands page tests fail; alone or isolated, 10 pass | #141 tests; CI runs files isolated | Load React after the DOM exists in the earlier file |
| The tool sends no brand ID and at most 50 brands | `supabase/functions/mcp/tool.ts` | Add an ID and paging when a screen needs them |
| Codacy asks for changes | #138 (3), #141 (5) | Fix or record as false positives |
| Apps signed in through Supabase cannot write (checked on the database), but their token reads everything the person can | Row-level security; `20261224224545_block_app_token_writes.sql` | Consider narrowing reads by `client_id` ([Supabase token security](https://supabase.com/docs/guides/auth/oauth-server/token-security)); a migration, needs approval |

**Still not verified:** what each QA company sees when signed in itself; refresh, sign-out and organization switch on a screen; which CopilotKit licence the deployments use. Production needs a production licence, and the server does not start without a licence or an accepted project key ([deployment](https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md)). Staging reports edition `team`.

**Examples:** Business Intelligence is a Bot template that reads a connected data app in chat and draws on the canvas. Fintech is a tenant package of Bots and skills. Neither is a dashboard screen.

### Plan — updated 31 Dec 2026

1. **Native Brands.** Done: merged in #147 and in the staging build. Reading brands is proven LIVE; the screen itself is not yet accepted.
2. **Company A and B.** Each QA owner signs in on staging, opens Brands and sees only their own; then refresh, sign out and switch.
3. **Packaging.** Done in #147.
4. **Design.** Approved by the owner at 84/100. Small improvements come later ([IPI-1354](https://linear.app/amo100/issue/IPI-1354)).
5. **Upgrade.** Move to OpenBot v1.4.5 ([IPI-1592](https://linear.app/amo100/issue/IPI-1592)) before adding screens. The upgrade changes `lib/navigation.ts`, `routeTree.gen.ts` and `-screen-guide.json`, which every native screen also edits.
6. **Then** Overview, Shoots, the booking screens and Planner on the same factory. #141 is closed, replaced by the native screen; #138 is a reference until native Overview replaces it.

### Booking screens ([IPI-1597](https://linear.app/amo100/issue/IPI-1597))

Four native screens on the Brands pattern: Bookings, Studios, Calendar (one week per studio) and Pending approvals. They start after one full booking passes on staging ([IPI-1596](https://linear.app/amo100/issue/IPI-1596)).

- **Reading.** The database functions `list_booking_spaces`, `list_pending_booking_requests` and `get_booking_request` already return the data. The connector offers only `find_studios` and `draft_studio_booking` (`supabase/functions/mcp/booking.ts`), so the screens first need read-only tools for them.
- **Saving.** The database refuses booking writes from an app sign-in. Do not loosen that. The goal is approval in the same chat ([IPI-1613](https://linear.app/amo100/issue/IPI-1613)), reusing the shoot path. That path is blocked for now: OpenBot's approval record does not say which plan was approved ([IPI-1611](https://linear.app/amo100/issue/IPI-1611)).
- **Counts** come from the same reads, never sample data.

### Native release reuse — target v1.4.5 (not deployed proof)

References: [v1.3.2 release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.2), [v1.4.5 release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.4.5), [human-in-the-loop](https://docs.copilotkit.ai/mastra/human-in-the-loop/index). REFERENCE ONLY until IPI-1592 verifies the signed release, installed APIs and authenticated staging. No new task or runtime is authorized here.

| Native capability | iPix use and benefit | Example / acceptance |
| --- | --- | --- |
| Needs You and All Tasks | Reuse review and task navigation; no duplicate approval inbox | Producer opens pending shoot approval; correct conversation and exact revision are shown |
| Conversations and reconnect | Resume work without a second chat shell | Reopen a draft after refresh; verify state and Stop |
| UI Components and native forms | Reuse catalog and editable proposals | Edit a shoot budget; validate every field server-side |
| Routines and prior-run context | Read-only proactive intelligence; avoid repeated work | Weekly campaign brief with source dates; no autonomous publishing |
| Bot sharing and connector permissions | Reuse native team access and tool grants | Stylist can use the assistant but cannot read another company's assets |
| Attachments and connected-Bot file exchange | Reuse supported transport; retain Cloudinary for durable authorized media | Review a moodboard; deny foreign files and expired access |
| Business Intelligence template | Reuse authorized query and visualization pattern | Compare actual shoot costs; show source, units and empty state |

Approval sequencing and review navigation improvements do not prove iPix exact-revision authorization. Keep editing, review, approval and confirmation inside the authenticated conversation; bind actor, tenant, approved revision and idempotency at the server. Reject stale, denied or replayed approvals; read back the durable result. IPI-1611 and IPI-1613 remain gates. CopilotKit frontend human-in-the-loop is not a substitute for a mandatory backend checkpoint; do not introduce a second approval authority.

The v1.4.5 forwarded openbotThreadId/openbotPerson properties exclude Mastra-connected Bots. Neither these properties nor thread IDs authorize business access. Connected-Bot file endpoints use callback/run credentials, not customer identity; enforce separate tenant and media authorization. Verify installed support before use.

### Implementation sequence

1. Read the `openbot-screen-layout`, `openbot-data-access` and `openbot-copy` skills and the design system. Required for all 14.
2. Inspect the existing screens and chat integration.
3. Reuse native primitives.
4. Adapt the original designs.
5. Verify CopilotKit context or shared state, and component rendering.
6. Add reusable AI components through the native component system (`app/src/components/gallery`, governed in `/admin/components`; v1.4.5 keeps that address and lists it as UI components under Organization) only when a chat answer needs one.
7. Connect existing Mastra tools and workflows.
8. In the same change as a new screen, add its screen guide entry and its passage in `docs/`. Each new job gets an OpenBot tool, or one of the guide's fixed reasons why not. The guide the server serves is upstream's, so Bots cannot explain an iPix screen until it accepts iPix entries: **open, owner decision**.
9. Prove Brands locally before repeating the pattern.

References: [OpenBot v1.3.1 source](https://github.com/CopilotKit/OpenBot/tree/v1.3.1), [architecture](../architecture.md), [app guidelines](../app-guidelines.md), [development](../development.md), [CopilotKit with Mastra](https://docs.copilotkit.ai/mastra), [shared state](https://docs.copilotkit.ai/mastra/shared-state), [AG-UI](https://docs.ag-ui.com/). Upstream documentation is not proof of what v1.3.1 supports.

### Reference journey: Brands

| Step | Today |
| --- | --- |
| Open Brands, select Maaji | Native screen merged (#147) and in the staging build; signed-in check with two companies pending. Dashboard task: [IPI-1354](https://linear.app/amo100/issue/IPI-1354) |
| View Brand DNA | Missing: `show_brand_profile` returns no DNA content, scores or images |
| Ask the assistant to analyze | Chat exists; no brand research tool |
| Interactive answer | Native generated UI catalog exists; not proven with iPix data |
| Review a proposed change and approve | Missing: no Brand DNA write tool. Use native approvals when it exists |
| Persist and refresh | Missing, follows the step above |

The Production Planner is off and refuses runs without an authorizer; it drafts only. A connected Mastra Bot on the deployed system is not verified.

### Design to reuse

Files are in the owner's design set (`Universal-design-prompt-4/Pages`), matched by name.

| Plan | Design | Brand context |
| --- | --- | --- |
| 01 Overview | Command Center | Optional filter |
| 02 Brands | Brand List, Brand Detail, BrandCard | Selected brand |
| 03 Brand Intelligence | Brand Detail | Selected brand |
| 04 Shoots | Shoots List, Shoot Detail | Brand, shoot |
| 05 Production Planner | Shoot Wizard, SCR-32 to SCR-35 | Brand, plan revision |
| 06 Assets | Assets | Brand, shoot |
| 07 Campaigns | Campaigns | Brand, campaign |
| 08 Completed Shoots | Shoots List (no own design) | Brand, shoot |
| 09 Talent | SCR-09, SCR-20, SCR-23, SCR-24 | Role, shoot |
| 10 CRM | SCR-26 to SCR-31 | Company, deal |
| 11 Publishing | Channel Preview (closest) | Brand, channel |
| 12 Commerce | None | Brand, product |
| 13 Analytics | Analytics, Campaign Performance | Brand, campaign |
| 14 Settings | None: native OpenBot settings | None |

#### Brands: design references and visual acceptance

References: `Pages/Brand List.v2.image-first.dc.html`, `Pages/Brand Detail.v2.image-first.dc.html` and `DESIGN.md` in the owner's design set; the running iPix app at <https://ipixai-mu.vercel.app> (reference only, never a dependency). Colors, type, radius and controls come from OpenBot's design system, not the design files.

The first release passes when the owner approves screenshots that show:

| Check | Required |
| --- | --- |
| Layout | Title and its one primary action, **Ask iPix**; search; status filters as mapped below; then a card grid; native sidebar and page width |
| Filters | Every `intake_status` sits in one group. **Active**: `ready`. **Analyzing**: `crawl_running`, `crawl_complete`, `analysis_running`, `scores_complete`. **Draft**: `brand_created`, `draft_ready`. **Failed**: `failed`, shown only when a brand has failed. **All** shows every brand |
| Status words | In the order above: Ready; Reading website, Website read, Analyzing, Scored; Created, Draft to review; Failed. A status not listed shows as sent, under Draft |
| Card | 16:9 cover on top, status on the cover, name, one profile line, one action. No cover: the brand's initial, never a stock or invented image |
| Detail | Back to all brands, cover, name and status, then website, Instagram and approved profile |
| Sizes | Desktop 1440 and phone 390, light and dark, Chrome and Safari engines: no sideways scrolling, long names and addresses wrap |
| States | Loading draws nothing; empty, no Bot with the app, and a failed read say what happened |

Not in the first release, because no data or approved workflow exists yet: brand images, DNA scores and history, Add brand, sorting, bulk selection, the portfolio side panel and AI drafts with Approve. Each needs its own data source before it is drawn.

## 2. Foundation shell and reusable frontend

Desktop: existing native navigation and organization switcher → human-first center workspace → native contextual conversation surface, collapsible where supported. Mobile web: single content column, filters in accessible sheet, native chat reachable without losing page state. Do not build a second native phone app or a second chat provider. Proposed information architecture, not approved route names: Overview, Brands, Intelligence, Shoots, Planner, Assets; reveal Campaigns, Talent, CRM, Publishing, Commerce, Analytics as their capabilities become available. Settings uses native account and workspace controls.

| Region | Content and interactions | Reuse first |
| --- | --- | --- |
| Workspace navigation | Authorized organization, brand selector, module links, breadcrumbs | Native shell, sidebar, navigation and account controls |
| Page header | Title, description, current brand, primary action, contextual Ask iPix | Existing page layout and buttons |
| KPI strip | Real counts, time window, source, last updated; click to filter | Existing card and chart primitives |
| Filter bar | Search, status, date range, sort, clear, active chips | Existing input, select, popover, sheet |
| Content | List/table/grid, pagination, row detail, empty state | Existing UI primitives; reusable domain compositions |
| Detail/editor | Record fields, source evidence, draft revision, validation | Native dialog/sheet/form primitives |
| AI surface | Streaming, suggested prompts, tool progress, files, approvals | Native OpenBot conversation and GenUI |
| Feedback | Loading, empty, denied, stale, error, retry, offline | Existing status and alert patterns |

Use React/TypeScript and existing app stack, not a new frontend framework. Follow [app guidelines](../app-guidelines.md), [design system](../design-system.md) and [engineering rules](engineering-rules.md). Use tokens only, shadcn-compatible Base UI primitives, light/dark, Inter and the existing icon set. Keyboard focus, labels, reduced motion, readable mobile layout and meaningful status text are mandatory. No decorative color overrides. Read openbot-screen-layout skill before implementation.

Reusable domain compositions (proposed names, not existing symbols): DashboardHeader, FilterBar, MetricSummary, RecordList, EvidenceCard, AssetPreview, RevisionReview. First inspect native equivalents; only extract a shared composition after a real consumer demonstrates need. Keep distribution config in config/ipix/; upstream examples untouched. Locate actual route registration and extension points before selecting destination files; a signed image may not contain source modifications, so prove supported delivery mechanism before building pages.

## 3. Dashboard inventory: content, filters, actions and intelligence

Core = pilot; MVP = after pilot; Advanced = separately gated. Routes and agents below are logical concepts, not claims of installed implementations.

| Dashboard / phase | Content and primary action | Filters | Ask iPix / visual output | Data / existing task |
| --- | --- | --- | --- | --- |
| Overview / Core | Owned brands, upcoming shoots, missing inputs, pending approvals; open next action | Brand, date, status | What needs attention? Priority cards and brief | Authorized brands/shoots; native approval read model; IPI-1509, IPI-1451 |
| Brands / Core | Brand profile, approved identity, references; select brand | Search, status | Summarize this brand; evidence cards | Identity and brand records; IPI-1494, IPI-1516 |
| Brand Intelligence / MVP | Brand DNA, audience, palette, positioning, sources, gaps; review draft | Brand, source, date, approval | Compare positioning; evidence table and draft | IPI-1518, IPI-1354; approved research only |
| Shoots / Core | Schedule, status, deliverables, readiness; open shoot | Brand, date, status | Compare upcoming shoots; table | IPI-1517, IPI-1172 |
| Production Planner / Core | Brief, six-look plan, references, budget, missing inputs, revision; review and save | Brand, shoot type, budget, deliverable | Plan six looks under USD 5,000; editable proposal | IPI-1493/1494/1495, IPI-1454 |
| Assets / MVP | Authorized images, thumbnails, metadata, versions, rights; shortlist | Brand, shoot, type, tags, rights, status | Find similar approved images; gallery | Cloudinary + business references; IPI-1520, IPI-1069, IPI-1392 |
| Campaigns / MVP | Objective, brief, moodboard, linked shoots, status; review strategy | Brand, season, channel, status | Compare creative concepts; cards | IPI-1521, IPI-42, IPI-158 |
| Completed shoots / MVP | Approved deliverables, outstanding items, delivery evidence | Brand, date, completion | Explain missing deliverables | IPI-1360, IPI-1120 |
| Talent / MVP | Profiles, availability, consent, shortlist; request booking review | Location, role, dates, availability | Compare eligible talent | IPI-1522, IPI-1071 |
| CRM / MVP | Companies, contacts, deals, activities; draft follow-up | Stage, owner, brand, date | Summarize deal and suggest next step | IPI-1523, IPI-1070 |
| Publishing / Advanced | Calendar, exact approved media/caption, channel, provider receipt | Channel, date, status | Draft content and preview; human approves publish | IPI-1525, IPI-195, IPI-338 |
| Commerce / Advanced | Linked product/variant, approved imagery, provider status | Brand, product, channel | Identify missing product imagery | IPI-1524; provider scope decision required |
| Analytics / Advanced | Provider-confirmed metrics, period comparison, provenance | Brand, campaign, channel, date | Explain performance with chart and sources | IPI-1526, IPI-1073 |
| Settings / Core | Native account, organization, access and preferences | Applicable native controls | Help with workspace setup | IPI-1504, IPI-1492 |

No fake metrics. Unavailable metrics show unavailable, not zero. Drafts never count as approved records. No fabricated availability, rights, provider receipts or campaign performance. Legacy dashboard issues are migration references only until owner approves transfer; no redirect of active legacy PRs.

## 4. Context and filters

One typed page context concept: page/module, selected brand and record IDs, normalized filters, date window/timezone, visible record references, draft revision, permitted action hints. Browser context is a hint, not identity or authorization. Forward the verified per-user credential through the trusted server connection to the business boundary; validate issuer, audience, signature and expiry server-side before access. Exact supported credential exchange remains a preflight gate; shared harness tokens cannot authorize business data. Server derives actor and organization from verified session and membership; validates every supplied ID and filter against authorized scope. Never pass service credentials, arbitrary SQL, full customer datasets or private tokens into model context.

Use URL-safe validated filter state where native routing supports it; preserve on back/refresh; reset dependent selections on brand switch. Server-side pagination, stable sort and bounded query limits. Debounce search, cancel stale requests, key caches by verified tenant and filters, clear on logout/switch. Distinguish empty, denied, stale and unavailable. Ask iPix receives the same normalized filter snapshot and explicit date range; re-fetch authorized records rather than trusting rendered counts. Confirm scope changes before applying a draft to a different brand. A copied foreign URL or tampered orgId must not expose record existence.

### Canonical business authorization and execution contract

OpenBot owns native account/workspace UI and conversation identity; Supabase Auth, current business membership, RLS and server-side resource checks own fashion-data authorization. Reuse the approved identity mapping and trusted credential exchange; fail closed until verified. No new authentication system, Mastra receiver, approval engine or database layer.

Read-only answers, previews and draft comparisons do not stage an approval or write canonical records. Only an explicit consequential request may stage an immutable revision for native human review. Approval is not execution authority: the existing domain boundary must validate the current session, actor, membership, role, resource ownership, permission and exact approved revision inside the idempotent transaction. Serialize authorization/revocation and execution using the existing transactional contract; a preflight check alone is insufficient. For retries, first reauthorize the current actor and exact request (including tenant, resource, operation and revision). Return the matching committed result without another write even if a newer draft exists; deny revoked, foreign or mismatched requests. For a new execution, reject stale approval. External provider actions require a verified idempotency and receipt/reconciliation contract before activation; never claim atomicity across external systems. These are requirements, not proof of implemented enforcement. [IPI-1551](https://linear.app/amo100/issue/IPI-1551) owns the save RPC security gap; IPI-1495 integrates only after actor-bound and request-key/hash-bound replay is proven.

Cache keys include verified tenant/membership, module, brand/record, normalized filters, date range/timezone and revision. Invalidate on writes, membership or scope changes; cancel stale requests. Provider entitlements and media rights are independent authorization gates.

## 5. Native Ask iPix and CopilotKit / AG-UI

Chief of Staff is the proposed single customer-facing Ask iPix Bot (IPI-1541). Native Bot handoffs delegate to approved specialists; no second top-level orchestrator, CopilotKit provider, custom AG-UI transport or duplicate memory. Verify actual native context forwarding, installed adapter/types and runtime capability before choosing hooks; do not blindly copy legacy useAgentContext/useCopilotReadable or newer SDK APIs.

| Capability | Core | MVP | Advanced |
| --- | --- | --- | --- |
| Chat | Stream text, tool progress, follow-up, Stop, refresh/history | Contextual suggestions | Governed feedback |
| GenUI | Native cards, tables, editable proposal fields, text fallback; Chart only if supported and needed | Images, galleries and source links | Named surfaces and domain-specific catalog entries only if necessary |
| Files | Authorized conversation attachment and preview where supported | Moodboards and source links | PDF/CSV reports; durable media stays in Cloudinary |
| Approvals | Exact revision review, edit, approve/reject, save once | Selective rejection if supported | Independent approved workflows |
| Routines | No required routine | Opt-in read-only brief after auth proof | Scheduled reports, reminders and recovery |

Capabilities to verify on the current signed runtime (v1.3.1): automatic visual responses for connected AG-UI agents, standing instructions, file/link browsing, conversation updates, selective rejection, interruption recovery and organization-aware links. Verify each on the signed candidate and actual Mastra connection; do not infer support from release notes or frontend package version. Use native renderer first; constrain model-generated UI to supported safe components/actions. Never execute arbitrary generated HTML/script or treat UI action payload as trusted authorization. Accessible text/table fallback for failed rendering. Native files are not a digital asset management system.

## 6. Mastra agents, tools and workflows

The Planner lives in the shared private Mastra service, `agent-mastra/src/mastra/ipix/`; `services/ipix-planner/` is migration source and temporary rollback only. [ADR 001](adr/001-migrate-ipix-into-openbot.md) and the [engineering rules](engineering-rules.md) decide this. Inspect existing specialist implementation before adding anything. Proposed capabilities below may be tools/workflows in one specialist rather than separate agents. The [26 Dec owner decision](adr/001-migrate-ipix-into-openbot.md#owner-decision--26-dec-2026-conditional-option-a-target) makes the existing user-authorized Supabase MCP the conditional target for shoot drafting and pending proposals after Plan 20 gates pass; until then Mastra remains the Planner runtime baseline, and remains the private specialist runtime for complex workflows.

| Capability | Tools (conceptual contracts) | Workflow / output |
| --- | --- | --- |
| Chief of Staff | Authorized specialist delegation, read-only overview | Route request, return one coordinated answer |
| Production Planner (Core) | Read owned brand, approved shot references, validate draft | Collect inputs → generate structured plan → review → approved save |
| Brand Intelligence (MVP) | Retrieve authorized evidence, approved research tools | Research → cite sources → draft Brand DNA → review |
| Creative Director (MVP) | Read brand/campaign, draft brief and moodboard | Compare concepts → human chooses |
| Asset Intelligence (MVP) | Authorized metadata/semantic search, preview | Search → compare → shortlist draft |
| Talent/CRM (MVP) | Read authorized profiles, availability, deals | Compare or draft; no automatic booking/outreach |
| Publishing/Commerce/Analytics (Advanced) | Provider-specific scoped read and approved execution | Preview → approval → idempotent provider call → receipt; analytics read-only |

Tool inputs/outputs validated with installed schema tooling; bounded calls, timeouts, cancellation, retry only where safe, explicit missing-data errors. Server verifies actor on every call, including continuation and retries. Standing instructions and tool guidance must reach the model once per run and remain effective after tool results. Native memory is conversational context, not business truth; scope by verified actor/tenant/thread and never use thread ID as authorization. Log redacted run/tool outcomes, latency, errors and approval correlation; no secrets or unnecessary PII.

## 7. Supabase, PostgreSQL, Cloudinary and pgvector

Native OpenBot PostgreSQL remains separate from Supabase fashion business data. Supabase Auth, RLS, grants and server membership checks are required; verify active enforcement before customer-data access; Cloudinary owns media transforms/delivery. Verify actual schema, constraints, grants and RPCs read-only before any migration. Existing Linear records describe identity and shoot schema and pending reference-media work; they are not independent live proof. Follow [API and migrations](../api-and-migrations.md). No schema changes in this plan.

| Phase | Data needs | Owner |
| --- | --- | --- |
| Core | Profiles, organizations, memberships, brands, shoot records, approved revisions, conditional approved Brand DNA and required authorized reference-media records | IPI-1516/1517/1532/1494/1495/1518/1520 |
| MVP | Expanded Brand DNA and asset browsing, campaign/brief relationships, talent/CRM only for real consumers | IPI-1518/1520/1521/1522/1523 |
| Advanced | Provider links/receipts, performance provenance, semantic research evidence | IPI-1524/1525/1526/1527 |

pgvector is optional, not a Core dependency. Start with structured SQL filters and text search. Add embeddings only for proven semantic needs (similar editorial references, Brand DNA evidence, asset discovery). Verify extension availability, existing tables and embedding model/dimension; propose a reviewed additive migration only if needed. Store source ID, tenant scope, content/version hash, model version, provenance and retention metadata. Enforce tenant and visibility filters inside the authorized query/RPC before results reach model; test actual RLS and grants, including service-role paths. Use bounded top-k, similarity threshold and structured filters; benchmark exact search before choosing HNSW/IVFFlat, and verify recall with filtered queries. Hybrid keyword/vector ranking only after measured benefit. Re-embed changed sources, remove revoked/deleted sources and derived vectors under approved retention policy. Return source links and honest no-match; never use vector similarity as permission or canonical facts. No second vector store by default.

## 8. Architecture and user journeys

```mermaid
flowchart TD
 A[Native OpenBot workspace] --> B[Human-first dashboard]
 A --> C[Ask iPix Chief of Staff]
 C --> D[Private Mastra Planner]
 B --> E[Authorized business boundary]
 D --> E
 E --> F[Supabase fashion records]
 E --> G[Cloudinary media]
 D --> H[Native AG-UI visual proposal]
 H --> Q{Consequential action requested}
 Q -->|No| R[Answer only]
 Q -->|Yes| I[Human revision review]
 I --> E
 A --> J[Native OpenBot PostgreSQL]
```

Core journey: sign in once → select owned brand → view real shoots → ask for six looks under USD 5,000 → Planner retrieves authorized references → native visual proposal → edit → approve exact revision → atomic idempotent transaction revalidates actor, current membership/role, resource ownership, permissions and exact revision hash → save once → dashboard read-back → refresh/restart → same record. Rejection, stale revision, foreign actor, revoked membership or invalid input produces no canonical write.

```mermaid
flowchart TD
 A[Draft proposal] --> B[Human review]
 B -->|Edit| A
 B -->|Reject| C[No business write]
 B -->|Approve| D[Validate exact revision and actor]
 D -->|Invalid| C
 D -->|Valid| E[Atomic idempotent save]
 E --> F[Read back canonical shoot]
 F --> G[Refresh and verify]
```

MVP journey: select brand → review evidence → approve Brand DNA → draft campaign brief → compare moodboards → approve direction → plan shoot → review deliverables → shortlist assets. Advanced journey: select exact approved media and caption → preview channel → human approves publication → validate and execute once → provider receipt → analytics with provenance → suggested improvements. No autonomous publish, pay, delete or self-approval.

## 9. Delivery sequence and existing Linear ownership

| Step | Existing owner | Outcome / PASS / STOP |
| --- | --- | --- |
| 0 | IPI-1540, IPI-1490, IPI-1549 | Reconcile predecessor acceptance; certify current v1.2.25 pin via signed updater, staging and compatibility. The pin declares rollback incompatible: require backup and isolated restore proof before migration; STOP on unverified recovery. |
| 1 | IPI-1504, IPI-1492, IPI-1505, IPI-1542 | Genuine actor forwarding and two-customer isolation; respect approved single-customer pilot topology. STOP customer data access on any mismatch. |
| 2 | IPI-1509 | One native shell and reusable dashboard composition; prepare independent fixture UI while auth is pending. PASS responsive states and authorized read-back. |
| 3 | IPI-1538, IPI-1508, IPI-1541 | Native chat, GenUI and delegation; PASS real connected-agent rendering, context, follow-up and fallback. |
| 4 | IPI-1493, IPI-1494, IPI-1551, IPI-1495 | Real six-look Planner and exact approval/save. IPI-1551 must prove actor/request-bound save replay before integrated save; PASS one durable record, lost-response recovery and unauthorized replay denial. |
| 5 | IPI-1496, IPI-1497 | Recovery, authenticated browser and Railway certification. STOP pilot if any required gate fails. |
| 6 | Existing legacy dashboard tasks | Owner approves transfer and actual consumer scope; reuse proven shell, tools and data contracts. |

No new dashboard epic needed. Reuse IPI-1549 for signed OpenBot v1.2.25 and IPI-1514 for standalone Mastra compatibility, pins and upgrade automation, consistent with [document 11](11-openbot-postgres-supabase-mastra-plan.md). IPI-1550 is the subsequent standalone Mastra 1.91.0 release upgrade, blocked by IPI-1514 and IPI-1549; it does not replace foundation ownership. Do not override managed pins. Parallelize platform, shell and Planner work on non-overlapping paths; follow development.md and issue-specific worktrees. No estimates are commitments until current code and dependencies are inspected.

## 10. Implementation reference map

| Reference and classification | Destination / use | Do not copy / verify |
| --- | --- | --- |
| https://github.com/CopilotKit/OpenBot/tree/e0fd8e72519c9cd28cda3f15e1651a509e409dc2 — REFERENCE ONLY | Native shell, Bots, routines, conversation/GenUI; config/ipix distribution and supported extension points | No upstream example as production app; resolve exact commit, paths and symbols before Ready; prove signed runtime supports customization |
| https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.25 — MODEL | Existing upgrade owner; capability test matrix | Release notes are not deployed proof |
| https://docs.copilotkit.ai/mastra and https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra — ADAPT | Existing native adapter and `agent-mastra/src/mastra/ipix/` | No second provider/runtime; pin compatible example commit and inspect installed types |
| https://docs.ag-ui.com/ — REFERENCE ONLY | Existing streaming and action contracts | No custom transport; verify event continuation, Stop and replay |
| https://mastra.ai/docs — ADAPT | Existing specialist tools/workflows | No duplicate Planner or memory; pin installed version |
| https://supabase.com/docs/guides/database/postgres/row-level-security — ADAPT | Existing authorized business queries and RPCs | No browser orgId authorization; prove ordinary actor access and denial |
| https://supabase.com/docs/guides/ai — REFERENCE ONLY | Optional pgvector retrieval under IPI-1527 | No premature schema/index; verify model dimensions, tenant filter and recall |
| https://cloudinary.com/documentation — ADAPT | Existing media references and authorized previews | No public exposure of private media; prove exact version and rights |
| https://ui.shadcn.com/ — COPY+CLEAN only if native primitive missing | app/src/components/ui per design system | No second kit or token overrides; verify Base UI flavor and both themes |

Exact implementation files/functions, pinned commit links and installed API signatures are a Ready gate for each owning task, not invented in this planning document.

## 11. Acceptance and verification

- Core shell works with AI disabled; real data, pagination, filters, deep links, loading/empty/error/denied states.
- Two genuine accounts: own records allowed, foreign IDs/URLs/search/vector/files/approvals denied; anonymous and revoked access denied.
- Native streaming, cards/forms, tool continuation, Stop, refresh/restart, context switching and fallback verified with real connected agent.
- Exact revision approval, rejection, stale approval, retry/lost response and concurrent duplicate tests; one durable save and audit evidence.
- Responsive web, keyboard/focus, accessible labels, light/dark, no overflow; mobile chat and filters preserve context.
- Existing Bun scripts and focused tests first; then applicable lint/types/build, integration/RLS/RPC, authenticated browser E2E and exact-head CI. Discover actual script names before running.
- Railway staging then separately approved production pilot: exact deployed SHA/image, health, redacted logs, authenticated journey and recovery. No deployment for this documentation PR.
- Report PASS/FAIL/BLOCKED/NOT VERIFIED with exact SHA, test counts, URLs, screenshots/logs and next action. Fixtures are not live proof.

## 12. Decisions and open questions

Proposed: Core first (Overview, Brands, Shoots, Planner); Brand Intelligence and Assets follow actual data readiness. Confirm native extension/signed-image delivery, approved identity topology, current schema and release compatibility. Confirm migration ownership of legacy dashboard issues, provider entitlement and semantic search consumer. No code, API, migration, model, task status or production configuration change is authorized by this document.


## 13. Official OpenBot reuse review — implementation guidance

Reviewed upstream main documentation and the BI evaluation README on 2026-12-15; these are reference snapshots, not proof of the installed iPix release. Resolve immutable upstream commits and compare the signed release before implementation.

| Official reference | Reuse / destination | Verification and limits |
| --- | --- | --- |
| [Architecture](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md) | REFERENCE: existing React/Vite shell, Hono server, native runtime, organization REST API, Intelligence threads/realtime | No Next.js runtime or duplicate provider. Native cursor/limit, Idempotency-Key and generated API client patterns; server membership remains mandatory for Supabase. Native notifications trigger read-back, not canonical state. |
| [Configuration](https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md) | ADAPT: config/ipix tenant package and existing deployment configuration | Verify Intelligence entitlement, compatibility and browser gateway; do not rotate working keys or reprovision services. Names only, never secret values. |
| [Deployment](https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md) | REFERENCE: existing Railway signed-image rollout | Native server owns migrations, routines and attachment sweep; no duplicate workers. Verify TLS, auth, private Planner and computer isolation. Shared computer is not a tenant boundary. |
| [Development](https://github.com/CopilotKit/OpenBot/blob/main/docs/development.md) | ADAPT: existing worktree and Bun checks | Local app is Vite against server image; frontend source changes do not prove signed-image delivery. Confirm supported distribution path. API changes require bundled spec and generated client, compatibility tests. |
| [Agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md) | ADAPT: `agent-mastra/` existing AG-UI receiver | Native role/tool guidance exactly once on initial and continuation runs. Use trusted authenticated ingress; no duplicate guidance processor. |
| [Mastra example](https://github.com/CopilotKit/OpenBot/tree/main/agent-mastra) / [package manifest](https://github.com/CopilotKit/OpenBot/blob/main/agent-mastra/package.json) | REFERENCE: existing private Planner | Main manifest declares @ag-ui/mastra 2.1.0 in devDependencies; not proof of installed or bundled version. Inspect lockfile and actual receiver before changes. |
| [Business Intelligence eval](https://github.com/CopilotKit/OpenBot/tree/main/examples/business-intelligence) / [README](https://github.com/CopilotKit/OpenBot/blob/main/examples/business-intelligence/README.md) | MODEL: dashboard visual acceptance tests under IPI-1508/1509 | Evaluation harness, not production dashboard. Reuse scoring approach, not demo SQLite data or simulated server. |
| [Components and surfaces](https://docs.copilotkit.ai/generative-ui/components) / [standard catalog](https://docs.copilotkit.ai/generative-ui/components/standard-catalog) | ADAPT: existing OpenBot GenUI provider/catalog | Upstream docs label A2UI 1.0 implementation experimental. Verify installed support matrix; no second provider, no blanket SDK upgrade. |

### Native tools and agent setup

Core: configure existing Bot role and narrowly granted tools in native setup. Prefer native tool discovery (search_tools, call_found_tool) for granted apps; use typed authorized business reads for brand/shoot data, not arbitrary SQL or browser scraping. Use native cards/forms, plan and subagent tools where the installed release supports them. Native tool gateway authorizes and audits its own calls; private Mastra business tools must separately verify actor, membership and record scope. Do not grant shell/browser/file tools to a business Bot merely because they exist.

For supported Mastra receivers, capability custom["openbot.runGuidance"] version 1 negotiates context-based guidance instead of duplicate system messages. Check `GET <address>/<agent id>/capabilities` using the configured trusted connection. Verify actual installed @ag-ui/mastra, role and granted-tool instructions once per run after tool results, questions, approval and role edits. A private IP alone does not establish trusted ingress. When using OpenBot model gateway, follow upstream maxRetries: 0 on Agent and StreamErrorRetryProcessor to avoid stacked retries; do not change unrelated direct-provider retry policy. Verify Stop, cancellation and continuation.

MVP: native routines for read-only daily briefs, artifacts for reports, research tools for approved public research, native handoffs for specialists. Advanced: Learning/Skills only after tenant scope, entitlement, provenance, review and retention are verified; no autonomous changes to canonical fashion records. Native computer isolation is mandatory before granting browser or shell access across mutually untrusted tenants.

### Component adoption matrix

The documented standard catalog includes the following names; availability in iPix is a release-specific gate.

| Phase | Standard components | Fashion use |
| --- | --- | --- |
| Core | Card, Grid, Row, Column, Title, Text, Badge | Shoot readiness and brand summary |
| Core | Table, TableRow, TableCell, List, Chart (if supported and needed) | Shoot schedule, budget breakdown, trend |
| Core | Form, TextField, TextArea, Select, CheckBox, DateTimeInput, Button | Collect brief inputs and edit draft; server validates submission |
| MVP | Image, ImageGrid, Carousel, Tabs, validated source links or plain text | Moodboard, asset comparison, research sources |
| MVP | Slider, SegmentedControl, ChoicePicker, Modal | Compare options and refine draft filters |
| Advanced | Named surfaces and validated app-state/actions | Update a report area in place; never authorize writes from generated UI |

Keep permanent navigation, filters, record tables and editing workflows deterministic React UI. Use native GenUI for contextual reports and proposals. Do not let generated UI replace canonical dashboard state. In the pinned [OpenBot v1.3.1 release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.1), [OPENBOT_UI](../../app/src/lib/copilot/a2ui.ts) uses 65 of CopilotKit 1.92.0’s 69 standard components plus Breakdown, KpiCard, FilterBar and SourceNote. Map requires an unshipped dependency. Favicon, LinkCard and Citation are omitted to prevent third-party icon requests. Preserve the existing overrides for media, tables, charts and inputs. The [provider](../../app/src/lib/copilot/provider.tsx) sends the catalog only when enabled. Fall back to labeled text with source, date and units. Keep approvals in the authenticated review flow. Exclude HtmlView and arbitrary executable content from business reporting unless separately security-reviewed.

### Business Intelligence pattern and acceptance

The upstream eval imports BUSINESS_INTELLIGENCE_INSTRUCTIONS from shared/bot-templates.ts, captures the native catalog in eval/capture.ts, exercises GenerativeUIMiddleware and scores accepted operations in eval/score.ts. MODEL these patterns for iPix, not the RevOps demo or fixture database. Verify the installed product has chat/canvas targets before relying on them; named page surfaces are an advanced compatibility-gated option.

Example: user asks "Compare this brand's shoot budgets this month." Authorized query returns actual rows and units; native canvas displays ranked horizontal bars and a table, with source and date range. Follow-up "Only approved shoots" updates the same report surface after a fresh authorized query. No result means a clear empty explanation, not invented zero or chart. Trend uses chronological line chart; headline uses a verified KPI composition. No model-selected colors overriding design tokens.

Acceptance for IPI-1508/1509: every displayed number matches authorized query results; source/date/units visible; correct chart type/order; no rejected catalog operations; follow-up updates existing surface; no fabricated data or cross-tenant access; text fallback on renderer failure. Test refresh/replay, filter changes, denied access and malformed actions. Use Inspector where supported to inspect catalog, prompt, surface and rejected operations. Native UI guide and render_ui must reach connected agent; no duplicate middleware.

Upstream focused reference command (run only if present in pinned checkout): `bun test ./examples/business-intelligence/eval/eval.test.ts`. It uses scripted models and fixtures, not live production proof. Adapt the existing iPix test suite and add a real authenticated Mastra run separately. Upstream development checks: `bun run format:check`, `bun run lint`, `bun run typecheck`, `bun run test`, `bun run build`; verify local scripts first. No commands were executed by this documentation review.

### Smallest implementation order

1. IPI-1509: prove native shell and one authorized Brands/Shoots list, deterministic filters and context.
2. IPI-1508/1538: prove native chart/table/form in an existing conversation and canvas if supported; use BI scoring.
3. IPI-1493/1495: connect existing Planner draft and exact-revision approval/save.
4. IPI-1541: grant only required tools and verify delegation and guidance continuation.
5. Reuse proven pattern for other dashboards; add routines, Learning, semantic retrieval and named surfaces only after consumer and compatibility proof.

STOP if signed runtime cannot deliver the customization, actual catalog lacks required safe behavior, or identity/approval proof fails. No new runtime, worker, dashboard framework, vector store or duplicate task is authorized. This review did not inspect the complete upstream Mastra implementation, local lockfile, live Railway or Supabase; these remain Ready gates.

## 14. Individual dashboard implementation plans

See [numbered dashboard plans](dashboards/README.md). This master defines dashboard-specific guidance subordinate to ADR 001 and engineering rules; individual plans expand screen content and acceptance without changing task ownership. Additional documentation review confirmed standard catalog composition, Mastra suspend/resume patterns (not a second approval authority), and Supabase permission-aware retrieval. Context7 documents catalog extension and restricted named surfaces; installed support remains unverified.
