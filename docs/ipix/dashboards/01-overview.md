# 01 — Overview dashboard

Status: first version built, **not yet published**, so nobody can open it in OpenBot yet. The rest of this plan is proposed. Phase: Core. Existing ownership: [IPI-1509](https://linear.app/amo100/issue/IPI-1509), [IPI-1451](https://linear.app/amo100/issue/IPI-1451). Legacy ownership transfer requires approval. Shared contracts: [15 dashboard foundation](../15-dashboards.md).

## How to use Overview (once published)

Overview is **not yet published**. These steps apply after it is published as an OpenBot Page.

1. Sign in to OpenBot and open the Overview page.
2. Allow it to use your apps, with a Bot that has **iPix brands**. The page only reads; it changes nothing.
3. See how many brands were loaded and how many have an approved profile. Upcoming shoots and Campaigns show "Not available yet".
4. Under **My brands**, type in **Search brands**, or choose **Approved** or **Pending** in the profile list.
5. Press **Refresh** to read again. If the page shows a message instead, fix what it says and press **Try again**.

At most 50 brands load, in name order; the page says when there are more, and search looks only at those loaded.

## 1. Purpose and real-world journey

Producer uses this page to open next action. Example Ask iPix request: "What needs attention this week?".
Sign in → select authorized workspace/brand where applicable → filter records → inspect details → open next action → verify read-back. AI is optional; ordinary browsing remains functional without it.

## 2. Frontend and wireframe

Reuse native React/Vite shell, sidebar, organization controls, design tokens, existing table/card/form primitives and conversation panel. Logical screen, not an approved route or component symbol.

```text
+----------------+--------------------------------+----------------------+
| Native nav     | Overview                       | Ask iPix             |
| Workspace      | Open next action               | Context / prompt     |
| Brand scope    | Search / filters / clear       | Streaming response   |
| Module links   | Summary / records              | Evidence / proposal  |
|                | Selected record / details      | Review if required   |
+----------------+--------------------------------+----------------------+
Mobile: header -> filter sheet -> records -> detail -> native chat
```

| Region | Content / behavior |
| --- | --- |
| Main workspace | Owned brands; upcoming shoots; missing inputs; pending approvals |
| Filters | Brand, date, status; validated server-side, bounded pagination, stable sort, reset on scope change |
| Primary action | Open next action; deterministic control, permission checked server-side |
| Details | Source, status, last updated, relevant record and revision |
| States | Loading, empty, denied, unavailable, stale, error and retry; no fake values |

## 3. Context, chatbot and native components

Apply the [shared context contract](../15-dashboards.md#4-context-and-filters). Native GenUI candidates: Card, Grid, Badge, Table, Chart. Apply the shared native GenUI and fallback requirements.

Inherit the shared native conversation baseline from the foundation and delivery playbook. Advanced option: Daily read-only routine. Named surfaces are experimental/version-gated; no additional provider or renderer.

## 4. Agent, tools and workflow

Proposed capability: Chief of Staff. Read scoped counts and pending actions only; no new agent or write path. Inherit the [shared agent contract](00-delivery-playbook.md#4-shared-context-and-agent-contract).

## 5. Supabase and pgvector

Logical dependencies: brands, shoots and native approval read model. Structured counts only; no vector retrieval. Inherit shared authorization and data gates.

## 6. Implementation and proof

Follow the [shared acceptance and cost controls](00-delivery-playbook.md#5-shared-acceptance-and-cost-controls). Reconcile counts against authorized records; unavailable is not zero. Verify read-only behavior, including AI-disabled browsing. Shared customer topology requires separate entitlement approval.

## 7. Shared implementation references

Follow the [shared delivery playbook](00-delivery-playbook.md#6-official-references) for source classification, version pins and Ready gates. Module-specific contracts and acceptance above remain required.
