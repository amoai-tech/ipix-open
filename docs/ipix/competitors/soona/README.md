# Soona competitor research and iPix adaptation

Status: proposed research, not implementation authority. Historical evidence: [UX research](historical-ux.md) and [26-image inventory](screenshots/README.md). See [verified deep research and implementation plan](deep-research-and-plan.md) for current public evidence, sitemap, workflows, AI roles and acceptance gates. Remaining public links below are research leads; authenticated functionality and pricing are not independently verified.

## Product lessons and proposed features

| Area | Soona reference | iPix adaptation and example | Priority |
|---|---|---|---|
| Goal-first shoot builder | [Photography](https://soona.co/product-photography) | Launch 10 swimwear SKUs; propose PDP, campaign and social shots from approved Brand DNA | P1 |
| Video | [Video production](https://soona.co/video-production) | Propose five vertical clips with shot lists and channel specs | P1 |
| UGC | [UGC](https://soona.co/ugc) | Draft creator brief, usage rights and review checklist | P2 |
| Packages | [Packs](https://soona.co/packs) | Compare editable deliverable bundles against a budget cap | P1 |
| Talent | [Models](https://soona.co/models), [Stylists](https://soona.co/stylists) | Visual shortlist; existing booking domain confirms availability | P1 |
| Virtual production | Historical shoot flow | Review remote capture options and approvals inside authenticated session | P2 |
| Post-production | [Post-production](https://soona.co/post-production) | Assign retouching, review crops, request revisions | P1 |
| Product catalog | [Catalog](https://soona.co/product-catalog) | Reuse commerce product truth and variants; avoid duplicate records | P1 |
| AI | [AI](https://soona.co/ai) | Recommend visual concepts, draft briefs and validate deliverables; no autonomous publishing | P1 |
| Listing intelligence | [Listing insights](https://soona.co/listing-insights) | Identify missing PDP angles or channel assets; propose reshoot | P2 |
| Competition | Historical competition screen | Research public campaigns with source links, date and uncertainty | P1 |
| Commerce | [Platform](https://soona.co/platform#shopify-amazon) | Map approved assets to SKU/channel; publish only after approval | P2 |

## User journey

Brand operator selects launch goal, products, channels and budget → AI proposes content mix → editable visual scene and talent cards → operator revises → existing Planner validates plan and price assumptions → native approval card → server verifies identity, membership and exact revision → save once → separate approved booking → capture, review, delivery → analytics and learning.

Example (illustrative, not Soona pricing): 10 swimwear products, two models, one day, $5,000 cap, 30 photos and five videos. AI proposes channel crops and scenes, flags missing availability and cost inputs, and asks only unresolved questions. The operator approves the exact plan; no payment or booking is inferred from draft approval.

## Dashboard mapping

Reuse [existing dashboard plan](../../15-dashboards.md), not a second dashboard suite.

| Existing iPix surface | Proposed content |
|---|---|
| Overview | Upcoming shoots, approvals, asset readiness, budget |
| Brands / Brand Intelligence | Approved DNA, catalog context, sourced competitor research |
| Campaigns | Objective, channel mix, content packages, briefs |
| Planner / Shoots | Progressive visual wizard, quantities, scenes, talent, estimate, approval |
| Talent / CRM | Model, stylist and creator shortlist, rights, booking status |
| Completed Shoots / Assets | Gallery, QC, revisions, SKU mapping, delivery |
| Commerce / Publishing | Listing gaps, channel specs, approved publishing |
| Analytics | Cost per approved asset, turnaround, channel performance |
| Settings | Existing permissions, integrations and governance |

## AI roles and implementation references

These are responsibilities, not a mandate to create separate agents. Reuse Production Assistant, Brand Knowledge, research desk and Planner first.

| Responsibility | Example | Human gate |
|---|---|---|
| Research | Compare sourced swimwear campaigns | Accept references |
| Content strategist | Recommend 30 photos and five videos | Approve mix |
| Art direction | Visual scene and styling options | Select or edit |
| Planner | Draft schedule, shot list, estimate | Approve exact revision |
| Talent matching | Recommend candidates by requirements | Select; separately approve booking |
| Asset QC | Flag missing crops or inconsistent styling | Accept or request rework |
| Commerce intelligence | Identify missing PDP images | Approve publishing or reshoot |

| Layer | Reference and destination | Adapt / avoid / verify |
|---|---|---|
| OpenBot | [Upstream](https://github.com/CopilotKit/OpenBot), config/ipix/ | ADAPT native authenticated chat and approvals; no external review pages; verify one-session approve/reject |
| CopilotKit | [Mastra integration](https://docs.copilotkit.ai/mastra) | ADAPT editable generative UI and AG-UI state; no browser authorization; verify streaming and edit round-trip |
| Mastra | [Docs](https://mastra.ai/docs), agent-mastra/src/mastra/ipix/ | ADAPT existing planner and research tools; no duplicate orchestration; verify focused tests and idempotent save |
| Supabase | [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) | REFERENCE ONLY existing schema and server membership checks; no schema from competitor notes; verify Org A/B isolation |
| pgvector | [Vector docs](https://supabase.com/docs/guides/ai) | Proposed retrieval of approved brand references and licensed assets with tenant/brand filters, provenance and embedding version; exact search first, index only after measurement; verify cross-tenant denial |
| Cloudinary | [Docs](https://cloudinary.com/documentation) | REFERENCE ONLY existing media delivery; no competitor imagery as production assets; verify authorized asset delivery |

Before implementation: inspect installed versions and exact symbols, pin upstream examples, reconcile Linear and existing PRs, verify actual database contracts, then define focused acceptance tests. No new runtime, schema or dependencies authorized here.

## Roadmap and acceptance

P0: native identity, approval, exact revision, idempotency and tenant isolation.
P1: goal-first planner, visual recommendations, packages, catalog reuse, campaign research and asset review.
P2: UGC, listing intelligence, commerce publishing and learning.

Proposed targets (not measured): 30% fewer manual planning inputs, 100% approved-revision save match, zero duplicate saves and zero cross-tenant disclosure. Measure against existing authenticated journey before claiming improvements.

## Public source inventory

User-supplied links; deduplicated. Authenticated competitive analysis is a sign-in route, not evidence of accessible current functionality.

- [Home](https://soona.co/)
- [Photography](https://soona.co/product-photography)
- [Video](https://soona.co/video-production)
- [UGC](https://soona.co/ugc)
- [Packs](https://soona.co/packs)
- [Pro services](https://soona.co/pro-services)
- [Post-production](https://soona.co/post-production)
- [Platform](https://soona.co/platform)
- [AI](https://soona.co/ai)
- [Listing insights](https://soona.co/listing-insights)
- [Product catalog](https://soona.co/product-catalog)
- [Competitive analysis sign-in](https://book.soona.co/user/anytime#/sign-in?redirect=/account/%253CaccountId%253E/competitive-analysis)
- [Shopify and Amazon](https://soona.co/platform#shopify-amazon)
- [Inspiration](https://soona.co/inspiration)
- [Case studies](https://soona.co/case-studies)
- [The Checkout](https://soona.co/the-checkout)
- [FAQs](https://soona.co/faqs)
- [Pricing](https://soona.co/pricing)
- [Enterprise](https://soona.co/enterprise)
- [UGC creators](https://soona.co/ugc-creators)
- [Models](https://soona.co/models)
- [Stylists](https://soona.co/stylists)
- [Headshots](https://soona.co/headshots-for-all)
- [Beauty](https://soona.co/product-photography/beauty-photography)
- [Wellness](https://soona.co/wellness)
- [Food and beverage](https://soona.co/product-photography/food-and-beverage-photography)
- [Clothing](https://soona.co/product-photography/clothing-photography)
- [Jewelry](https://soona.co/product-photography/jewelry-photography)
- [Pets](https://soona.co/pets)
- [Home goods](https://soona.co/home-goods)
- [About](https://soona.co/about)
- [Locations](https://soona.co/locations)

## Comparison with Creative Force

[Creative Force](../creative-force/README.md) emphasizes enterprise production orchestration; Soona historical evidence emphasizes progressive, visual buying and planning. Combine the two patterns in existing iPix surfaces: simple goal-first entry with robust production tracking behind it. Do not copy competitor branding, proprietary UI or infrastructure.
