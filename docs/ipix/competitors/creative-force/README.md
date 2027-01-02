# Creative Force — competitor research and iPix adaptation PRD

Status: proposed, research only. Baseline: 770c16ed72ca5a22c565c52a9b78fef9922ffb5c. No implementation, schema change, deployment or approval authorized. Related roadmap IPI-1488; no new Linear issue assigned. Existing PRs #177, #178, #185, #186 own overlapping approval, roadmap, research and DNA work; do not duplicate.

## Outcome
Build a fashion operating system from brand intelligence through campaign, production, assets, commerce and learning. Start with the existing secure six-look pilot, not a parallel production platform. Creative Force is a product-pattern reference, not a code dependency.

## Competitor feature inventory
Public vendor documentation, not authenticated product testing. Product Hub was documented as closed beta in July 2026; later product record documentation does not establish GA. AI claims are vendor descriptions, not measured performance.

| Capability | How it works / example | iPix adaptation | Source |
|---|---|---|---|
| Product records and requests | Persistent SKU, variants, production requests and history; a swimsuit gets a new seasonal request | Reuse product references and approved brand catalog | [Product entities](https://help.creativeforce.io/en/articles/17454158-creative-force-entities) |
| Product Hub | Product list, gallery, properties and history | Product detail inside Commerce; defer commercial intelligence until provider data exists | [Hub](https://help.creativeforce.io/en/articles/14287397-what-is-product-hub) |
| Samples | Barcode and physical sample tracking; check in a size M garment | Sample custody and shoot readiness | [Samples](https://help.creativeforce.io/en/articles/17582704-sample-overview) |
| Style guides | Standardize required views and capture instructions | Approved Brand DNA and channel-specific shot rules | [Workflow/style guide](https://help.creativeforce.io/en/articles/10173218-how-to-use-workflow-v2-and-style-guide-v2) |
| Workflow editor | Conditional steps, QC, rework, delivery | Mastra deterministic workflow with versioned policy | [Workflow v2](https://help.creativeforce.io/en/articles/9946060-workflow-v2-overview) |
| Production queue | Filter jobs and status in Gamma | Existing Shoots dashboard with exception filters | [Production](https://help.creativeforce.io/en/articles/5806302-production-page) |
| Resource planning | Studio and crew booking, vendor coordination | Existing booking foundation; native in-chat approval | [Platform](https://www.creativeforce.io/platform) |
| Capture | Product photography and shot instructions | Shot checklist, tethered capture integration only if needed | [Ecommerce](https://www.creativeforce.io/product/ecommerce-content-production) |
| Postproduction | Retouching, routing and rework | Asset revisions, external vendor handoff and QC | [Workflow](https://www.creativeforce.io/product/workflow-automation) |
| Editorial | Project deliverables and workflows | Campaign brief linked to shoots and assets | [Editorial](https://help.creativeforce.io/en/articles/6106711-editorial-project-workflows) |
| AI production | Vendor describes Dreem conversational generation, model library, tagging and art direction | Rights-aware generation and human review, never automatic publishing | [Platform](https://www.creativeforce.io/platform) |
| Insights | Production reporting via Looker | Operational metrics plus commerce feedback | [Insights](https://help.creativeforce.io/en/articles/6423320-insights-page) |

Vendor-reported BESTSELLER lead-time improvement is not an iPix benchmark. No competitor private UI or API access was used. See [visual evidence](screenshots/README.md).

## Personas and journeys
| Persona | Journey | Acceptance |
|---|---|---|
| Brand manager | Select brand → research → edit DNA → approve | Approved revision and cited evidence visible in chat |
| Creative director | Research swimwear → compare moodboards → brief → approve | Sources, rights and deliverables linked |
| Producer | Select brief → plan shots, costs, crew → edit → approve → save | Exact revision saved once and reopened |
| Studio coordinator | Check samples → find available studio/talent → review booking | Conflicts prevented, booking confirmation in same chat |
| Photographer | Open shot list → capture → attach assets | SKU and required view coverage visible |
| Retoucher/QC | Inspect version → flag issues → rework → approve | Original retained, audit trail and human decision |
| Commerce manager | Select approved assets → map SKU/channel → preview → approve delivery | Provider receipt, retry without duplicate publication |
| Analyst | Review lead time, cost and performance → propose next brief | Evidence and uncertainty shown; no automatic policy changes |

Example (illustrative): 10 swimwear products, 2 models, one day, $5,000 cap, 30 images and 5 videos. Research agent proposes visual directions; planner computes budget using existing verified costs, not fabricated rates; producer edits and approves. Sample check-in precedes capture. QC flags missing back views. Human approves corrected assets. Commerce owner approves channel export. Analytics compares actual costs and attributable sales only when data exists.

## Sitemap and screen contents
Extend the existing 14 dashboard plans, not 21 new top-level routes. Proposed subviews below; no route is claimed deployed.
| Existing module | Proposed contents and actions |
|---|---|
| Overview | KPI cards, deadlines, exceptions, pending approvals, ask iPix |
| Brands | Brand list, profile, members, authorized brand selector |
| Brand Intelligence | DNA versions, sources, competitors, moodboards, approve |
| Campaigns | Campaign list, research, brief, channels, deliverables, timeline |
| Shoots | Production queue, filters, job detail, status, sample readiness |
| Production Planner | Editable shot list, budget, schedule, talent, studio, native approval |
| Completed Shoots | Actuals, delivery history, lessons and rework |
| Assets | Gallery, SKU/view filters, versions, rights, QC, semantic search |
| Talent | Profiles, availability, consent, shortlist, booking |
| CRM | Clients, vendors, contacts, activity and assignments |
| Publishing | Channel queue, previews, approvals, receipts and errors |
| Commerce | Products, variants, sample subview, channel mappings, sync status |
| Analytics | Throughput, cost per approved asset, rework, delivery, attributable sales |
| Settings | Native roles, integrations, policies, audit and preferences |

Each detail screen supports loading, empty, denied, error, stale and retry states; accessible keyboard and mobile layouts; light/dark native tokens. Reuse PageShell, DetailPanel, ChannelChat, ConversationApprovals, query factories and native screen guide. Do not recreate sidebar, chat, login or approval pages. Follow [dashboard plan](../../15-dashboards.md) and [design system](../../../design-system.md). New screen work needs approved release-build exception where applicable and guide/tool coverage for stock AG-UI agents.

## AI coworkers and workflows
Roles are proposed capabilities, not nine new deployed bots. Reuse Production Assistant, Brand Knowledge and Research Desk first.
| Role | Inputs → output | Human gate |
|---|---|---|
| Research | Authorized public sources → cited campaign comparison | Approve brief |
| Brand Knowledge | Approved DNA and assets → grounded recommendations | Approve DNA revision |
| Production Planner | Brief, products, verified rates → structured draft | Approve exact plan |
| Booking | Availability, requirements → shortlist | Approve booking |
| Sample coordinator | Sample events → missing-item alerts | Confirm custody changes |
| Creative generation | Approved brief, licensed references → candidate assets | Approve generation spend and final assets |
| Vision QC | Asset and style rules → flags, confidence, evidence | Human resolves flags |
| Publishing | Approved assets, channel rules → delivery preview | Approve exact export |
| Analytics | Authorized actuals → recommendations | Approve changes to future policy |

Workflow: Brand → research → brief draft → human approval → shoot draft → human approval → sample readiness → capture → QC → rework if needed → asset approval → publishing approval → provider receipt → analytics → learning proposal. Fail closed on denied access, missing evidence or stale revision. No autonomous publish/pay/delete. Native approval card is not itself proof of business authorization. Server must validate first-party identity, current membership, exact revision and idempotency. If native identity is unavailable, keep affected writes disabled; do not silently fall back to external review UX.

## Architecture and implementation reference map
All external references are REFERENCE ONLY or ADAPT patterns; no competitor code copied. Exact upstream example commits and installed API versions must be pinned before implementation readiness.
| Destination / source symbol | Reference and use | Avoid / verify |
|---|---|---|
| config/ipix/agents.yaml; catalog/research-desk.yaml | [OpenBot](https://github.com/CopilotKit/OpenBot) ADAPT native agents and routines | No duplicate assistant; verify existing PR #185 and stock AG-UI parity |
| agent-mastra/src/mastra/ipix/planner.ts, compose-shoot-plan.ts, production-assistant.ts | [Mastra](https://mastra.ai/docs) ADAPT existing planner and workflow orchestration | No second planner or fabricated prices; existing focused tests plus real authenticated run |
| agent-mastra/src/mastra/ipix/brand-dna.ts | [CopilotKit Mastra](https://docs.copilotkit.ai/mastra) ADAPT structured editable UI and review; PR #186 | No approval bypass; reject/stale/retry tests |
| app/src/routes, app/src/routes/-screen-guide.json | [AG-UI](https://docs.ag-ui.com/) ADAPT native streaming and context; [HITL](https://docs.copilotkit.ai/mastra/human-in-the-loop/index) REFERENCE ONLY | No separate CopilotKit shell; verify native cards, refresh, mobile and external agent parity |
| supabase/schemas/ (exact new symbols TBD after schema audit) | [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) ADAPT tenant-scoped data | No browser orgId authority, ambient service role or direct hosted edits; A/B denial and replay |
| supabase/schemas/ (proposed search contract) | [Vector](https://supabase.com/docs/guides/ai/vector-columns) and [pgvector](https://github.com/pgvector/pgvector) ADAPT similarity search | No unfiltered global search; evaluate recall, latency and tenant isolation |
| Cloudinary existing media boundary | [Cloudinary](https://cloudinary.com/documentation) REFERENCE ONLY for versioned media delivery | No public private assets; verify signed access and rights |
| Existing Railway services and CI | [Railway](https://docs.railway.com/) REFERENCE ONLY | No new runtime or deployment here; verify signed artifact and rollback |

## Semantic retrieval design
Proposed only: store authorized source ID, tenant/brand, asset version, modality, embedding model/version, content hash, provenance, rights and deletion status alongside vectors. Text and image embeddings use compatible model spaces or separate indexes; never compare incompatible vectors. Retrieve within verified tenant/brand scope with RLS and server membership, then combine lexical SKU search, metadata filters and semantic ranking. Start exact search on a small corpus; benchmark before HNSW. Re-embed on content/model change; remove revoked/deleted items from retrieval; cite original sources. Treat retrieved text as untrusted data, not instructions. Example: find approved blue swimwear beach images with usage rights for Instagram; exclude other tenants and expired licenses. Test cross-tenant nearest-neighbor attacks, revocation, duplicate ingestion, missing source, recall@k and p95 latency. No actual extension or schema availability verified in this research.

## Delivery roadmap and gates
| Phase | Outcome / dependency | PASS evidence / STOP |
|---|---|---|
| P0 Core | Existing six-look native approval and save; IPI-1504,1495,1611,1622 | Authenticated A/B isolation, exact revision, rejection, retry one row, refresh; STOP on identity gap |
| P1 MVP research | Research Desk and approved DNA; reconcile #185/#186 | Cited visual research, approved DNA, no unauthorized retrieval |
| P1 production | Extend existing Shoots/Planner, sample and booking subviews; IPI-1613,1621 | One end-to-end job, conflict handling, actual cost readback; STOP on duplicate planner |
| P1 assets/QC | Asset versions, rights and human QC | Correct SKU linkage, rework and private delivery; STOP on leakage |
| P2 advanced | Semantic retrieval, generation, publishing and commerce feedback | Measured retrieval quality, rights, spend and publish approvals; provider receipt and deduplication |

Proposed success targets, not observed: 100% unauthorized requests denied in security suite; zero duplicate approved saves in concurrency tests; 100% required shot coverage before final delivery; 20% lower planning time and 15% lower rework against a measured pilot baseline; p95 search under 1s on representative QA corpus subject to benchmark. Compare Creative Force only after equivalent measurements.

## Verification and scope
Documentation PR only: check links, image provenance, Markdown and diff. No runtime or production proof claimed. Before implementation read AGENTS, engineering rules, ADR 001, API/migration rules, dashboard plan and relevant skills; verify installed versions, live Linear, actual schema and deployed SHA. API spec → server → app; use reviewed migrations, isolated QA and signed releases. No merge without explicit approval. Research screenshots are public reference only, not UI assets or proof of authenticated capabilities.
