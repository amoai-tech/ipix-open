# Approve and save a photoshoot (IPI-1495)

> **Historical decision log — do not execute old instructions.** The authoritative current plan is [Native in-chat approval and booking — authoritative implementation plan](native-chat-approval-and-booking-plan.md). This file preserves the 25–30 Dec 2026 investigation and rejected approaches; where it differs on runtime versions, PR status, auth approach or upgrade order, the authoritative plan wins.
>
> **2027-01-01 update:** The repository runtime pin is OpenBot **v1.4.5**, but a successful publish workflow does not prove Railway deployed it (staging deployment **NOT VERIFIED**). The one-login decision is an explicit owner choice between an upstream signed approval receipt, an iPix-hosted embedded OpenBot with a first-party session bridge, or the existing first-party review path. [PR #176](https://github.com/amoai-tech/ipix-open/pull/176) is a security rollback and stays draft/blocked. No auth boundary or deployment change was made.

> **Superseded status/instructions:** the paragraphs below are historical evidence. PR #90 and #179 are merged; the current verified runtime table is in §1 of the authoritative plan, which also records rejected approaches in its appendix. Do not schedule the older upgrade sequence or repeat the rejected #176 direct-read authorization.

> **Conditional owner decision (26 Dec 2026):** [ADR 001](adr/001-migrate-ipix-into-openbot.md) and [Plan 20](20-mastra-completion-plan.md) govern the proposed Option A connector draft/proposal route. The native Mastra prototype below is historical baseline guidance, not the target after gates pass. Use native approval for review submission where supported; final decide/save must use a verified first-party human session (existing consent service if necessary). Preserve all exact-revision, membership and idempotency gates. No activation or deployment authorized.


**Purpose:** A producer reviews the exact AI-generated shoot revision, explicitly approves it, and saves one canonical shoot. AI can propose and explain; it cannot approve or execute the save.

**Example:** A producer reviews a six-look, 24-image Maaji shoot with a USD 5,000 ceiling. The producer may edit or reject it. Only the exact approved revision may be saved, once.

**Scope:** Design and implementation gate. This document does not authorize merge, migration, staging writes, production changes or deployment.

## 2026-12-30 addendum — OpenBot v1.4.5 and live iPix reconciliation (read-only investigation)

**Status: investigation completed; no customer-facing activation, database mutation or deployment authorized.** This addendum updates older evidence without overriding the conditional ADR/Plan 20 decision. The older December 25 statuses and proposed endpoint language below are historical. Source inspections were of GitHub `main`, the official upstream v1.4.5 release/documentation, live Railway service metadata and live Supabase read-only catalog queries. No authenticated click-to-save E2E was run.

### What is now deployed or implemented

| Layer | Verified finding | Implication |
| --- | --- | --- |
| OpenBot upstream | v1.4.5 exists (release commit `59e0cf7`), but iPix repository `package.json` still declares 1.3.1; staging source configuration points to `eba16459...`. | Do **not** assume a v1.4.5 feature exists in the running iPix installation; upgrade must be separately reviewed/tested and is not the first fix. |
| Upstream v1.4.5 native approvals | `Always ask` requires **Allow once / Deny**, even with Auto or Skip approvals. The upstream release fixes continuation after multiple approval cards and improves pending-card states. | Reuse native policy for an actual governed OpenBot connector action; it is not proof of Supabase business authorization. |
| Upstream v1.4.5 connected Mastra | `POST /api/agent-tools/call` with callback token and `openbotRun` can execute allowed tools; an action needing approval is **refused through this direct callback** and the agent must finish its run on the tool call so OpenBot displays the native approval. Signed `openbotRun` proves a run only beside a valid callback token; it does not prove an approved shoot revision. Release notes explicitly say `openbotPerson`/`openbotThreadId` additions exclude Mastra-connected bots. | Test the exact installed `@ag-ui/mastra` handoff and approval continuation. Do not design around `forwardedProps.openbotPerson` for Mastra or use assertion alone as approval evidence. |
| Native UI | iPix has `useHumanInTheLoop` examples in `app/src/lib/copilot/{skill-tools,bot-tools}.tsx`, and v1.4.5 has an OpenBot UI components admin area. | Reuse installed native UI patterns; `respond()` is UI intent, **never** a first-party authorization credential. Avoid duplicate business approval engine. |
| iPix Mastra | `agent-mastra/src/mastra/index.ts` connects via native Mastra/AG-UI; `createProductionPlanner` remains default-deny, gated behind `IPIX_PLANNER_ENABLED=true`, and no trusted production planner authorizer was proven. | Keep specialist planner gated. Do not confuse the working general Mastra Bot with certified business planner execution. |
| iPix MCP | `supabase/functions/mcp/index.ts` now conditionally registers `registerDraftTool` and `registerBookingTools`; earlier claim that only brand tool exists is stale. `mcp` edge function is live (version 9), but the corresponding env flags were not inspected. | Reuse existing user-scoped connector for **reads and proposals only**. No model-invocable decide/save permission. |
| iPix proposal route | `services/ipix-consent/server.ts` now mounts `shootPlanHandler` at the configured path. `shoot-plans.ts` requires first-party Bearer token, calls Supabase Auth, checks allowed Origin, validates inputs, signs the proposal HMAC and invokes `submit_shoot_plan_proposal`. Live Railway consent service lists `SHOOT_ACTION_ALLOWED_ORIGINS` and `SHOOT_PLAN_SIGNING_KEY`. | The proposed first-party proposal route is **implemented** and configured (variable presence only). Do not duplicate it; verify authenticated browser behavior and actual enabled config safely. |
| Supabase hosted functions | Live catalog confirms `submit_shoot_plan_proposal`, `decide_shoot_plan_revision`, `save_approved_shoot`, `get_shoot_plan_approval`, and `get_saved_shoot` private/public RPCs, authenticated grants, anon denied. Private submit/decide/save all check `client_id` and current session. No `replace_shoot_plan_proposal` found. | The older document's proposed `submit` migration is **already deployed**. Revision-replacement path still requires design or use of existing revision flow; do not invent a new migration until gap is demonstrated. **Keep** app-token refusal. |
| Database observations | Read-only join found 6 approved plan records with 6 shoots, 10 rejected with 0 shoots, 4 changes-requested with 0, 6 pending with 0. | Persistence relationship proven for existing review path, **not** same-chat native OpenBot approval. |
| Railway staging | OpenBot, consent, Mastra, planner, Bucket and Console all online 1/1, latest successful deployments Dec 21–30. OpenBot has native Postgres volume, Mastra has no attached volume. | Infrastructure healthy, **not** proof of native approval flow, durable Mastra recovery or approved image upgrade. |

Official pinned references:
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.4.5
- https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/approvals.md
- https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/agent-frameworks.md
- https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/plugins/mcp-by-url.md
- https://supabase.com/docs/guides/auth/oauth-server/token-security

### Decision: smallest safe path, reuse before build

1. **Do not upgrade OpenBot simply to solve Supabase authorization.** v1.4.5 improves native approval/run reliability but does not supply a first-party Supabase session or revision-bound database authorization. Reconcile installed/deployed version first; treat v1.4.5 as a separate compatibility PR.
2. **Reuse existing first-party browser session if actually available in OpenBot chat.** Verify first-party Supabase access token retrieval and its expiry/revocation, specifically for both Okta-via-Supabase and Google sign-in. Never silently exchange OAuth app tokens for first-party tokens, never impersonate users, and never forward user tokens to Mastra/model.
3. **Reuse the already-implemented consent proposal endpoint** from a native `useHumanInTheLoop` shoot card. The card may render a draft, but before decision it **must fetch the stored latest revision and hash from Supabase**; AI arguments are not the authoritative approved artifact.
4. **Prefer a direct human-initiated action for decide/save** using the first-party user token and existing Supabase RPCs (`decide_shoot_plan_revision`, then `save_approved_shoot`, finally `get_saved_shoot`). This works in the chat surface if same-session first-party identity is verified. It remains a human-reviewed native iPix form, not automatically OpenBot's **Allow once/Deny** connector gate. Do not falsely equate these approval mechanisms.
5. **If the exact native Allow once/Deny card is mandatory**, prove a governed OpenBot connector invocation with a harmless non-write action and `Always ask` first. Inspect whether the genuine approval/execution response securely reaches a restricted business executor. Since generic MCP OAuth tokens carry `client_id`, native connector approval **alone cannot call the existing decide/save RPCs**. Do not add write tools to the current generic MCP or use a service-role bypass.
6. **Stop if first-party session cannot be established in-chat.** Propose only a narrowly reviewed first-party credential bridge through the existing consent service, or an independently secured native execution adapter that validates authenticated human approval, member status, approval ID, revision/hash, expiry and idempotency. These are alternatives, not automatic work items. A separate login/page/domain fails the desired UX.
7. **Do not implement `replace_shoot_plan_proposal` until a verified source/DB gap and schema review justify it.** No new database, extra Mastra instance, custom approval engine, service-role app-token bypass, or duplicate proposal endpoint.

### Target journeys

**Native review with first-party user action (recommended first proof):**
```mermaid
sequenceDiagram
  actor U as Signed-in user
  participant O as OpenBot chat
  participant M as Mastra planner
  participant C as Existing consent service
  participant S as Supabase
  U->>O: Plan shoot
  O->>M: Draft only
  M-->>O: Validated proposal
  O-->>U: Native editable review card
  U->>O: Submit for review
  O->>C: Human click with first-party user token
  C->>S: Validate and stage signed proposal
  S-->>O: Approval ID and revision
  O->>S: Fetch stored revision and hash as user
  S-->>U: Exact stored plan to review
  U->>O: Approve or reject exact revision
  O->>S: Decide as first-party user
  opt Approved
    O->>S: Save once as same user
    O->>S: Read back saved shoot
  end
  O-->>U: Verified result in same chat
```

**If the OpenBot-owned Allow once/Deny gate is required:**
```mermaid
flowchart TD
  A[Native plan in chat] --> B[Request governed OpenBot tool]
  B --> C{Always ask: Allow once / Deny}
  C -->|Deny| D[Stop with zero writes]
  C -->|Allow once| E[OpenBot executes governed call]
  E --> F{Can trusted server prove human identity and exact action?}
  F -->|No| X[Fail closed; no business write]
  F -->|Yes| G[Restricted business execution boundary]
  G --> H[Verify current Supabase membership, revision/hash, expiry, replay]
  H --> I[(Supabase business RPC / atomic record)]
  I --> J[Confirmation in chat]
```

### Ordered P0 proof/implementation gates (one vertical slice)

| Gate | Smallest action | PASS evidence / STOP condition |
| --- | --- | --- |
| G0 Reconcile | Inspect `origin/main`, installed lockfile, Railway deployed digest/SHA and current Linear/PR dependencies; compare source against pinned OpenBot v1.4.5 docs | Never assume upgrade or historical docs reflect runtime. |
| G1 Identity | Trace actual OpenBot chat session (Supabase/Okta and Google) to verifiable first-party Supabase JWT, with no new login | Current session, app token, anonymous, swapped-account, revoked user and cross-company tests. STOP if first-party session inaccessible. |
| G2 Draft | Reuse live user-scoped MCP proposals or existing Mastra planner as approved; no duplicate Planner | Valid complete plan, deterministic budget/brand sources, authorized reads, default-deny execution. |
| G3 Stage | Test existing consent `/oauth/shoot-plans` action from native chat with existing trusted credentials | Valid Origin and user token; HMAC verified by DB; repeat safe. Missing/wrong Origin or app token denied. |
| G4 Review | Render DB-read stored latest plan, revision/hash and explicit changed values in native card | Changed revision invalidates earlier decision; on missing proof card is not approvable. |
| G5 Decide/save | Real human click invokes existing first-party RPCs; strict membership/hash/idempotency and readback | One approved shoot saved; reject, app token, direct AI call, wrong company, viewer and stale revision create zero. |
| G6 Native gate (only if mandatory) | Test OpenBot governed connector `Always ask` and correct AG-UI Mastra handoff, then secure trusted execution | Genuine Allow once/Deny in same chat; signed run assertion not confused with human approval; no bypass through direct callback. |
| G7 Recovery | Repeat request, lost response, refresh/restart, concurrent approvals and account switch | Same canonical shoot, durable state and no unauthorized writes. |
| G8 Release | Isolated focused tests, SQL/RLS tests, CI, reviewed PR, approved staging deploy, authenticated browser E2E, signed artifact and logs | No merge/migration/deploy without separately authorized approval; production acceptance distinct. |

**Required source destinations:** `services/ipix-consent/shoot-plans.ts` REUSE stage endpoint; `services/ipix-consent/review.ts` ADAPT *human-only* decide/save logic, not separate review URL; `app/src/lib/copilot/{skill-tools,bot-tools}.tsx` REFERENCE installed HITL API; `app/src/components/approvals/shoot-plan-review.tsx` candidate native component only if absent; `supabase/functions/mcp/{index,booking}.ts` REUSE existing read/draft tools, no write escalation; `agent-mastra/src/mastra/{index,ipix/planner}.ts` REUSE gated private specialist; `supabase/schemas/05_shoot_functions.sql` and migrations REUSE deployed RPCs. Read `docs/api-and-migrations.md` before any API/DB change, `docs/app-guidelines.md` before screen design and `docs/design-system.md` before visual changes.

**No live end-to-end verification yet:** A healthy Railway service, existing six saved approval rows, v1.4.5 release notes, `useHumanInTheLoop` patterns and tool assertions do **not** establish click-to-write authorization. Do not declare this implementation complete until G1–G8 are supported by current authenticated evidence.

---

## Architecture decision — native first, server enforced

Reuse the existing OpenBot application, native CopilotKit/AG-UI human interaction, Mastra Planner, Supabase approval/save RPCs and Railway services. Do not add another agent, approval engine, MCP server, consent application or database.

- **OpenBot:** owns the customer conversation, signed-in user context and native interaction.
- **CopilotKit + AG-UI:** render the proposal and collect explicit human review/edit/reject/approve intent. Verify the installed adapter APIs; current docs are guidance, not proof.
- **Mastra:** produces a draft only. It never authorizes a business write.
- **Supabase:** is the durable authority for brand membership, stored revision/hash, decision and save-once result.
- **Server authorization:** independently verifies the real operator identity, current session and membership. Never trust model output, browser orgId, threadId, workflowRunId, actor IDs or an AG-UI/HITL response as authorization.

**Important identity boundary:** OpenBot's Supabase OAuth app token carries `client_id`. Existing `decide_shoot_plan_revision` and `save_approved_shoot` deliberately reject app tokens. A native approval card is not a substitute for a first-party operator session. Keep those database protections. Before enabling the native approve action, prove how the clicked user's identity reaches the server as a verifiable first-party operator session. If the installed OpenBot path cannot provide that proof, STOP and use the existing consent service only as a minimal identity-confirmation bridge; do not invent a shared secret-key bypass or a second approval engine.


## Current-main integration findings — 25 Dec 2026

Source inspection of current `main` confirms the native-first route is not a new Planner-to-MCP tool:

- `agent-mastra/src/mastra/ipix/planner.ts` already defines the native Mastra `production-planner` agent and its `composeShootPlan` draft tool. Its authorizer defaults to `() => null`, so runs fail closed until a trusted server adapter supplies a valid actor/organization/resource/thread grant and authorized readers.
- `agent-mastra/src/mastra/index.ts` imports/registers the Planner; verify the actual route registration and authorizer wiring before enabling it.
- `supabase/functions/mcp/index.ts` currently registers only the existing `show_brand_profile` tool through the caller's user-scoped Supabase client. `supabase/functions/mcp/tool.ts` contains that read-only tool; no `propose_shoot_plan` exists on current main.
- Historical 25 Dec 2026 snapshot: installed CopilotKit React Core 1.92.0 v2 exported `useFrontendTool`, `useHumanInTheLoop` and `useInterrupt`; the current verified baseline is in the authoritative plan (CopilotKit 1.93.1). Existing native proposal-card patterns are `app/src/lib/copilot/skill-tools.tsx` → `useHumanInTheLoop` + `ProposedSkillCard`, and `bot-tools.tsx` → `useHumanInTheLoop` + `ProposedBotCard`. Reuse this pattern for a dedicated shoot-review renderer; the renderer's response remains UI intent, not authorization.
- `app/src/lib/copilot/approval-tools.tsx` wraps `useFrontendTool` for computer steps (`runComputerStep` / `ComputerStepOutcome`); it is not the business shoot-review API. `InlineApproval` is the generic OpenBot tool-approval queue, not the Supabase shoot approval workflow. Its `ActionDetails` path has the known IPI-1556 defect: duplicate labels keep the first value, so an old value can hide the proposed value. PR #86 is docs-only and the upstream patch is not applied. The shoot-review component must render explicit before/after values itself and must not depend on `ActionDetails` / `InlineApproval` for plan contents. `useInterrupt` is available but is for server-originated interrupts; do not add one unless the durable backend workflow requires it.
- Historical 25 Dec 2026 versions: OpenBot v1.3.1, `@copilotkit/react-core` 1.92.0, `@ag-ui/mastra` 2.1.1, `@mastra/core` 1.89.0 and Zod 4.6.7. Current baseline: OpenBot v1.4.5, CopilotKit 1.93.1, `@ag-ui/mastra` 2.1.1, `@mastra/core` 1.89.0 source / Mastra pin 1.91.0, Zod 4.6.7 — see authoritative plan §1.

**Correct prototype scope:** prove OpenBot's native remote-Mastra route reaches `production-planner`, that its trusted authorizer binds the real actor/org/thread and provides only authorized readers, and that structured `composeShootPlan` output reaches an approved native UI surface. No shoot-specific review component has been verified on current main. If none exists, add one reusable shoot-review component within the existing native UI/catalog boundary using the installed `useHumanInTheLoop` pattern; do not repurpose computer-step approval UI or create a second approval engine. Do not build a separate MCP handoff unless the installed native transport demonstrably requires it. Proposal persistence remains a separate least-privilege database design gate; the current shared MCP process must not receive a secret key.

## Activation gate — current source and staging evidence (25 Dec 2026)

**Do not register or enable the Planner from IPI-1495.** Current repository policy is explicit:

- `docs/ipix/engineering-rules.md` names `agent-mastra/` as the canonical Mastra runtime; `services/ipix-planner/` is migration source and temporary rollback only.
- `config/ipix/agents/README.md` says not to add the Planner until IPI-1492/1493 prove per-user identity and authorized readers. `config/ipix/README.md` keeps the Planner intentionally absent from the distributable agent catalog.
- `agent-mastra/src/mastra/index.ts` creates the Planner without an `authorize` argument, so `planner.ts` uses its default-deny authorizer. The registry includes `production-planner` only when `IPIX_PLANNER_ENABLED=true`.
- Railway staging `ipix-mastra-staging` has no `IPIX_PLANNER_ENABLED` variable. Its last successful image deployment is 23 Dec 2026, digest `ghcr.io/amoai-tech/ipix-mastra@sha256:237e17046bf3bec3de015115017814907f8fbf30e8bdf9281b7584a26f35d133`; it has no public domain. The flag is therefore off, and the current source also has no trusted authorizer wiring. The service is healthy, but the Planner is not registered.
- The separate Railway `ipix-planner` service remains online (last deployment 21 Dec) but has no public domain; its source uses `createPlanner(() => null)`. It is migration source/temporary rollback only, not a working fallback and not the canonical runtime.
- Railway `ipix-consent-staging` is online (deployment 25 Dec 05:10 UTC) with only `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `CONSENT_REDIRECT_ORIGINS` among its app variables. It has no `SHOOT_ACTION_ALLOWED_ORIGINS`; the current consent `server.ts` has no Origin/CORS/CSRF or business-action routes. The proposed endpoints are not deployed.
- Railway staging status on 25 Dec 2026: all four services online, zero warnings/failed deployments. OpenBot `/health` returned `{"status":"ok"}`; its active deployment was created 25 Dec 05:36 UTC but still runs source commit `b5c87f2af91599ef1983a9f2190b30d0b70c0b6d` (19 Dec, PR #58), an ancestor of verified `origin/main` `ba7649c114a08aef98b21b5bd56a08a177e22dd6` (24 Dec 23:52). Health is not an authenticated Planner test.

**Linear dependency gate at audit time:** IPI-1492 In Review; IPI-1493 In Review; IPI-1494 Backlog; IPI-1504 In Review; IPI-1508 Todo; IPI-1552 In Review; IPI-1559 In Progress. IPI-1508 is the formal native UI catalog blocker and consumes IPI-1559. These owners must close their own identity, authorized-reader, registry, native catalog and deployment criteria first. IPI-1495 consumes their verified contracts; it must not duplicate or bypass them. Additional release gates: IPI-1551 In Review (actor-bound save/retry acceptance) and IPI-1564 In Review (PR #108 budget enforcement).

**Approval-card value integrity:** IPI-1556 is In Review; upstream PR #86 is documentation-only and the signed runtime is not patched. Its `ActionDetails` implementation can retain the old value when old/new rows share a label. The dedicated shoot-review component must render its own full proposal and explicit old/new values, and include a regression test for same-label changed values. Do not use generic `InlineApproval` / `ActionDetails` as the source of truth for the plan being approved.

Until all dependencies are proven, the Planner and shoot writes remain disabled. No staging deployment or production change is authorized by this document.

## Correct user journey

```mermaid
flowchart TD
  A[Producer requests shoot] --> B[Upstream identity and native Planner gates pass]
  B --> C[Mastra returns structured draft only]
  C --> D[Native shoot-review card]
  D --> E{Human action}
  E -->|Submit for review| F[Consent service verifies Bearer JWT and Origin]
  F --> G[Consent service validates shared schema, budget and provenance]
  G --> H[Consent service calls Supabase proposal RPC]
  H --> I[Card receives approval ID]
  I --> J[Fetch exact stored plan, revision and hash]
  J --> K{Human decision}
  K -->|Reject| L[Consent service calls decision RPC; no shoot write]
  K -->|Edit same request| M[Consent service verifies same actor and current revision]
  M --> N[Reuse stored run ID; stage next revision atomically]
  N --> I
  K -->|Approve| O[Consent service verifies first-party session]
  O --> P[Consent service calls existing decide/save-once RPCs]
  P --> Q[Read back canonical shoot]
```

The diagram is the target flow, not evidence that the journey currently works.

## Proposal staging and direct human actions — consent bridge owns the user JWT

**The Mastra model process must never receive a first-party Supabase JWT or perform a business write.** It creates a structured draft only. The current `PlannerGrant` remains limited to verified identity/resource/readers/guidance; do not add a user JWT to it. No Supabase secret/service-role key in the browser, consent service, MCP or Mastra.

**The model does not stage, edit, approve or save.** The native `useHumanInTheLoop` card renders the structured draft. Its `respond()` result only informs the agent that a human action completed; it is not authorization and must never trigger a database write.

**Required direct endpoint host:** the existing `services/ipix-consent/server.ts` service. It is no longer just a login page for this workflow; it is the narrowly scoped first-party action gateway. It verifies the person's first-party Supabase JWT from the `Authorization: Bearer` header and calls Supabase directly with that same user JWT. It does not use cookies and does not forward the JWT or business action to Mastra. The current `server.ts` has no CORS/Origin/CSRF handling, so these routes cannot be enabled until the controls below are implemented.

**Proposed endpoint contract.** The first endpoint is built and tested locally, switched off: see
[Send a shoot plan for review](openbot-supabase-sign-in.md#send-a-shoot-plan-for-review-switched-off).
It takes the confirmed request, not a plan, and does not limit by brand. The database accepts only a
plan that service signed, so a direct call cannot skip its checks. Approving and rejecting need no
endpoint: [the review page](openbot-supabase-sign-in.md#review-approve-and-save-a-shoot-plan-switched-off)
calls the database functions as the person. An endpoint would only repeat the checks those functions
make. The page is in the consent service, not the native card described below, because a card's token
carries the app's `client_id`, which approve and save refuse. Replacing a revision is not implemented:

- `POST /oauth/shoot-plans`: the human clicks **Submit for review** in the native card. The card sends the untrusted plan and `Authorization: Bearer <first-party Supabase JWT>` to the consent service. The service requires an exact allowed `Origin`, verifies the JWT with Supabase Auth (`auth.getUser`), checks the current session and owner/editor membership, validates the complete plan and budget, overwrites model/client provenance, and calls proposed `public.submit_shoot_plan_proposal(...)` directly with the user JWT. It returns only `approvalId`, `revision` and `planHash`.
- `POST /oauth/shoot-plans/:approvalId/revisions`: the human clicks **Replace revision**. This direct request is not a model tool call. The consent service verifies the same first-party actor, current pending revision and plan hash, validates the edited plan and provenance, then calls proposed `public.replace_shoot_plan_proposal(...)` directly with the same user JWT. The RPC reuses the stored workflow/run ID and stages the next revision atomically. The old row remains `pending`; `get_shoot_plan_approval` computes `isCurrent=false` when its revision is not `max(revision)` for the run, and `decide_shoot_plan_revision` / `save_approved_shoot` reject it with `SUPERSEDED_REVISION`.
- `POST /oauth/shoot-plans/:approvalId/decision`: the human clicks **Approve** or **Reject**. The consent service verifies the first-party session, current membership, exact approval ID/revision/hash and idempotency key, then calls existing `decide_shoot_plan_revision` and, only on approval, `save_approved_shoot` directly with the same user JWT. Mastra is not involved.
- The card fetches the stored revision through existing authenticated `get_shoot_plan_approval(approvalId)`; it renders only the stored plan, revision, hash and current status. It ignores model/tool arguments for plan contents.
- The OpenBot OAuth app token carrying `client_id` is not accepted for decide/save. IPI-1504/1492 must provide a supported way for the browser to obtain the first-party user JWT from the existing consent sign-in flow; keep it in memory and send it only in the Bearer header. Until this is proven, STOP.

**Cross-origin and CSRF controls (required before enabling these routes):**

- Add a dedicated `SHOOT_ACTION_ALLOWED_ORIGINS` environment variable containing exact OpenBot origins; do not use `*` or assume the existing OAuth redirect allowlist is automatically equivalent.
- Require `Origin` on every browser action request and reject missing or non-allowlisted origins. Return CORS headers only for the exact allowlisted origin; handle preflight only for the allowed origin and required `Authorization` / `Content-Type` headers. Set `Vary: Origin`.
- Require `Authorization: Bearer <first-party Supabase JWT>` on every action request. Validate with Supabase Auth and current-session checks. Reject cookie-only authentication, missing/invalid tokens and app tokens carrying `client_id`. Do not set `Access-Control-Allow-Credentials`; no cookies are used for these actions.
- The bearer token is the authentication credential; `Origin` is an additional browser-origin/CSRF boundary, never an identity source. Rate-limit by verified actor and brand.

**Shared validation — no duplicate schema:**

- The existing canonical `ShootPlanSchema` lives in `agent-mastra/src/mastra/ipix/plan-schema.ts` and depends on `planning.ts`, `planning-types.ts` and `product-ref.ts`. It is not currently packaged for the consent container.
- Extract the pure plan schema, supporting pure schemas and budget/completion validation into one shared module (proposed `shared/ipix/shoot-plan-schema.ts`). Make both Mastra and the consent service import that same contract. Update the consent Dockerfile/build to include the shared module and Zod. Do not copy a second validator into the consent service.
- The consent service treats the browser plan as untrusted. It validates the full schema, currency, integer minor units, totals, ceiling and required fields. It ignores incoming `status`/`source` claims; model-proposed values remain `assumed`/source `model`. Only explicit human-confirmed values from the authenticated request may be marked `confirmed`/source `operator`. The database independently enforces critical budget, provenance, membership, revision and hash invariants.

**Database boundary to validate with the database owner:**

1. Add narrowly scoped `public.submit_shoot_plan_proposal(...)` and `public.replace_shoot_plan_proposal(...)` wrappers backed by private `SECURITY DEFINER` implementations. Existing `stage_shoot_plan_revision` remains service-role-only and is called only inside these wrappers.
2. Both wrappers derive actor from `auth.uid()`, verify a current first-party session and owner/editor membership, and never accept actor ID or workflow/run ID from model/browser. The replace wrapper loads the prior row, requires the same `staged_by` actor and current pending revision/hash, then reuses its stored workflow/run ID.
3. A new shoot request gets a server-generated workflow/run UUID. Identical retries use an idempotency key bound to actor, brand and payload hash; same key + same payload returns the same approval ID, while changed payload conflicts.
4. Revoke execution from `public` and `anon`; grant only the intended authenticated role. Pin `search_path = ''`, fully qualify object names, and enforce per-user/per-brand rate limits, payload-size limits and expiry.

These endpoints, wrappers and shared-schema extraction are proposed and not implemented. Any API, function-grant or schema change requires owner review and a separate approved migration. The consent service must never use a service-role key for these user actions.

## Approval and save contract

Reuse, do not duplicate:

- Proposed `submit_shoot_plan_proposal` and `replace_shoot_plan_proposal` wrappers — the only authenticated proposal-staging entry points; both derive actor from `auth.uid()` and are called by the consent service with the first-party user JWT.
- Existing `stage_shoot_plan_revision` — retain as the internal service-role-only implementation, called only by these wrappers.
- `get_shoot_plan_approval`
- `decide_shoot_plan_revision`
- `save_approved_shoot`
- `get_saved_shoot`
- IPI-1551 actor-bound replay protection and PR #106

The server must bind the staged plan to the trusted actor, brand, server-generated workflow run, approval ID, revision and canonical plan hash. AI cannot restage or supersede a pending proposal. A human edit of the same request must be verified as the same first-party actor and reuse the stored run ID; staging the next revision makes the old revision non-current, and the existing decide/save RPCs reject it. A new run ID is reserved for a genuinely independent shoot request. Rejection, expiry, stale revision, foreign brand, revoked membership or invalid session must result in no shoot write.

Use the exact IPI-1551 request/idempotency contract. Repeated or concurrent save attempts by the original authorized saver return the same canonical shoot ID. A different actor or changed request is denied. If approval succeeds but the save response is lost, recover the existing decision and retry the same approved revision; never stage a replacement merely because the response was lost.

## Budget dependency — IPI-1564 / PR #108

**Current verified status:** PR #108 is open and unmerged. Its branch contains:
- Planner validation in `agent-mastra/src/mastra/ipix/plan-schema.ts` and `compose-shoot-plan.ts`.
- A proposed database trigger migration: `supabase/migrations/20261225014300_validate_itemized_shoot_budget.sql`.
- Corresponding schema and rollback-only SQL test changes.

The migration's trigger is intended to check the ceiling and itemized expense consistency at the durable save boundary. This is branch-only code, not current-main or hosted enforcement. Do not claim database budget enforcement is released.

**Outstanding PR #108 defects from the current review:**
- Model expense provenance is inferred from the absence of a model assumption; a crafted plan can omit the marker. Require a positive, server-established operator provenance marker and reject missing/unknown provenance.
- The ceiling check is gated on `budgetResult.status = 'ok'`; a non-ok rate-based budget can bypass it. Enforce the ceiling for every numeric total or reject non-ok budgets before save.
- The TypeScript and SQL itemized total caps differ at the upper boundary. Align one shared maximum and add exact boundary tests.

Keep approval/save blocked until PR #108 resolves these issues, its latest CI passes, its local disposable Supabase tests pass, and the migration is reviewed/applied only to an approved isolated test database. Do not change or apply a production migration from IPI-1495.

### What the review card is allowed to display

The model's tool-call arguments are not the reviewed source of truth. The native shoot-review component receives only `approvalId`, calls the existing authenticated `get_shoot_plan_approval(approvalId)` RPC, and renders the returned stored `plan`, `revision`, `planHash`, `hashMatches`, `isCurrent` and `status`. It must not render a plan copied from tool arguments. If the stored hash does not match, the revision is not current, or the stored data cannot be fetched, show a non-approvable error state. The RPC checks current session and membership; verify actual OpenBot staging read access before relying on it. Do not use the service-role-only `get_shoot_plan_approval_proof` for UI.

## Files and ownership

| Existing destination | Responsibility | Action |
|---|---|---|
| `agent-mastra/src/mastra/ipix/planner.ts` and existing Planner modules | Produce validated draft | REUSE; no persistence authority |
| `supabase/functions/mcp/index.ts`, `tool.ts` | Read-only `show_brand_profile` MCP | REUSE for reads only; do not add proposal, edit, approval or save tools |
| `supabase/schemas/05_shoot_functions.sql` | Existing stage/decide/save/read RPCs | REUSE; additive security change only through approved migration |
| `supabase/schemas/06_shoot_security.sql` | Function grants and RLS boundary | REUSE; least privilege |
| `app/src/lib/copilot/approval-tools.tsx` | Computer-step approval integration | REFERENCE API patterns only; do not reuse as shoot approval UI |
| `app/src/lib/copilot/shoot-plan-tools.tsx` | Proposed `useHumanInTheLoop` registration | PROPOSED path; adapt existing `skill-tools.tsx` / `bot-tools.tsx` pattern; human-only edit/approve callbacks |
| `app/src/lib/copilot/a2ui.ts`, `gallery-registry.ts`, `provider.tsx` | Existing native draft UI/catalog | REUSE for six-look/budget draft presentation where needed. The shoot approval card is a separate `useHumanInTheLoop` renderer; do not register it as a `GALLERY` item |
| `app/src/components/approvals/shoot-plan-review.tsx` | Proposed native shoot review component | PROPOSED path; fetch stored approval by ID and render full plan/hash/current state; never render model args |
| `app/src/routes/-screen-guide.json` | Existing chat screen guide | Update existing chat-screen entry; no new route solely for this card |
| `docs/app-guidelines.md` | Screen and journey guidance | Document shoot-review states, exact stored revision, old/new values and authorization boundary |
| `docs/design-system.md` | Component/token rules | Read before adding or changing primitives; update only if the design system itself changes |
| `services/ipix-consent/server.ts` | Required direct human-action gateway | Host `/oauth/shoot-plans` endpoints; require Bearer JWT + exact Origin allowlist; verify first-party session and call Supabase RPCs directly. No cookies, no Mastra forwarding. |
| `services/ipix-consent/Dockerfile` | Consent service image | Include the shared plan-schema module and Zod; no Mastra dependency or secret key. |
| `shared/ipix/shoot-plan-schema.ts` | Proposed shared plan contract | Extract the existing pure `ShootPlanSchema`/completion/budget validation once; both Mastra and consent service import it. No duplicate validator. |
| `supabase/tests/shoot.sql` and existing smoke tests | SQL authorization and save-once regression | Extend existing fixtures; no parallel test harness |

Do not assume a candidate file or hook exists on current main until confirmed. Read `AGENTS.md`, `docs/ipix/engineering-rules.md`, `docs/api-and-migrations.md`, `docs/app-guidelines.md` and `docs/design-system.md` where applicable. Verify origin/main, worktrees, installed package types and lockfile first.

## Ordered implementation and verification

1. **Design and review:** resolve PR #122 findings below; update IPI-1495 with the approved security boundary. Keep this PR documentation-only.
2. **Dependencies:** verify IPI-1551/PR #106 merged code and tests; verify PR #108 and its migration/test findings. Keep IPI-1495 blocked on unresolved P0 security/budget defects.
3. **Consume the upstream native route; do not enable it here:** IPI-1492/1493/1494/1504/1508/1552 must first prove and deploy the remote-Mastra route, trusted PlannerGrant, authorized readers and registry. IPI-1495 must not set `IPIX_PLANNER_ENABLED`, wire the authorizer or create another Planner. Once those owners mark their gates PASS, verify their deployed route and consume the structured `composeShootPlan` result. Also wait for IPI-1508 and its upstream IPI-1559 native draft-component acceptance (six-look shot list, editable budget, same-surface updates, mobile/keyboard and refresh). The shoot approval card is not a GALLERY component: implement one dedicated `useHumanInTheLoop` renderer at `app/src/components/approvals/shoot-plan-review.tsx`, following existing `ProposedSkillRender` and `ProposedBotCard` patterns; register it in `app/src/lib/copilot/shoot-plan-tools.tsx`. Reuse existing app primitives and A2UI draft components where useful, but do not register the HITL renderer in `gallery-registry.ts` or create a second catalog, standalone React app or approval engine. Do not repurpose computer-step approval UI.
4. **Identity proof:** demonstrate the native user's real first-party identity at the decision endpoint. Test signed-out, app-token, anonymous, viewer, revoked and foreign-tenant denial. STOP if no secure proof exists.
5. **Smallest implementation:** create one isolated worktree from verified `origin/main`; reuse the existing Planner, app shell, component primitives and RPCs. Add one shoot-specific review component and the approved proposal/identity bridge only. No new agent, approval engine or duplicate save.
6. **Local verification:** run existing focused Bun tests, `supabase test db` against a disposable local database, Deno checks only if the MCP function changes, Biome/typecheck and repository scripts discovered from package manifests. Do not guess scripts.
7. **Authenticated staging:** only after owner approval and all local gates pass. Verify two real test organizations, native streaming/tool continuation, review/edit/reject/approve, refresh/restart, save retry and exact read-back. Record deployed SHA/digest and redacted logs.
8. **Release:** production migration/deployment requires separate explicit approval. Health checks alone do not establish acceptance.

### Acceptance matrix

| Scenario | Required result |
|---|---|
| Valid USD 5,000 plan with USD 5,000 ceiling | Eligible for human review; saved once only after approval |
| USD 5,250 plan with USD 5,000 ceiling | Refused |
| Non-ok budget with total over ceiling | Refused |
| Model-origin expenses without positive operator confirmation | Refused |
| AI restages or reuses a pending run ID | Denied; current proposal remains unchanged |
| Model tool call contains an edited plan | No direct endpoint call, no staging, no revision change and no database write |
| Same first-party actor edits the same request | Reuse stored run ID; new revision becomes current; old revision is non-current and cannot be approved/saved |
| Different actor or AI tries to replace a pending revision | Denied |
| Independent new shoot request | New server-generated run ID and separate approval request |
| Card tool arguments differ from stored plan | Ignore model arguments; render stored revision only; disable approval on hash/current mismatch |
| Human rejects | Rejection recorded; zero shoot rows |
| AI or app token attempts decide/save | Denied |
| Consent endpoint called without first-party Bearer JWT/current session | 401; no RPC |
| Cross-site, missing-Origin, or non-allowlisted Origin request | 403/no CORS grant; no RPC |
| Cookie-only request or OpenBot app token with `client_id` | 401/403; no RPC |
| Consent service called with first-party Bearer JWT and allowed Origin | Consent service validates schema/budget/provenance and calls proposal/replace RPCs directly; Mastra receives no JWT and performs no business write |
| Browser sends tampered edit values or model forges provenance | Consent service revalidates full schema/budget, overwrites model provenance and refuses invalid/tampered payload |
| Native approve click without verifiable first-party session | Denied |
| Foreign brand, viewer, anonymous, revoked or banned user | Denied |
| Same authorized actor retries same approved request | Same canonical shoot ID |
| Different actor or changed request retries | Denied |
| Lost response, refresh or restart | Recover same pending/approved revision; no duplicate shoot |
| Two organizations use the workflow | No cross-tenant read or write |

## Official references

- OpenBot v1.4.5 configuration: https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/configuration.md
- OpenBot v1.4.5 agent frameworks: https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/agent-frameworks.md
- CopilotKit + Mastra human-in-the-loop: https://docs.copilotkit.ai/mastra/human-in-the-loop
- CopilotKit Mastra integration example: https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra
- Mastra durable approval recovery: https://mastra.ai/docs/agents/human-in-the-loop
- Supabase database functions and grants: https://supabase.com/docs/guides/database/functions
- Supabase RLS and grants: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase database testing: https://supabase.com/docs/guides/database/testing
- Railway private networking: https://docs.railway.com/guides/private-networking

## Definition of done

- [ ] Current-main source and installed API contracts verified.
- [ ] PR #122 review findings resolved with source-backed corrections.
- [ ] IPI-1551/PR #106 actor-bound replay verified.
- [ ] PR #108 provenance, non-ok ceiling and cap defects fixed; CI and isolated SQL tests pass.
- [ ] IPI-1492/1493/1494/1504/1508/1552 are complete and their owners have verified/deployed the native remote-Mastra route, trusted PlannerGrant and authorized readers. IPI-1559/1508 native draft-component acceptance passes; the shoot HITL renderer is tested separately outside the gallery registry. IPI-1495 consumes these verified paths; it does not enable/register the Planner or wire its authorizer.
- [ ] Native shoot-review tool registration (`app/src/lib/copilot/shoot-plan-tools.tsx`) and component (`app/src/components/approvals/shoot-plan-review.tsx`) are implemented; update the existing chat-screen entry in `app/src/routes/-screen-guide.json` and document the journey in `docs/app-guidelines.md`.
- [ ] The card fetches the stored approval by ID via `get_shoot_plan_approval`, renders only the stored current revision/hash, ignores model arguments, and has same-label before/after plus stale-revision regression coverage.
- [ ] Human review UI is native; decision endpoint independently verifies first-party actor and current membership.
- [ ] Rejection/stale/foreign/app-token paths produce zero shoot writes.
- [ ] Concurrent retries and lost responses produce one canonical shoot.
- [ ] Authenticated staging journey, refresh/restart and Org A/B isolation pass.
- [ ] Exact SHA, test commands/results, CI, deployed digest and read-back evidence recorded in Linear.

**Status rule:** documentation, merged code, applied migration, staging deployment and production verification are separate states. Mark only the state supported by evidence.
