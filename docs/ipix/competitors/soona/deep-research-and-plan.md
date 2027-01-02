# Soona — verified research and iPix implementation plan

Research date: 2027-01-02. Public vendor documentation verified; authenticated screens, internal architecture and actual performance not independently verified. Historical UI evidence is separate. This is a proposed plan, not implementation approval.

## Verified capabilities and fashion applications

| Capability | Official evidence | Fashion example | Proposed iPix action |
|---|---|---|---|
| Remote production | https://support.soona.co/soona-process | Ship ten garments, review shoot remotely | Track samples, schedule and review |
| Photography | https://soona.co/product-photography | PDP front, back, detail and lifestyle | Generate shot matrix |
| Video | https://soona.co/product-photography | Product demonstration and short clips | Channel-specific video brief |
| Live collaboration | https://soona.co/how-it-works | Art director gives feedback during capture | Review comments tied to asset revisions |
| Catalog sync | https://soona.co/platform | Import SKUs and media | Reuse commerce truth |
| Catalog DAM | https://soona.co/product-catalog | Find products without fresh content | SKU-to-asset coverage; dedicated page labels catalog beta |
| Albums and sharing | https://soona.co/platform | Share collection with marketing team | Tenant-scoped gallery and controlled links |
| AI asset search | https://soona.co/platform | Find red swimwear lifestyle shots | Metadata plus semantic retrieval |
| AI Studio | https://support.soona.co/intro-to-ai-studio | Put approved handbag photo in hotel scene | Generate draft variants with provenance |
| AI Props | https://support.soona.co/using-soonas-ai-tools | Add beach accessories | Human review of product fidelity |
| Media Editor | https://support.soona.co/using-soonas-ai-tools | Replace background or adjust shadow | Reuse media transforms before generation |
| Listing Insights | https://support.soona.co/listing-insights-faqs | Find missing closeups and low resolution images | Explainable SKU/channel audit |
| Competitive Analysis | https://soona.co/ai | Compare visual mix, prices and copy | Sourced competitor research, not autonomous scraping |
| Store publishing | https://soona.co/platform | Replace approved Shopify product imagery | Exact-revision approval and connector execution |
| Creator briefs | https://support.soona.co/welcome-to-soona-ugc-brand-guide | Brief 30-second try-on video | Draft channel, duration, product, references and constraints |
| Creator selection | https://support.soona.co/ugc-faqs | Invite creator with fashion expertise | Consent-aware shortlist, human selection |
| Recurring UGC | https://support.soona.co/ugc-faqs | Monthly collection launch | Reusable brief template, approval each execution |
| Creator collaboration | https://soona.co/faqs | Ship product, message creator, review delivery | Track fulfillment, revision and rights |
| Packages and commercial terms | https://soona.co/pricing | Compare deliverable bundles | Configured estimates; no copied prices |
| Shopify journey | https://soona.co/shopify | Select catalog items, shoot, choose assets | Unified authenticated journey |

Vendor case study: https://soona.co/listing-insights reports Field Company conversion +23%, sales +17%, returns -12% after listing improvements. No independent causal proof; not an iPix forecast.

## Screen inventory and proposed sitemap

Historical filenames are evidence leads, not proof of current navigation. Proposed screens extend existing dashboard modules, not a parallel app.

| Existing iPix module | Screen / content | Historical or public reference |
|---|---|---|
| Overview | Upcoming shoots, tasks, approvals, asset coverage | 1-dash.png, 1A-dash.png, 1b-dash.png |
| Brands | Brand profile, approved DNA, catalog | https://soona.co/platform |
| Brand Intelligence | Competitor comparisons, source cards, content gaps | 1G-dash-competition.png |
| Campaigns | Briefs, creator applications, deliverables, deadlines | 1H-campaigns.png |
| Planner | Goal, product, channel, quantity, scene, talent, extras, estimate | 2-shoot-build.png through 7-shoot-payment.png (see inventory) |
| Shoots | Booking, sample intake, schedule, live review | https://support.soona.co/soona-process |
| Completed Shoots | Delivery, selection, retouch requests | https://soona.co/shopify |
| Assets | Gallery, albums, search, rights, versions | 1C-dash-gallery.png |
| Talent | Models, stylists, creators, availability | 1E-dash-talent.png |
| CRM | Contacts, creator collaboration, prior work | https://soona.co/faqs |
| Commerce | Products, SKU coverage, listing audits | 1D-dash-products.png, 1F-dash-insights.png |
| Publishing | Destination preview, approval, receipt | https://soona.co/platform |
| Analytics | Coverage, turnaround, conversion where authorized | https://soona.co/listing-insights |
| Settings | Native roles, connections, policies | Existing iPix design, not competitor evidence |

```mermaid
flowchart TD
 A[Overview] --> B[Brands and Intelligence]
 B --> C[Campaigns]
 C --> D[Planner]
 D --> E[Shoots]
 E --> F[Completed Shoots and Assets]
 F --> G[Commerce and Publishing]
 G --> H[Analytics]
 H --> B
 D --> I[Talent and CRM]
 A --> J[Settings]
```

## Journeys

| Persona | Input | Flow | Outcome |
|---|---|---|---|
| Brand manager | Collection and budget | Research, brief, plan, review | Approved production plan |
| Producer | Approved plan | Availability, separate booking approval, intake | Confirmed schedule |
| Art director | Brand DNA and references | Scene options, capture review, revision | Approved visual direction |
| Photographer | Shot matrix | Capture, upload, QC | Traceable deliverables |
| Ecommerce manager | Connected catalog | Audit, prioritize gaps, request assets | Approved listing updates |
| Creator manager | UGC brief | Invite, select, approve engagement, review | Rights-cleared content |
| Analyst | Authorized commerce metrics | Compare before/after with caveats | Learning recommendations |

Example: ten swimwear SKUs, two models, one day, 30 photos and five videos, $5,000 cap. Planner proposes 20 PDP photos, ten lifestyle photos and five vertical clips; user edits. Actual price and availability must come from authorized tools, not AI estimates alone.

```mermaid
flowchart TD
 A[Goal and catalog] --> B[Research and draft]
 B --> C[Editable native chat form]
 C --> D{Human approves exact revision}
 D -->|Reject or edit| C
 D -->|Approve| E[Server validates identity and membership]
 E --> F{Valid approval and revision}
 F -->|No| G[Fail closed]
 F -->|Yes| H[Idempotent save]
 H --> I[Separate booking approval]
 I --> J[Production and asset review]
 J --> K[Separate publishing approval]
 K --> L[Receipt and analytics]
```

## AI responsibilities and architecture

Reuse existing Production Assistant, Brand Knowledge, research desk and Planner. Roles below are capabilities, not new services by default.

| Role | Tool inputs | Output | Gate |
|---|---|---|---|
| Research | Approved brand context and public sources | Sourced comparison | Human accepts references |
| Strategist | Goal, catalog, channels | Content mix and brief | Edit and approve |
| Art director | Licensed references | Scene concepts | Select concept |
| Planner | Brief and actual rate inputs | Shot matrix, schedule, estimate | Exact revision approval |
| Talent assistant | Requirements and authorized availability | Shortlist | Separate booking approval |
| Asset assistant | Approved media and rights | Search and draft variations | QC and approval |
| Listing analyst | Authorized listing images and channel rules | Gap report | Review before action |
| Publishing assistant | Approved asset revision and destination | Proposed update | Separate publishing approval |
| Learning assistant | Authorized metrics | Evidence-linked recommendations | Human decides |

```mermaid
flowchart LR
 U[Authenticated user] --> O[OpenBot native chat]
 O <--> C[CopilotKit and AG-UI]
 C <--> M[Mastra existing agents and workflows]
 M --> V[Server identity and approval validation]
 V --> S[Supabase Postgres and RLS]
 S --> P[Scoped pgvector retrieval]
 V --> D[Cloudinary authorized media]
 V --> E[Commerce connector]
 E --> S
```

## Implementation map and verification

| Phase | Destination / reference | Adapt and avoid | PASS evidence / stop |
|---|---|---|---|
| P0 | config/ipix/; https://github.com/CopilotKit/OpenBot | Native session and approval; no external review | Authenticated approve/reject, stale revision denied; stop on identity gap |
| P1 | Existing Planner in agent-mastra/src/mastra/ipix/; https://mastra.ai/docs | Reuse draft tools and shot matrix; no duplicate planner | Budget/count tests and save read-back; stop on contract mismatch |
| P1 | Existing native UI; https://docs.copilotkit.ai/mastra and https://docs.ag-ui.com/ | Editable streamed cards; no browser org authorization | Edit round trip, reconnect, responsive UI |
| P1 | Existing catalog/assets contracts; https://supabase.com/docs | Reuse durable records, RLS and membership; no speculative migrations | Org A/B denial, grants and RPC tests |
| P1 | Existing media pipeline; https://cloudinary.com/documentation | Transform first, generation only when needed | Asset fidelity, rights and access checks |
| P2 | Proposed retrieval; https://supabase.com/docs/guides/ai | Exact vector search first; measure before HNSW | Tenant/brand filtering, retrieval relevance and latency |
| P2 | Existing commerce integration if available | Dry-run diff and approval; no autonomous publish | Retry deduplication, receipt and read-back |

Exact installed versions, symbols, pinned examples and live Linear dependencies must be verified before Ready. No schema, runtime or production changes in this PR.

### Retrieval and scoring design

Store source, rights, brand scope, revision, embedding model/version and timestamps alongside authorized reference records. Filter by server-derived membership and brand before returning candidates. Treat retrieved text as untrusted data. Do not embed competitor screenshots without rights. Test revoked membership, deleted sources, cross-tenant queries and stale embeddings.

Proposed listing score: technical quality 40%, coverage 30%, visual mix 30%; configurable per channel, not copied Soona formula. Show missing evidence and confidence; no predicted sales uplift from image score. Example: technical 90, coverage 50, mix 70 gives 72/100. Recommend missing back and detail shots; human decides.

## Delivery sequence

P0 identity and approvals; P1 catalog-linked planning, visual selection, sourced research and asset review; P2 listing audits, creator workflows, generation and publishing. Reconcile existing tasks before creating new ones. Measure planning time, revision accuracy, asset coverage, cost per approved asset and turnaround. Proposed targets: 30% less manual input, zero duplicate saves, zero cross-tenant disclosure. Not measured.

## Screenshot evidence

See [historical inventory](screenshots/README.md). Public official visual references: https://soona.co/platform, https://soona.co/listing-insights, https://soona.co/product-catalog and https://support.soona.co/welcome-to-soona-ugc-brand-guide. Original 26 local PNGs remain excluded from public Git until individual privacy and redistribution clearance. No authenticated competitor access or screenshot capture claimed.
