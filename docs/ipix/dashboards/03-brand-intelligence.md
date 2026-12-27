# 03 — Brand Intelligence dashboard

Status: proposed, documentation only. Phase: MVP. Existing ownership: [IPI-1518](https://linear.app/amo100/issue/IPI-1518), [IPI-1354](https://linear.app/amo100/issue/IPI-1354); advanced research: [IPI-1527](https://linear.app/amo100/issue/IPI-1527). Legacy ownership transfer requires approval. Shared contracts: [15 dashboard foundation](../15-dashboards.md).

## 1. Purpose and real-world journey

Strategist uses this page to review DNA draft. Example Ask iPix request: "Compare positioning against approved evidence".
Sign in → select authorized workspace/brand where applicable → filter records → inspect details → review DNA draft → verify read-back. AI is optional; ordinary browsing remains functional without it.

## 2. Frontend and wireframe

Reuse native React/Vite shell, sidebar, organization controls, design tokens, existing table/card/form primitives and conversation panel. Logical screen, not an approved route or component symbol.

```text
+----------------+--------------------------------+----------------------+
| Native nav     | Brand Intelligence             | Ask iPix             |
| Workspace      | Review DNA draft               | Context / prompt     |
| Brand scope    | Search / filters / clear       | Streaming response   |
| Module links   | Summary / records              | Evidence / proposal  |
|                | Selected record / details      | Review if required   |
+----------------+--------------------------------+----------------------+
Mobile: header -> filter sheet -> records -> detail -> native chat
```

| Region | Content / behavior |
| --- | --- |
| Main workspace | Brand DNA; audience; palette; positioning; evidence gaps |
| Filters | Brand, source, date, approval; validated server-side, bounded pagination, stable sort, reset on scope change |
| Primary action | Review DNA draft; deterministic control, permission checked server-side |
| Details | Source, status, last updated, relevant record and revision |
| States | Loading, empty, denied, unavailable, stale, error and retry; no fake values |

## 3. Context, chatbot and native components

Apply the [shared context contract](../15-dashboards.md#4-context-and-filters). Native GenUI candidates: Card, SourceNote, Table, ImageGrid. Show approved source links separately as validated links or plain text. Apply the shared native GenUI and fallback requirements.

Shared baseline (available at this module’s phase): native conversation, streaming, Stop, follow-up, refresh and accessible read-only data. This module is deferred until its phase and data gates are met.
Advanced option: Hybrid evidence retrieval and research routine. Named surfaces are experimental/version-gated; no additional provider or renderer.

## 4. Agent, tools and workflow

Proposed capability: Brand Intelligence capability; reuse existing Bot handoffs and private Planner where applicable, not a new agent by default. Tool contract: Retrieve evidence and draft DNA. Typed inputs/outputs, bounded queries, trusted actor and membership checks every call. Native tool discovery only for granted tools; no arbitrary SQL. Follow the canonical foundation authorization and execution contract; enforcement remains unverified.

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
 I --> P{Explicit consequential action requested}
 P -->|No| K[Show answer; no business write]
 P -->|Yes| J[Edit and stage exact revision]
 J --> L{Human approves exact revision}
 L -->|Reject or stale| M[No business write]
 L -->|Approve| N[Canonical transactional authorization and retry contract]
 N --> O[Idempotent execution and durable read-back]
```

The write branch is required for the approved module journey but remains disabled until the owning domain boundary is verified. Verify guidance once per run and continuation; use native cancellation and retry policy.

## 5. Supabase and pgvector

Logical data dependencies (not verified table names): approved DNA and research sources. Native OpenBot PostgreSQL stays separate from fashion records. Inspect existing schema, grants, RLS, constraints and RPCs before implementation. No migration authorized here. Use server identity and membership; test two synthetic QA organizations and users in approved nonproduction, anonymous and revoked access. Cloudinary remains media truth where relevant.

Vector policy: Semantic evidence retrieval with citations. No new vector store or embeddings by default. Where justified, apply RLS and source visibility inside retrieval, retain provenance/model version, bound top-k and test filtered recall and revocation. Numerical facts and permissions never derive from similarity.

## 6. Implementation and proof

1. Inspect current Git source and dependencies (Graphify only for indexed legacy references), existing issue, AGENTS.md, design/app guidelines, installed versions and native route extension; pin exact upstream reference and destination symbols before Ready.
2. Reuse shell and existing read contract; implement the listed filters and states. STOP if signed runtime cannot deliver customization or data authority is absent.
3. Add only missing domain tool or composition; verify real native connected-agent rendering, context, fallback and follow-up. STOP on scope mismatch.
4. Verify module-specific acceptance: Every claim has provenance; draft distinct from approved. Test mobile, keyboard, refresh, empty/error/denied states and AI-disabled browsing.
5. If writes are in approved scope, prove exact revision, rejection, stale approval, retries and idempotency; otherwise assert no write. Run focused tests then existing CI and authenticated staging journey; report evidence and exact SHA. No production rollout from this plan.

### Module-specific release gate

IPI-1527 is advanced research, not MVP ownership. Keep DNA read-only until exact-revision approval and canonical read-back are verified.

Stage a validated DNA draft, show provenance and exact revision, obtain human approval, validate current actor and save once through the owning approved boundary; read back canonical DNA. IPI-1527 advanced research is deferred.

## 7. Shared implementation references

Follow the [shared delivery playbook](00-delivery-playbook.md#6-official-references) for source classification, version pins and Ready gates. Module-specific contracts and acceptance above remain required.
