# 09 — Talent dashboard

Status: proposed, documentation only. Phase: MVP. Existing ownership: [IPI-1522](https://linear.app/amo100/issue/IPI-1522), [IPI-1071](https://linear.app/amo100/issue/IPI-1071). Legacy ownership transfer requires approval. Shared contracts: [15 dashboard foundation](../15-dashboards.md).

## 1. Purpose and real-world journey

Casting producer uses this page to request booking review. Example Ask iPix request: "Compare eligible models for these dates".
Sign in → select authorized workspace/brand where applicable → filter records → inspect details → request booking review → verify read-back. AI is optional; ordinary browsing remains functional without it.

## 2. Frontend and wireframe

Reuse native React/Vite shell, sidebar, organization controls, design tokens, existing table/card/form primitives and conversation panel. Logical screen, not an approved route or component symbol.

```text
+----------------+--------------------------------+----------------------+
| Native nav     | Talent                         | Ask iPix             |
| Workspace      | Request booking review         | Context / prompt     |
| Brand scope    | Search / filters / clear       | Streaming response   |
| Module links   | Summary / records              | Evidence / proposal  |
|                | Selected record / details      | Review if required   |
+----------------+--------------------------------+----------------------+
Mobile: header -> filter sheet -> records -> detail -> native chat
```

| Region | Content / behavior |
| --- | --- |
| Main workspace | Profiles; availability; consent; shortlist |
| Filters | Location, role, dates, availability; validated server-side, bounded pagination, stable sort, reset on scope change |
| Primary action | Request booking review; deterministic control, permission checked server-side |
| Details | Source, status, last updated, relevant record and revision |
| States | Loading, empty, denied, unavailable, stale, error and retry; no fake values |

## 3. Context, chatbot and native components

Send module, authorized record reference hints, normalized filters, date/timezone and revision when applicable to the existing Ask iPix conversation. Never trust browser identity or pass secrets. Re-fetch scoped records. Native GenUI candidates: Card, Table, DateTimeInput. Verify actual catalog before use; text fallback mandatory. Keep permanent filters and records in deterministic React, not generated state.

Core baseline: native conversation, streaming, Stop, follow-up, refresh and accessible read-only data. This module is deferred until its phase and data gates are met.
Advanced option: Compare availability and booking options. Named surfaces are experimental/version-gated; no additional provider or renderer.

## 4. Agent, tools and workflow

Proposed capability: Talent capability; reuse existing Bot handoffs and private Planner where applicable, not a new agent by default. Tool contract: Read eligible profiles and verified availability. Typed inputs/outputs, bounded queries, trusted actor and membership checks every call. Native tool discovery only for granted tools; no arbitrary SQL. Consequential writes require a verified domain approval boundary; enforcement is not yet established by this plan.

```mermaid
flowchart TD
 A[Open native dashboard] --> B[Validate session and scope]
 B -->|Denied| C[Show access denied]
 B -->|Allowed| D[Read authorized records]
 D --> E[Render deterministic page]
 E --> F[Ask iPix optional]
 F --> G[Existing specialist capability]
 G --> H[Authorized tool read]
 H --> I[Native visual answer or draft]
 I --> K[Show answer; no business write]
```

The write branch is future-gated for read-only modules and must not be implemented without separately approved scope and a verified domain boundary. Verify guidance once per run and continuation; use native cancellation and retry policy.

## 5. Supabase and pgvector

Logical data dependencies (not verified table names): talent, consent and booking records proposed. Native OpenBot PostgreSQL stays separate from fashion records. Inspect existing schema, grants, RLS, constraints and RPCs before implementation. No migration authorized here. Use server identity and membership; test two synthetic QA organizations and users in approved nonproduction, anonymous and revoked access. Cloudinary remains media truth where relevant.

Vector policy: Optional consented profile text retrieval only. No new vector store or embeddings by default. Where justified, apply RLS and source visibility inside retrieval, retain provenance/model version, bound top-k and test filtered recall and revocation. Numerical facts and permissions never derive from similarity.

## 6. Implementation and proof

1. Inspect current Git source and dependencies (Graphify only for indexed legacy references), existing issue, AGENTS.md, design/app guidelines, installed versions and native route extension; pin exact upstream reference and destination symbols before Ready.
2. Reuse shell and existing read contract; implement the listed filters and states. STOP if signed runtime cannot deliver customization or data authority is absent.
3. Add only missing domain tool or composition; verify real native connected-agent rendering, context, fallback and follow-up. STOP on scope mismatch.
4. Verify module-specific acceptance: No invented availability or autonomous booking. Test mobile, keyboard, refresh, empty/error/denied states and AI-disabled browsing.
5. If writes are in approved scope, prove exact revision, rejection, stale approval, retries and idempotency; otherwise assert no write. Run focused tests then existing CI and authenticated staging journey; report evidence and exact SHA. No production rollout from this plan.

### Module-specific release gate

Validate current consent, purpose, profile visibility and availability before retrieval; revoked consent excludes profile and cached results. Booking review is draft-only until approved durable write contract is verified; no autonomous booking.

## 7. Shared implementation references

Follow the [shared delivery playbook](00-delivery-playbook.md#6-official-references) for source classification, version pins and Ready gates. Module-specific contracts and acceptance above remain required.
