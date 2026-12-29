# 02 — Brands dashboard

Status: first version built, **not yet published**, so nobody can open it in OpenBot yet. The rest of this plan is proposed. Phase: Core. Existing ownership: [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1516](https://linear.app/amo100/issue/IPI-1516). Legacy ownership transfer requires approval. Shared contracts: [15 dashboard foundation](../15-dashboards.md).

## How to use Brands (once published)

Brands is **not yet published**. These steps apply after it is published as an OpenBot Page.

1. Sign in to OpenBot and open the Brands page.
2. Allow it to use your apps, with a Bot that has **iPix brands**. The page only reads; it changes nothing.
3. Type in **Search brands** to find one by name, or pick a status (for example **Draft to review**). **Clear** removes both.
4. Press a brand's name to see its status, website, Instagram and approved profile. **Back to all brands** returns to the list.
5. Press **Refresh** to read again. If the page shows a message instead, fix what it says and press **Try again**.

On a narrow phone screen the list shows name and status; open a brand for the rest. At most 50 brands load, in name order; the page says when there are more, and search and the status list look only at those loaded.

## 1. Purpose and real-world journey

Brand manager uses this page to select brand. Example Ask iPix request: "Summarize this brand".
Sign in → select authorized workspace/brand where applicable → filter records → inspect details → select brand → verify read-back. AI is optional; ordinary browsing remains functional without it.

## 2. Frontend and wireframe

Reuse native React/Vite shell, sidebar, organization controls, design tokens, existing table/card/form primitives and conversation panel. Logical screen, not an approved route or component symbol.

```text
+----------------+--------------------------------+----------------------+
| Native nav     | Brands                         | Ask iPix             |
| Workspace      | Select brand                   | Context / prompt     |
| Brand scope    | Search / filters / clear       | Streaming response   |
| Module links   | Summary / records              | Evidence / proposal  |
|                | Selected record / details      | Review if required   |
+----------------+--------------------------------+----------------------+
Mobile: header -> filter sheet -> records -> detail -> native chat
```

| Region | Content / behavior |
| --- | --- |
| Main workspace | Brand profile; approved identity; reference thumbnails |
| Filters | Search, status; validated server-side, bounded pagination, stable sort, reset on scope change |
| Primary action | Select brand; deterministic control, permission checked server-side |
| Details | Source, status, last updated, relevant record and revision |
| States | Loading, empty, denied, unavailable, stale, error and retry; no fake values |

## 3. Context, chatbot and native components

Apply the [shared context contract](../15-dashboards.md#4-context-and-filters). Native GenUI candidates: Card, Table, Text; MVP option: Image. Apply the shared native GenUI and fallback requirements.

Shared baseline (available at this module’s phase): native conversation, streaming, Stop, follow-up, refresh and accessible read-only data. Implement only pilot-required behavior.
Advanced option: Compare approved brand references. Named surfaces are experimental/version-gated; no additional provider or renderer.

## 4. Agent, tools and workflow

Proposed capability: Chief of Staff / Planner; reuse existing Bot handoffs and private Planner where applicable, not a new agent by default. Tool contract: List owned brands and approved references. Typed inputs/outputs, bounded queries, trusted actor and membership checks every call. Native tool discovery only for granted tools; no arbitrary SQL. Follow the canonical foundation authorization and execution contract; enforcement remains unverified.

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

Logical data dependencies (not verified table names): identity, membership, brands, approved references. Native OpenBot PostgreSQL stays separate from fashion records. Inspect existing schema, grants, RLS, constraints and RPCs before implementation. No migration authorized here. Use server identity and membership; test two synthetic QA organizations and users in approved nonproduction, anonymous and revoked access. Cloudinary remains media truth where relevant.

Vector policy: Optional approved reference similarity later. No new vector store or embeddings by default. Where justified, apply RLS and source visibility inside retrieval, retain provenance/model version, bound top-k and test filtered recall and revocation. Numerical facts and permissions never derive from similarity.

## 6. Implementation and proof

1. Inspect current Git source and dependencies (Graphify only for indexed legacy references), existing issue, AGENTS.md, design/app guidelines, installed versions and native route extension; pin exact upstream reference and destination symbols before Ready.
2. Reuse shell and existing read contract; implement the listed filters and states. STOP if signed runtime cannot deliver customization or data authority is absent.
3. Add only missing domain tool or composition; verify real native connected-agent rendering, context, fallback and follow-up. STOP on scope mismatch.
4. Verify module-specific acceptance: Foreign brand deep link denied. Test mobile, keyboard, refresh, empty/error/denied states and AI-disabled browsing.
5. If writes are in approved scope, prove exact revision, rejection, stale approval, retries and idempotency; otherwise assert no write. Run focused tests then existing CI and authenticated staging journey; report evidence and exact SHA. No production rollout from this plan.

### Module-specific release gate

Show thumbnails only after authorized media reads and approved usage rights; Image is MVP unless separately proven necessary for Core.

Read only approved Brand DNA revisions and optional authorized reference thumbnails; check IPI-1518 if required by the pilot and IPI-1520 for durable media references. Deny foreign brands and revoked usage rights.

## 7. Shared implementation references

Follow the [shared delivery playbook](00-delivery-playbook.md#6-official-references) for source classification, version pins and Ready gates. Module-specific contracts and acceptance above remain required.
