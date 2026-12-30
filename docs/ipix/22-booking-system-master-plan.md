# iPix booking system — product and engineering master plan

Status: proposed, 30 December 2026. Documentation only. [IPI-1594](https://linear.app/amo100/issue/IPI-1594) owns the domain contract; [IPI-1595](https://linear.app/amo100/issue/IPI-1595), [IPI-1596](https://linear.app/amo100/issue/IPI-1596) and [IPI-1597](https://linear.app/amo100/issue/IPI-1597) own implementation. This plan does not approve DDL, payments or deployment. Follow [engineering rules](engineering-rules.md), [ADR 001](adr/001-migrate-ipix-into-openbot.md), [dashboard plan](15-dashboards.md), [CopilotKit plan](19-openbot-copilotkit-plan.md) and [Mastra completion plan](20-mastra-completion-plan.md).

## 1. Outcome and baseline

A producer can book a studio independently or assemble an entire fashion shoot, compare real availability and costs, edit a proposal, approve its exact revision, and track supplier confirmation. One reservation ledger, separate domain catalogs. No legacy production dependency.

Baseline: [PR 160](https://github.com/amoai-tech/ipix-open/pull/160) merged at ad51b270e95044a7edccbca4c8c59b77ab218b1d. [Existing schema](../../supabase/schemas/talent.sql) has 11 private tables, person/space/equipment resources, approved-shoot-bound requests and exclusion constraints. IPI-1594 keeps two of them in `talent` and moves nine to `booking`. It is not a complete booking product. Standalone booking, domain separation, authorized RPCs, UI and supplier workflows are proposed. Reconcile hosted status with IPI-1532; no new runtime certification here.

## 2. Stakeholders

| Role | Jobs | Permissions |
| --- | --- | --- |
| Brand owner | Budget, approve shoot and spend | Current tenant role; explicit approval |
| Producer | Search, shortlist, schedule, negotiate, draft | Authorized editor; no implicit payment |
| Creative director | Review casting, styling, location and backgrounds | Scoped review; approval only if entitled |
| Talent / agent | Portfolio, rates, usage rights, accept invitation | Own profile and assigned request only |
| Photographer / crew | Skills, availability, deliverables | Own schedule and assigned work |
| Studio / location manager | Rooms, amenities, permits, opening hours | Own catalog and assigned bookings |
| Equipment supplier | Inventory, pickup, return, damage | Own stock and assigned bookings |
| Finance | Quotes, deposits, invoices, refunds | Separate financial authority |
| Viewer / client | Read schedule and approved status | Read-only, scoped |
| Platform operator | Support and incident investigation | Audited least privilege; no default tenant bypass |

External supplier identities and sharing require a separately reviewed invitation contract. Core may use authorized internal staff recording verified supplier evidence rather than building a marketplace.

## 3. Catalogs and booking types

| Domain | Core | MVP / advanced | Example |
| --- | --- | --- | --- |
| Talent | Model/performer profile, portfolio, availability, consent | Casting, usage territory/term, agency, renewals | Two swimwear models |
| Crew | Photographer, videographer, stylist, makeup, hair, producer, lighting | Skills, team packages, travel | Photographer plus assistant |
| Studios | Studio and room, capacity, hours, amenities, rate | Add-ons, overtime, setup buffers | Eight-hour cyclorama |
| Locations | Villa, beach, hotel, rooftop, access, permit | Weather contingency, insurance, scouting | Resortwear villa |
| Equipment | Camera, lens, lighting, audio, quantity | Serial tracking, maintenance, pickup/return | Two strobes |
| Backgrounds | Physical backdrop dimensions, material, color, stock | Digital licenses, generated scenes, consumable paper | Pink seamless roll |
| Photoshoots | Existing approved shoot, requirements, budget | Multi-day, call sheets, production tracking | 10 products, 30 images |
| Services | Retouching, editing, catering, transport, delivery window | SLA, milestones, revisions | 50 edited images |
| Packages | Versioned bundle and line items | Supplier quotes, substitutions | Studio + photographer + lighting |
| AI production | Existing approved generation workflow | Virtual scenes, digital models, rights and job capacity | Digital product background |

Physical reusable backgrounds are equipment resources; consumables use inventory consumption, digital backgrounds use asset/licensing records, not exclusive time slots. Service deadlines are not automatically exclusive reservations. Packages expand into canonical resource allocations; never double-reserve the bundle itself.

Booking modes: standalone hourly/day rental; person shift; quantity-based rental; multi-resource shoot; recurring series (MVP, each occurrence checked); multi-day production; service delivery; quote/request-to-book; instant confirmation only after policy, authorization and supplier authority are proven. Distinguish inquiry, hold, confirmation and payment.

## 4. Architecture

```mermaid
flowchart TD
  U["Brand producer or authorized supplier"] --> O["Native OpenBot chat and workspace"]
  O --> C["CopilotKit and AG-UI"]
  C --> M["Shared Mastra registry"]
  O --> A["Authorized server API"]
  M --> A
  A --> D["Supabase business data and booking RPC"]
  A --> H["Cloudinary media"]
  A --> V["Optional tenant-scoped vector search"]
  A --> P["Future payment adapter"]
  P --> S["Stripe"]
  S --> W["Verified webhook inbox"]
  W --> A
  D --> A
  A --> O
```

| Layer | Reuse first | Proposed addition |
| --- | --- | --- |
| OpenBot | Native sessions, bots, tools, templates, approvals, Pages, screen guide, Intelligence | Booking jobs and scoped workspace; verify native release support |
| Frontend | Existing React/Vite, tokens, shadcn/Base UI, generated API client, TanStack Query | Catalog filters, availability grid, quote form, readiness board |
| CopilotKit | Existing runtime, AG-UI events, native render_ui and updateComponents | Typed resource cards, editable quote, conflict and approval cards |
| Mastra | Existing agent registry, Planner, tools, workflows, memory | Booking Coordinator and deterministic availability tools |
| Backend | Existing authorized server and per-user Supabase boundary | Versioned booking API, transactional commands, supplier evidence |
| Supabase | Auth, Postgres, RLS, private schemas, constraints | Forward migration and RPCs; optional Realtime authorized readback |
| pgvector | Optional semantic retrieval after measured need | Tenant-filtered portfolio/style matching; never availability truth |
| Cloudinary | Existing media delivery | Signed authorized portfolio/studio images; rights metadata in Postgres |
| Stripe | None assumed | Hosted Checkout for approved deposits; Connect only if marketplace justified |
| Calendar | Native connected apps if entitled | Google/Microsoft busy evidence with freshness, no auto-write |
| Railway / CI | Existing services, GitHub Actions, Bun tests | Existing deployment gates, no second runtime |

Do not introduce another chat, auth, approval, memory, booking database or orchestration framework. Verify installed component APIs and lockfile before choosing hooks. OpenBot native cards first; CopilotKit custom components only for missing functionality. Follow [app guidelines](../app-guidelines.md) and [design system](../design-system.md).

## 5. Logical ERD (target domains, including later phases)

```mermaid
erDiagram
  ORGANIZATION ||--o{ BRAND : owns
  ORGANIZATION ||--o{ RESOURCE : owns
  ORGANIZATION ||--o{ BOOKING_GROUP : owns
  BRAND ||--o{ SHOOT : commissions
  SHOOT o|--o| BOOKING_GROUP : coordinates
  RESOURCE ||--o| TALENT_PROFILE : describes
  RESOURCE ||--o| CREW_PROFILE : describes
  ORGANIZATION ||--o{ STUDIO : owns
  STUDIO ||--|{ STUDIO_SPACE : contains
  RESOURCE ||--o| STUDIO_SPACE : represents
  RESOURCE ||--o| LOCATION : represents
  RESOURCE ||--o| EQUIPMENT_UNIT : represents
  ORGANIZATION ||--o{ SERVICE_OFFER : owns
  SERVICE_OFFER ||--o{ DELIVERY_MILESTONE : supplies
  REQUEST_REVISION ||--o{ DELIVERY_MILESTONE : specifies
  TALENT_PROFILE ||--o{ SOURCE_CONSENT : requires
  RESOURCE ||--o{ AVAILABILITY_RULE : schedules
  RESOURCE ||--o{ AVAILABILITY_EXCEPTION : overrides
  BOOKING_GROUP ||--o{ REQUIREMENT : specifies
  BOOKING_GROUP ||--o{ BOOKING_REQUEST : contains
  REQUIREMENT ||--o{ SHORTLIST_ENTRY : lists
  RESOURCE ||--o{ SHORTLIST_ENTRY : matches
  BOOKING_REQUEST ||--o{ REQUEST_REVISION : versions
  REQUEST_REVISION ||--o{ RESERVATION : allocates
  REQUIREMENT ||--o{ RESERVATION : fulfills
  RESOURCE ||--o{ RESERVATION : reserves
  REQUEST_REVISION ||--o{ BOOKING_EVENT : audits
  ORGANIZATION ||--o{ PACKAGE : owns
  PACKAGE ||--|{ PACKAGE_ITEM : contains
  RESOURCE o|--o{ PACKAGE_ITEM : supplies
  SERVICE_OFFER o|--o{ PACKAGE_ITEM : supplies
```

Proposed domain ownership: talent (models), crew, studio, location, equipment, service, existing shoot, shared booking. Every tenant-owned relationship must enforce org_id with composite keys or an equivalent proven constraint. Optional shoot link must validate exact approved revision and tenant; standalone must not invent a shoot. Profile type must match resource type. Existing talent tables and qualified function bodies must be mapped before migration; do not blindly move schemas or create a second ledger. Preserve identifiers, audit, RLS, ACLs and old API semantics. Price snapshots store integer minor units, currency, rate unit, tax/fee assumptions and validity. Use UTC half-open ranges, IANA timezone, setup/travel/cleanup buffers, capacity units and trusted freshness. Unknown availability is not free. Preserve exclusion semantics (rekey one_active_revision as described below) and serialize requirement capacity; lock in stable order and bound whole-transaction retries for 40001/40P01.

### Physical ERD implemented by IPI-1594

This is the schema in `supabase/schemas/booking.sql` and `supabase/schemas/talent.sql` on the IPI-1594 implementation branch. It is not on the hosted database until IPI-1532 approves the release. Every foreign key below includes `org_id` unless it points at `public.organizations` or `shoot.shoots`.

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ GROUPS : owns
  ORGANIZATIONS ||--o{ RESOURCES : owns
  SHOOTS |o--o| GROUPS : links
  RESOURCES ||--o| TALENT_PROFILES : describes
  TALENT_PROFILES ||--o{ SOURCE_CONSENTS : records
  RESOURCES ||--o{ AVAILABILITY_RULES : schedules
  RESOURCES ||--o{ AVAILABILITY_EXCEPTIONS : overrides
  GROUPS ||--o{ REQUIREMENTS : needs
  GROUPS ||--o{ REQUESTS : contains
  REQUIREMENTS ||--o{ SHORTLIST_ENTRIES : lists
  RESOURCES ||--o{ SHORTLIST_ENTRIES : matches
  REQUESTS ||--o{ REQUEST_REVISIONS : versions
  REQUEST_REVISIONS ||--o{ RESERVATIONS : allocates
  REQUIREMENTS ||--o{ RESERVATIONS : fulfills
  RESOURCES ||--o{ RESERVATIONS : reserves
  REQUEST_REVISIONS ||--o{ EVENTS : audits
  GROUPS {
    uuid org_id PK
    uuid id PK
    uuid shoot_id UK "null for standalone"
  }
  RESOURCES {
    uuid org_id PK
    uuid id PK
    text kind "person, space or equipment"
    int capacity
    text time_zone
  }
  REQUIREMENTS {
    uuid org_id PK
    uuid booking_group_id PK
    uuid id PK
    text role_name
    int quantity
  }
  REQUESTS {
    uuid org_id PK
    uuid booking_group_id PK
    uuid id PK
  }
  REQUEST_REVISIONS {
    uuid org_id PK
    uuid booking_group_id PK
    uuid request_id PK
    int revision PK
    int shoot_revision "null for standalone"
    text plan_hash "null for standalone"
    jsonb allocations
    timestamptz starts_at
    timestamptz ends_at
  }
  RESERVATIONS {
    uuid org_id PK
    uuid booking_group_id PK
    uuid request_id PK
    int revision PK
    uuid resource_id PK
    int unit_no PK
    uuid requirement_id FK
    int allocation_unit
    tstzrange occupied
    text state "held, confirmed, released or expired"
    timestamptz hold_until
  }
  EVENTS {
    uuid org_id PK
    uuid booking_group_id PK
    uuid request_id PK
    int revision PK
    uuid actor_id PK
    text event_type PK
    text command_key PK
    jsonb payload
    text payload_hash
  }
  SHORTLIST_ENTRIES {
    uuid org_id PK
    uuid booking_group_id PK
    uuid requirement_id PK
    uuid resource_id PK
  }
```

A shoot has at most one group. The database, not the caller, refuses a reservation unless its exact revision has an approved `decision` event. This applies to standalone and shoot-linked bookings alike. Any other decision permanently blocks new reservations and confirmations on that revision, so a change of mind needs a new revision. It does not release existing reservations; the IPI-1595 function that records it must.

### Canonical schema naming contract

Talent means models and performers, not the reservation engine. Reuse the existing PostgreSQL ledger; the following is the target physical ownership, implemented by IPI-1594 and not yet deployed.

| Existing table | Target table |
| --- | --- |
| talent.talent_profiles | talent.talent_profiles |
| talent.source_consents | talent.source_consents |
| talent.resources | booking.resources |
| talent.availability_rules | booking.availability_rules |
| talent.availability_exceptions | booking.availability_exceptions |
| talent.requirements | booking.requirements |
| talent.shortlist_entries | booking.shortlist_entries |
| talent.requests | booking.requests |
| talent.request_revisions | booking.request_revisions |
| talent.reservations | booking.reservations |
| talent.events | booking.events |

IPI-1594 adds one table, booking.groups. Core catalogs crew.profiles, studio.studios, studio.spaces and location.locations are added with the first screen or tool that reads them. Core equipment is a booking.resources row with kind equipment and a capacity; it has no detail table. Reuse existing shoot domain. MVP: equipment.items (serials, maintenance), service.offers, booking.delivery_milestones, booking.packages, booking.package_revisions and booking.package_items. Create only tables required by the approved physical contract.

Destination declarations: supabase/schemas/booking.sql and talent.sql now; one file per later domain (crew.sql, studio.sql, location.sql, equipment.sql, service.sql), each with its own RLS and revokes; corresponding booking SQL and concurrency tests, preserving existing coverage. API domain booking; Mastra Booking Coordinator; OpenBot Bookings. No new reservation engine.

Prefer identity-preserving ALTER TABLE SET SCHEMA for existing tables if dependency and compatibility rehearsal passes. Inventory pg_depend, pg_constraint, pg_trigger, pg_proc, RLS, ACLs, default privileges, qualified function bodies, generated types and callers. Update affected function definitions and grants explicitly; preserve private schema exposure. Do not assume moving tables rewrites textual function bodies. Keep old released callers compatible; if compatibility cannot be proven, defer relocation rather than duplicate the ledger. Generate a reviewed forward migration using the repository pg-delta workflow; inspect for destructive drop/recreate and replace unsafe generated operations with reviewed identity-preserving operations. Rehearse populated upgrade and fresh replay, compare row fingerprints and constraints, and run the existing smoke and concurrency suites before API implementation. No hosted migration without separate release approval.

### Physical contract gates for IPI-1594

- Use non-null booking_group_id throughout requirements, shortlist entries, requests, revisions, reservations and events. Group identity is scoped by org_id; optional shoot_id belongs to the group, not the canonical ledger key. For existing rows create one group per distinct (org_id, shoot_id) and give it the shoot's own id, so renaming the key column maps every dependent row without rewriting it. Preserve existing request, requirement, resource, revision and audit identifiers. Reject orphan or ambiguous mappings.
- Use one forward migration in one transaction, with its own `begin` and `commit` because the Supabase CLI adds none: move the tables, create the groups, drop the two foreign keys from requirements and requests to shoot.shoots, rename the key column, add the group foreign keys and replace the functions that name the old columns. All eleven hosted tables had zero rows and no callers on 30 December 2026 (read-only check), so nullable backfill columns, dual writes and compatibility wrappers are not needed. Recheck both facts immediately before the hosted release. Never edit the merged migration.
- The rename rekeys one_active_revision to (org_id WITH =, booking_group_id WITH =, request_id WITH =, revision WITH <>) for held/confirmed rows. Keep no_double_booking on (org_id, resource_id, unit_no, occupied overlap) across ALL groups; never partition conflict detection by group. Rekey requirement capacity and allocation uniqueness consistently. Verify both standalone and shoot-linked concurrent requests, active revision replacement, audit preservation and cross-group conflicts. To replace an active revision, release its reservations and hold the new revision's in the same transaction; released is the retirement state, and the released rows stay as history: the database refuses to delete a reservation. A released or expired allocation cannot be held again on the same revision, so holding it again needs a new approved revision.
- Studio and package each have (org_id, id) identity. Studio spaces reference both parent studio and canonical resource using composite org_id foreign keys. Package items reference their parent package and resource using the same org_id; service items use a separately typed same-tenant service reference. Enforce exactly one resource or service reference per item; the ERD optional links alone do not enforce this. Reject cross-tenant links at the database boundary.
- SERVICE_OFFER is not a reservable RESOURCE. DELIVERY_MILESTONE links the exact request revision and service offer with same-tenant composite keys, delivery deadline and acceptance evidence. Only physical/time-capacity resources enter RESERVATION. A service requiring a crew shift books that crew resource separately.
- Implement deterministic availability in-house using existing rules, exceptions, UTC half-open ranges, buffers and capacity checks. Personal repositories are MODEL only, not copied core code or runtime dependencies. PostgreSQL exclusion constraints and transactional tests are authoritative: [range constraints](https://www.postgresql.org/docs/17/rangetypes.html#RANGETYPES-CONSTRAINT), [exclusion constraints](https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-EXCLUSION). Test unknown/stale evidence, DST, adjacency, buffers, capacity, simultaneous revisions and cross-group overlap.
- All booking reads and writes, including status refresh, traverse the authorized server API. No direct database access by Mastra or OpenBot. Optional Realtime requires separate authorization design and verification before adoption.

### Migration and execution acceptance contract

| Priority / owner | Required implementation and proof |
| --- | --- |
| P0 / IPI-1594 | Create stable group IDs and reconcile exact row mappings and fingerprints in the populated-upgrade rehearsal. Use composite foreign keys with non-null tenant/key columns; validate optional shoot ownership and approved revision via the existing authoritative relationship. Test orphan, null and foreign-tenant inserts. |
| P0 / IPI-1594 | Validate foreign keys and checks before cutover where supported. PostgreSQL does not support NOT VALID for exclusion constraints, so the migration keeps the existing GiST indexes instead of rebuilding them. Use a bounded lock timeout. Abort on conflicts, lock timeout or mismatched data. |
| P0 / IPI-1594 | Preserve no_double_booking across groups, including standalone versus shoot-linked allocations. The conflict scope is the existing tenant-owned canonical resource; do not claim cross-tenant marketplace inventory protection without a separately approved shared-inventory design. |
| P0 / IPI-1595 | Derive actor and tenant from authenticated server context. Validate current membership, action, exact immutable revision/hash, quote expiry and approval evidence inside the execution boundary. Rejection, revoked membership, stale revision or forged browser/agent approval must produce no reservation. Native auto-approval settings cannot waive business approval. |
| P0 / IPI-1595 | Lock affected requirements and resources in deterministic order, recheck trusted availability and capacity, then persist all holds and audit results in one transaction. On any failure roll back all allocations. Lock the request revision FOR UPDATE before inserting its decision, otherwise two approvers can deadlock; the database accepts reservations only at read committed isolation. Do not perform external supplier calls inside the transaction. |
| P0 / IPI-1595 | Persist command identity and canonical payload hash with the durable result; same actor/action/key and same payload returns the original result after reauthorization, changed payload is rejected. Retry the entire transaction on 40001 or 40P01 with bounded backoff and jitter; exclusion conflicts are business conflicts, not blind retries. |
| P0 / IPI-1595 | Expire holds using an authorized, idempotent transition under lock and database time. Confirmation checks expiry under the same lock. Do not use a time-dependent partial exclusion predicate; expired-but-not-transitioned holds remain blocking until safely released. Test expiry versus confirmation races and worker restart. |
| MVP / later task | Delivery milestones have their own status, deadline and acceptance evidence linked to the approved revision. Service-only package items use typed same-tenant references; no dummy exclusive resource. Test service delivery alongside physical reservations. |
| P1 / IPI-1596 and IPI-1597 | Reuse native OpenBot review, cards, Pages and existing calendar integrations first. CopilotKit HITL is presentation; evaluate mandatory backend interruption only against installed APIs. Every action and refresh uses the authorized API. Calendar drag/drop creates a draft, not a confirmed booking. |

Migration proof: run the existing isolated smoke runner twice with fresh fixtures, including legacy Brand/Shoot flows, declarative parity, generated types, ACL/RLS and concurrent reservation regressions. Compare exact IDs, relationships, revisions, audit payloads and row fingerprints before and after migration; counts alone are insufficient. Exercise previous-release compatibility and rehearse recovery. Keep standalone writes disabled until all constraints, compatibility and authenticated API gates pass. No hosted migration without IPI-1532 approval.

Official references for these gates: [PostgreSQL 17 ALTER TABLE](https://www.postgresql.org/docs/17/sql-altertable.html), [constraints](https://www.postgresql.org/docs/17/ddl-constraints.html), [range types](https://www.postgresql.org/docs/17/rangetypes.html), [transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [CopilotKit governed actions](https://docs.copilotkit.ai/mastra/human-in-the-loop/governed-actions). These are implementation requirements, not completed runtime tests.

## 6. User journeys and workflows

Standalone and shoot-linked bookings differ only in what the database checks before a hold:

```mermaid
flowchart TD
  A["Create booking group"] --> B{"Linked to a shoot?"}
  B -->|No| C["Standalone: no shoot version allowed"]
  B -->|Yes| D["Shoot approved and in the same organization"]
  D --> E["Revision carries the exact approved shoot version"]
  C --> F["Immutable request revision"]
  E --> F
  F --> G{"Decision event approved?"}
  G -->|No| H["No reservation"]
  G -->|Yes| I["Shoot approval rechecked if linked"]
  I --> J["Capacity and overlap checked across all groups"]
  J --> K["Hold all resources or none"]
```

```mermaid
flowchart TD
  A["Select brand or standalone booking"] --> B["Choose resources and dates"]
  B --> C["Check joint availability and rates"]
  C --> D["Editable quote and requirements"]
  D --> E{"Human decision"}
  E -->|Edit| D
  E -->|Reject| F["No reservation"]
  E -->|Approve| G["Validate actor and exact revision"]
  G --> H{"Available under lock?"}
  H -->|No| I["Rollback and show alternatives"]
  H -->|Yes| J["Atomic holds and audit"]
  J --> K{"Supplier decision"}
  K -->|Accept| L["Authorized confirmation"]
  K -->|Decline or expire| M["Release holds"]
  L --> N["Read durable booking status"]
  M --> N
```

Example A: studio-only booking in Medellín, 09:00–17:00, one room, two lights, one backdrop. Check local time, setup and cleanup, quote, approve, hold all or none, supplier accepts, calendar updates. Example B: illustrative Maaji shoot for 10 products, two models, photographer, videographer, studio, lighting, 30 images and five videos, USD 5,000 cap. Compare joint slots, show missing rates and rights, approve exact allocation and budget, track readiness. No invented supplier availability or pricing. Example C: supplier declines a model; propose replacement, reapprove changed revision, release old allocation atomically according to policy. Example D: retoucher accepts 50 images due Friday; track delivery milestone, not a fictitious room reservation.

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Review
  Review --> Draft: edit
  Review --> Rejected
  Review --> Held: authorized atomic hold
  Held --> Confirmed: verified acceptance
  Held --> Released: decline or cancellation
  Held --> Expired: expiry command
  Confirmed --> Released: authorized cancellation
  Rejected --> [*]
  Released --> [*]
  Expired --> [*]
```

Draft/review are proposal states, held/confirmed/released/expired are reservation states; diagram is a conceptual journey, not one database enum. Completion, delivery, invoice and refund are separate business states. Reschedule uses new approved revision and atomic replacement; do not silently edit confirmed rows.

## 7. Agents, chatbot and tools

Start with one Booking Coordinator in the existing Mastra registry, delegated by Chief of Staff/Planner. Add specialist agents only when measured complexity warrants: casting, studio/location scout, equipment/logistics, quote/budget, production readiness. Finance agent may explain invoices, never autonomously charge/refund. Tools are proposed names, not installed APIs.

| Tool | Input / output | Gate |
| --- | --- | --- |
| search_resources | Filters, authorized scope / paginated matches | Current actor and rights |
| check_joint_availability | Resource IDs, time, quantities / slots and freshness | Deterministic database read |
| quote_booking | Rates and requirements / exact versioned draft | Unknown values explicit |
| prepare_booking_review | Draft revision / native review | No reservation write |
| approve_booking | Exact revision and command key / durable hold result | Human approval, server revalidation |
| record_supplier_response | Assigned request and evidence / accepted or declined | Supplier authority or verified staff evidence |
| get_booking_status | Scoped ID / canonical status | Current membership |
| cancel_or_reschedule | Exact change proposal / reviewed action | Reapproval, policy, idempotency |

```mermaid
sequenceDiagram
  actor P as Producer
  participant O as OpenBot
  participant M as Mastra
  participant A as Authorized API
  participant D as Postgres
  P->>O: Find studio and crew
  O->>M: Native AG-UI request
  M->>A: Read tools
  A->>D: Scoped availability and rates
  D-->>A: Scoped results
  A-->>M: Trusted options
  M-->>O: Editable proposal
  P->>O: Approve exact revision
  O->>A: Authorized command
  A->>D: Revalidate and reserve atomically
  D-->>A: Durable result or conflict
  A-->>O: Readback
  O-->>P: Status and next action
```

Use native tool rendering and approvals, with distinct business approval bound to actor, revision/hash and action. Reauthorize on resume/retry. Never trust model output, browser orgId, shared harness token, thread ID or user metadata as identity. Memory holds conversational context, not booking truth. External search is untrusted; consent and source evidence required before profile import. Do not send private portfolios or personal details to external models without approved purpose and controls.

## 8. Frontend and dashboards

| Screen | Core | MVP / advanced |
| --- | --- | --- |
| Booking overview | Upcoming, held, confirmed, missing, conflicts | Utilization and spend |
| Talent and crew | Search, portfolio, rates, availability | Casting comparisons |
| Studios and locations | Gallery, specs, room schedule | Map, permits, packages |
| Equipment and backgrounds | Inventory, quantity, dates | Maintenance, digital licensing |
| Calendar | Resource/day/week, timezone, status | Recurrence, external sync |
| Shoot readiness | Requirements vs confirmed allocations, budget | Call sheet, dependencies |
| Booking detail | Quote revision, approval, supplier evidence, audit | Contracts, invoices, delivery |
| Supplier workspace | Scoped request and response | Own catalog, payouts |
| Chat | Search, compare, edit, review, readback | Proactive reminders with consent |

Reuse native list/table, cards, dialogs, forms, status chips, tabs, filters, date inputs and responsive layout. Proposed custom availability grid only if existing components insufficient. Loading, empty, unknown, denied, stale, conflict, expired and retry states; keyboard and screen reader support. Never show readiness as complete until required allocations are confirmed. No optimistic confirmation. Add screen guide and docs for every new job and native tool parity for connected AG-UI agents. Verify Pages/artifact storage availability before depending on it; durable booking records remain in Supabase.

### 8.1. Native component implementation matrix

References: [CopilotKit components and surfaces](https://docs.copilotkit.ai/generative-ui/components), [standard catalog](https://docs.copilotkit.ai/generative-ui/components/standard-catalog), [native OpenBot components](https://github.com/amoai-tech/ipix-open/tree/main/app/src/components). Upstream documents 69 components and marks A2UI surfaces experimental; verify installed SDK exports and props before implementation. Reuse the existing [OPENBOT_UI](https://github.com/amoai-tech/ipix-open/blob/main/app/src/lib/copilot/a2ui.ts) catalog and theme, not a second provider.

| Phase / feature | Chat catalog components | Native screen source to reuse / adapt | Acceptance |
| --- | --- | --- | --- |
| Core / discovery | Column, Grid, GridItem, Card, Image, Title, Caption, Badge, Button, FilterBar | [brands-screen.tsx](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/brands/brands-screen.tsx), [search-input](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/search-input.tsx), [select](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/select.tsx) | Tenant-scoped results, real filters, no invented prices |
| Core / portfolio | Carousel, CarouselItem, Image, ImageGrid, Caption | [gallery/cards](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/gallery/cards.tsx), [carousel](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/carousel.tsx) | Authorized media, no unsolicited external loads |
| Core / requirements | Form, TextField, TextArea, Select, CheckBox, RadioGroup, DateTimeInput, Button | [field](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/field.tsx), [input](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/input.tsx), [gallery/form](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/gallery/form.tsx) | Preserve edits; server validates timezone, quantity and budget |
| Core / availability | Table, TableSection, TableRow, TableCell, Badge, SourceNote | [table](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/table.tsx), [badge](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/badge.tsx) | Available, busy, unknown, held and confirmed distinct; timestamp evidence |
| Core / quote | Breakdown, Table, TextField, Divider, SourceNote | [gallery/quote](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/gallery/quote.tsx), [a2ui-breakdown](https://github.com/amoai-tech/ipix-open/blob/main/app/src/lib/copilot/a2ui-breakdown.tsx) | Server recalculates totals and binds exact revision |
| Core / review | Column, Text, Table, Button | [inline-approval](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/approvals/inline-approval.tsx) REFERENCE presentation only; [dialog](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/dialog.tsx) | Explicit business approval, server authorization, idempotency; reject writes no reservation |
| Core / status | Badge, Text, SourceNote, List | [alert](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/alert.tsx), [empty](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/empty.tsx), [skeleton](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/skeleton.tsx) | Refresh reads durable status; errors never imply confirmation |
| MVP / schedule | Tabs, DateTimeInput, Table, SegmentedControl | [tabs](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/ui/tabs.tsx), table; custom calendar grid only after gap proof | Day/week, timezone, buffers, capacity and keyboard access |
| MVP / supplier updates | List, Badge, Caption | [notifications](https://github.com/amoai-tech/ipix-open/tree/main/app/src/components/notifications), [artifacts](https://github.com/amoai-tech/ipix-open/tree/main/app/src/components/artifacts) | Authorized response, opt-in reminders; artifacts not ledger |
| Advanced / analytics | KpiCard, Chart, FilterBar, Breakdown, SourceNote | [gallery/charts](https://github.com/amoai-tech/ipix-open/blob/main/app/src/components/gallery/charts.tsx), [a2ui-bi](https://github.com/amoai-tech/ipix-open/blob/main/app/src/lib/copilot/a2ui-bi.tsx) | Real utilization, spend and conversion; scoped aggregates |
| Advanced / workspace surfaces | Existing render_ui and updateComponents; named surfaces only after compatibility proof | [provider](https://github.com/amoai-tech/ipix-open/blob/main/app/src/lib/copilot/provider.tsx) | Chat updates authorized view without replacing user edits or bypassing API |

Native screen primitives and agent catalog are different layers. Use PageShell, PageSection, PageRows and Item according to [screen layout skill](https://github.com/amoai-tech/ipix-open/blob/main/.claude/skills/openbot-screen-layout/SKILL.md), [app guidelines](https://github.com/amoai-tech/ipix-open/blob/main/docs/app-guidelines.md) and [design system](https://github.com/amoai-tech/ipix-open/blob/main/docs/design-system.md). Use existing tokens, light/dark and responsive layout. Chat starts with Column; no redundant outer Card. Map, Favicon, LinkCard and Citation are explicitly omitted by OPENBOT_UI. Do not restore them or use arbitrary HtmlView for booking controls. Gallery permissions remain separate. No new component library, runtime, approval engine or storage.

### 8.2. Low-fidelity wireframes (proposed, illustrative data only)

**A. Booking overview — native screen, core**

```text
Bookings                                      [New booking]
Upcoming  3     Held  1     Confirmed  2     Missing  1
[All] [Talent] [Crew] [Studios] [Locations] [Equipment]
[Search resources...]   [Date]   [Status]   [City]
Resource           Date          Status       Action
Studio A           Jan 12        Held         View
Photographer A     Jan 12        Confirmed    View
Model B            Jan 12        Unknown      Check
[Open booking calendar]                [Ask assistant]
```

**B. Catalog and resource detail — native screen, core**

```text
Studios                                      [Search]
[City] [Date] [Budget] [Capacity]
[Photo] Studio A          [Photo] Studio B
        80 m2                     120 m2
        Rate on request           $100/hour*
        [View] [Shortlist]        [View] [Shortlist]
Studio B detail: gallery / amenities / rates / availability
[Check dates] [Add to draft]
* Illustrative, never a live supplier quote.
```

**C. AI booking proposal — native chat, core**

```text
Producer: Book a studio, two models and a photographer.
Assistant: Draft proposal (not reserved)
Date [Jan 12]  Time [09:00-17:00]  Zone [Bogota]
Resource           Availability      Estimate
Studio B           Available         $800
Model A + B        Unknown           $1,200
Photographer       Available         $600
Budget breakdown                     $2,600
Source: illustrative availability; verify before review.
[Edit] [Check availability] [Request review]
```

**D. Exact revision review — native business review, core**

```text
Review booking draft / revision 2
Date, timezone, resources, quantities, buffers
Quote total / currency / expiry / supplier terms
Availability rechecked: unknown model blocks reservation
[Back to edit] [Reject] [Approve when eligible]
After approval: server validates -> atomic hold -> readback
Supplier acceptance is separate from approval.
```

**E. Resource calendar and readiness — MVP**

```text
Calendar     [Day] [Week]     [Previous] [Next]
Resource        Mon       Tue       Wed
Studio B        Held      Free      Busy
Model A         Unknown   Free      Free
Photographer    Confirmed Free      Busy
Shoot readiness: 1 of 3 required allocations confirmed
[Resolve missing resource] [View booking]
```

**F. Advanced analytics — native dashboard**

```text
Booking analytics   [Date range] [Resource type]
Confirmed bookings | Utilization | Spend | Cancellation
[Bookings by week chart]    [Spend breakdown]
Resource             Booked hours      Cost
Studio B             24                $2,400
[Source and last updated timestamp]
```

Mobile: stack filters and cards, use list/day schedule instead of cramped grid, keep review action reachable and preserve keyboard focus. All screens require loading, empty, denied, stale, conflict, expired and retry states. Wireframes are design proposals, not screenshots or approved production designs.

### 8.3. Implementation and verification gates

IPI-1595 owns authorized API and exact revision contract; IPI-1596 owns chat/tool integration; IPI-1597 owns native screens. Before coding, inspect installed catalog and gallery registry, pin selected references, identify exact destination symbols and reuse existing tests. Verify render_ui/updateComponents, typed props, edit preservation, invalid action rejection, no external media leakage, keyboard and screen reader, mobile and both themes, Org A/B isolation, approval/rejection, retries, conflict and durable readback. Use CopilotKit Inspector where supported. STOP if an action can confirm from browser state or AI output alone. No production UI or database change in this documentation PR.

## 9. Payments and semantic discovery (advanced, opt-in)

Stripe is a candidate, not a configured dependency. Start with quote-only and manual evidence. Before accepting money, decide merchant of record, supported country/currency, taxes, refunds, disputes, supplier onboarding and payout responsibility. Use hosted Checkout for approved deposits, server-created amounts from immutable quote, signed webhook verification, unique event inbox, idempotent processing, reconciliation and audit. Never trust redirect success as payment truth. No card storage. Connect only after marketplace/legal review; no automatic payouts or refunds by AI. Keep payment state separate from reservation state; define hold expiry and late-payment compensation explicitly. References: https://docs.stripe.com/payments/checkout, https://docs.stripe.com/webhooks, https://docs.stripe.com/connect, https://docs.stripe.com/api/idempotent_requests.

pgvector optional for matching a brand brief to consented portfolios, locations and background descriptions. Store embedding model/version, source, rights, tenant and deletion lineage. Enforce tenant filtering before results leave server; benchmark recall and latency with real authorized fixtures. Use structured filters and deterministic SQL for dates, price, capacity and permissions. No embedding-based authorization or availability. Reference: https://supabase.com/docs/guides/ai/vector-columns and https://github.com/pgvector/pgvector.

## 10. Roadmap and implementation gates

```mermaid
flowchart LR
  A["P0 IPI-1594 domain contract"] --> B["P0 IPI-1595 secure booking API"]
  B --> C["P1 IPI-1596 native coordinator"]
  B --> D["P1 IPI-1597 native workspace"]
  C --> E["Core authenticated pilot"]
  D --> E
  E --> F["MVP supplier and packages"]
  F --> G["Advanced payments and discovery"]
```

| Phase / owner | Destination and reuse | PASS / STOP |
| --- | --- | --- |
| P0 IPI-1594 | supabase/schemas/booking.sql and talent.sql; physical ERD, reviewed forward migration | Preserve rows/IDs/ACLs/constraints; standalone vs approved shoot resolved; STOP before unapproved hosted DDL |
| P0 IPI-1595 | The path approved shoots already use: read and draft tools in supabase/functions/mcp, submit and decide pages in services/ipix-consent, booking RPCs beside supabase/schemas/05_shoot_functions.sql, existing smoke runner. Bot app tokens never commit a booking | Joint availability, atomic holds, concurrency, retries, exact revision, tenant isolation; STOP on any partial allocation |
| P1 IPI-1596 | agent-mastra/src/mastra/ipix/ and existing registry; config/ipix/agents.yaml | Real AG-UI streaming, review/edit/reject/approve, refresh, connected bot parity; STOP on invented data or bypass |
| P1 IPI-1597 | Existing native screens and config/ipix/; exact component paths after inventory | Real authorized catalog/calendar/readiness, responsive/a11y, conflict readback; STOP on fake data |
| MVP | Existing tasks first; scope new supplier invitation, package, equipment, service and calendar work after core | Scoped supplier response, quantity, recurrence, contracts, notifications; no marketplace assumption |
| Advanced | Separate approved tasks for Stripe, pgvector, optimization and analytics | Payment reconciliation, rights, privacy, measured value; STOP before money or hosted changes without approval |

Server-first API spec + generated clients, server implementation, then app consumer per [API rules](../api-and-migrations.md). One issue per PR, no merge without approval. Do not create duplicate Linear tasks. Exact symbols, versions, licenses and implementation destinations must be verified in each task before Ready.

## 11. Reuse and reference map

| Source | Classification / use | Do not copy |
| --- | --- | --- |
| [Existing booking schema](https://github.com/amoai-tech/ipix-open/blob/ad51b270e95044a7edccbca4c8c59b77ab218b1d/supabase/schemas/talent.sql) | REUSE constraints, revision/audit and ledger | Second ledger |
| [Native plan-my-day template](https://github.com/amoai-tech/ipix-open/blob/ad51b270e95044a7edccbca4c8c59b77ab218b1d/shared/bot-templates/plan-my-day.ts) | ADAPT read-first, render_ui, user choice | Separate runtime |
| [CopilotKit canvas CardRenderer](https://github.com/CopilotKit/CopilotKit/blob/b6c87101d988960d2abe7bb4e7d25ffd8333a757/examples/canvas/mastra/src/components/canvas/CardRenderer.tsx) | ADAPT only missing card behavior, verify MIT and installed types | Demo state/data |
| [Mastra meeting scheduler](https://github.com/mastra-ai/template-meeting-scheduler/blob/9a5f57c22456c97097575669674769119aa28a0b/src/mastra/agents/meeting-scheduler.ts) | MODEL date/participant extraction | OAuth/runtime/calendar auto-write; license unverified |
| [LibreBooking reservation series](https://github.com/librebooking/librebooking/blob/461708e4ce39637a8481226534b1bed680a27d49/Domain/ReservationSeries.php) | MODEL recurring resource reservation | PHP stack |
| [Focus studio schema](https://github.com/PI-Focus/photo_studio_project/blob/bacc5b2252742fd58c87cd222d065cdd9af49f5e/src/main/resources/db/migration/prod/V1__init_schema.sql) | MODEL studio rooms and resources | Java runtime or unverified DDL |
| https://www.peerspace.com/plan/photo-shoot | MODEL studio hourly booking and add-ons | Proprietary implementation |
| https://www.snappr.com/ | MODEL complete shoot journey | Proprietary implementation |
| https://giggster.com/book/studio | MODEL location discovery | Proprietary implementation |
| https://rentman.io/ | MODEL equipment and crew planning | Proprietary implementation |

References are design inputs, not certification of vendor internals. Pinned examples follow the existing Linear reference addenda; recheck license and compatibility before copying. Official implementation references: https://docs.copilotkit.ai/mastra, https://docs.copilotkit.ai/mastra/human-in-the-loop/index, https://mastra.ai/docs, https://docs.ag-ui.com/, https://supabase.com/docs/guides/database/postgres/row-level-security, https://www.postgresql.org/docs/17/btree-gist.html, https://supabase.com/docs/guides/local-development/declarative-database-schemas, https://docs.railway.com/. Mermaid syntax: https://mermaid.js.org/syntax/entityRelationshipDiagram.html and https://mermaid.js.org/syntax/flowchart.html.

### 11.1. Implementation reference map — native iPix first

Pinned iPix source at the reviewed documentation branch baseline. These are source references, not claims that booking features already exist.

| Step | Exact source / symbol | Reuse and destination guidance | PASS evidence |
| --- | --- | --- | --- |
| Core / native chat | [app/src/lib/copilot/provider.tsx](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/app/src/lib/copilot/provider.tsx) — `CopilotProvider` | REUSE existing provider; no second runtime | Authenticated streaming and reconnect |
| Core / booking cards | [app/src/lib/copilot/a2ui.ts](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/app/src/lib/copilot/a2ui.ts) — `OPENBOT_UI` | REUSE standard cards, tables, inputs and actions; no unrestricted renderer | Typed quote and invalid props rejected |
| Core / portfolios | [app/src/lib/copilot/gallery-registry.ts](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/app/src/lib/copilot/gallery-registry.ts) — `galleryComponent` | ADAPT existing gallery; no new media store | Authorized images and denied foreign IDs |
| Core / editable proposal | [agent-mastra/src/mastra/ipix/draft-form.ts](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/agent-mastra/src/mastra/ipix/draft-form.ts) — `draftFormCall` | ADAPT render_ui and exact draft review; no shoot-specific assumptions | Edit survives streaming; reject writes nothing |
| Core / agent registration | [agent-mastra/src/mastra/index.ts](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/agent-mastra/src/mastra/index.ts) — `mastra` | REUSE shared registry; no second Mastra service | Native agent discovery and streaming |
| Core / typed tools | [agent-mastra/src/mastra/ipix/planning-tool.ts](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/agent-mastra/src/mastra/ipix/planning-tool.ts) — `planningTool` | MODEL typed wrapper; inspect authorization before reuse | Invalid inputs and foreign IDs refused |
| Core / delegation | [agent-mastra/src/mastra/ipix/production-assistant.ts](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/agent-mastra/src/mastra/ipix/production-assistant.ts) — `productionAssistantInstructions` | ADAPT instructions and delegation; no autonomous approval | Booking request routes to correct tool |
| Core / booking template | [shared/bot-templates/plan-my-day.ts](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/shared/bot-templates/plan-my-day.ts) — `PLAN_MY_DAY_TEMPLATE` | ADAPT read-first, render_ui, updateComponents; no calendar auto-write | One surface, real slots, explicit approval |
| Core / distribution | [config/ipix/agents.yaml](https://github.com/amoai-tech/ipix-open/blob/3f0908ba55391112b7aaf63bba7b3fa4c98ef066/config/ipix/agents.yaml) — `agent configuration` | ADAPT existing distribution; no upstream example edits | Agent available through native configuration |

### 11.2. Official upstream repositories and adaptation steps

| Reference | Apply to booking | Avoid / verify |
| --- | --- | --- |
| https://github.com/CopilotKit/OpenBot and https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md | REFERENCE native platform architecture, session and tool boundaries | No forked runtime; verify installed release |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra | MODEL agent integration, interactive tools and shared state | Do not copy Next.js host or duplicate provider; inspect installed v2 exports |
| https://docs.copilotkit.ai/mastra/generative-ui/components | REUSE native catalog for resource cards, quote forms and readiness | Allowlisted components only |
| https://docs.copilotkit.ai/mastra/human-in-the-loop | ADAPT review presentation for exact booking revision | CopilotKit human-in-the-loop approval is a review surface, not server-side business authorization |
| https://docs.copilotkit.ai/mastra/shared-state | MODEL editable draft synchronization | Database remains booking truth |
| https://github.com/mastra-ai/mastra/tree/main/examples/agent | MODEL agent/tool construction in existing registry | No separate agent runtime |
| https://github.com/mastra-ai/mastra/tree/main/examples/durable-agents | MODEL resumable execution for supplier follow-up | Verify persistence and reauthorization; no duplicate reservations |
| https://github.com/mastra-ai/template-meeting-scheduler | MODEL date extraction and scheduling dialogue | No automatic external calendar writes |
| https://github.com/ag-ui-protocol/ag-ui/tree/main/sdks/typescript | REFERENCE typed event and reconnect contract | No parallel transport |
| https://github.com/hunterZh37/agentic-scheduling/blob/c60218993f561290e8485f035f90971e2fea9550/src/lib/availability/jointService.ts | MODEL joint availability scenarios only; implement in-house | No Prisma or second ledger |
| https://github.com/hunterZh37/agentic-scheduling/blob/c60218993f561290e8485f035f90971e2fea9550/src/lib/availability/slotCheck.ts | MODEL interval test scenarios only; implement in-house | PostgreSQL constraints remain final authority |

Execution order: IPI-1594 approves domain and ledger contract; IPI-1595 implements authorized deterministic tools; IPI-1596 adapts native agent, template and review; IPI-1597 consumes the same API in native screens. Before Ready, pin each selected upstream example to a commit, verify license and installed API compatibility, identify exact destination symbol, and record focused PASS tests. STOP on any duplicate runtime, unverified license for copied code, cross-tenant access or approval bypass. Upstream main links are discovery references only.

## 12. Acceptance and release

- Local: run existing isolated smoke (bash scripts/ipix-supabase-local-smoke.sh), focused booking concurrency and real HTTP tests, generated types, lint, build and CI. Preserve old Brand/Shoot behavior. Verify no double booking, adjacent slots, buffers, DST, capacity, stale rate/consent/revision, expired hold, supplier decline, duplicate command, opposite lock order and no partial writes.
- Security: real Company A/B and viewer denial, revoked membership, direct API denial, same-tenant foreign keys, exact approval, refresh/restart and audit. Supplier cannot see another supplier's quotes. Verify stock connected AG-UI agent parity.
- UI: real authenticated browser journey, mobile/desktop, keyboard, loading/empty/error states, screenshots. No mock-only acceptance.
- Release: reviewed forward migration, backup/recovery, ledger and data fingerprints, explicit IPI-1532 approval, deployed SHA, health/logs and authenticated readback. Shared hosted database is not disposable QA. No production write or payment test without separate approval.
- Metrics: booking completion rate, time to confirmed crew, conflict rate, quote vs actual spend, supplier response time, utilization, cancellation rate. Establish baseline before targets. No invented analytics.

Documentation PR acceptance: index link, scope aligned to Linear, Mermaid syntax/rendering checked where tooling available, diff only docs. Implementation and hosted proof remain separate.
