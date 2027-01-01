# Native in-chat approval and booking — verified implementation plan

**Purpose:** Finish AI plan generation, editing, human approval and internal shoot/studio booking **inside one authenticated OpenBot conversation**. No external review page, extra sign-in, domain change, autonomous approval, payment or supplier confirmation. Example: the Maaji producer edits a Medellín swimwear shoot, approves the exact USD 4,000 revision and sees the real saved record in chat.

**Status (evidence checked 2026-12-30):** Proposed integration; source and hosted configuration verified as labeled, **no authenticated end-to-end native approval/save proof yet**. This document is an implementation guide, not permission to merge, migrate, enable agents, change approvals, upgrade packages or deploy. [Existing acceptance/decision record](approval-and-save.md) and [ADR 001](adr/001-migrate-ipix-into-openbot.md) govern when they disagree. Existing deployment, approval and security requirements stay in force.

**Faster approach:** Reuse the current OpenBot account/session, OpenBot approval policy, installed CopilotKit, existing iPix user-scoped Supabase MCP, Mastra specialist Planner, consent proposal endpoint, and five business RPCs. **No new database, MCP server, second Mastra runtime or approval engine.** Start with one safely staged shoot and only then extend to studio/talent bookings.

## Decision (2026-12-31): how the exact approval is proved

> **2027-01-01 status: this decision is historical and is not the current release plan.** The owner rejected the direct OpenBot database read and the client-identity bypass. [PR #176](https://github.com/amoai-tech/ipix-open/pull/176) is now a **security rollback** (restoring the first-party review path) and stays draft/blocked. It must not be merged or described as a native approval feature. See the 2027-01-01 addendum below for the current supported options and the owner decision required before any auth-boundary change.

This replaces every STOP below that waits for proof of the exact approved action. Other gates stay.

OpenBot v1.4.5 sends no approval ID with a connector call, but its own database holds the exact values and marks an approval as in use before the call. The owner approved that iPix reads this, read-only. [PR #176](https://github.com/amoai-tech/ipix-open/pull/176) saves a shoot only when the values match. It does not use the activity export.

- **PASS (LOCAL):** another plan, changed values, Deny, old, used or somebody else's approvals save nothing. OpenBot's side was a stand-in database.
- **NOT VERIFIED:** a real card, sign-in and staging.
- **Limit:** OpenBot does not promise these tables stay the same. Recheck at each upgrade.

## 2027-01-01 addendum — current identity options and the one-login question

**Current state.** The repository runtime pin is OpenBot **v1.4.5** (`config/openbot-runtime.json`: source `59e0cf7…`, image `ghcr.io/copilotkit/openbot@sha256:8dcf055c…`). That only proves the pin; the Railway staging deployment of this artifact is **NOT VERIFIED**. The production database keeps the first-party guards: `decide_shoot_plan_revision` / `save_approved_shoot` reject `client_id` tokens and require a current `auth.sessions` session. No auth boundary was changed by this review.

**What upstream v1.4.5 actually supports**, from the pinned [configuration docs](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/configuration.md):

| Capability | What it gives | What it does not give |
| --- | --- | --- |
| Embedded sign-in (`OPENBOT_EMBED_*`) | A host app that already signs people in can open OpenBot for them without a second prompt: short-lived host-signed session JWT, issuer/JWKS/audience allowlist. | It is an OpenBot session, not a Supabase first-party session. It only works when OpenBot is embedded in that host. |
| Host-token MCP-as-person (`OPENBOT_EMBED_HOST_TOKEN_KEY`) | OpenBot signs a 60-second assertion to the host's token endpoint and sends the returned Bearer to the MCP server. | The token is per-person/organisation, cached and **not bound to an approval, tool call or plan**. It is not automatically a Supabase first-party token. |
| Entra app-token exchange | An app with an Entra token can call OpenBot as that person. | Still an OpenBot session; not a Supabase first-party session, and staging currently uses Supabase OIDC. |
| Approval hooks/receipts | — | None documented in v1.4.5. `listApprovals` returns masked/truncated args; no approval digest; generic app OAuth clients cannot call first-party RPCs. `openbotRun` is a run assertion, not approval evidence. |

**The one-login question is a deployment/identity architecture choice, not a native card change.** With the current standalone OpenBot, the person has an OpenBot session and the consent service has a separate first-party Supabase session; there is no supported token exchange between them. A one-login experience becomes possible only by changing who hosts/signs in:

### Options (choose one before implementation)

| Option | One-login UX? | Required changes | Security value / limit |
| --- | --- | --- | --- |
| **A — Upstream signed approval receipt (preferred long-term)** | Yes, current login stays | OpenBot upstream adds a signed, exact-action approval receipt (approval ID, actor, tool call, canonical args hash, decision, audience, expiry) or an approval-bound executor; iPix verifies and saves. | Target server can verify **both identity and exact human approval**. No iPix auth bypass. Not available in v1.4.5; needs upstream work. |
| **B — iPix-hosted embedded OpenBot + host token bridge** | Yes, if the host owns the Supabase login | Embed OpenBot in an iPix host (e.g. consent service), configure `OPENBOT_EMBED_*`; host token endpoint returns a short-lived **first-party Supabase** access token for the mapped user; MCP auth policy accepts first-party tokens on the iPix route; native HITL card reads the staged revision. | One login is achievable, but it is a real auth-boundary and session-custody change. The target still relies on OpenBot's server-side gate unless option A also exists; no per-approval receipt. Requires owner approval and a PoC. |
| **C — Secure server-validated identity integration (interim)** | No, unless the host session is shared/embedded | Keep the existing first-party consent gateway/review page, or a native card that redirects to the existing first-party sign-in; reuse existing RPCs and exact-revision checks. | Smallest safe path; no auth-boundary change. Extra first-party sign-in if OpenBot is standalone; not a one-login in-chat save. |

**Exact security verification criteria (all options):**

- **Exact approved revision:** plan is staged immutably before approval; the native card reads the stored revision/hash from the database, not model arguments; approval and save bind approval ID + revision + plan hash + actor; stale/superseded revisions and changed values fail closed.
- **Authenticated user:** verified first-party Supabase session for decide/save; current membership/role re-checked; no `client_id` stripping, service-role key, shared secret, private OpenBot DB read or browser-supplied actor/org/run.
- **Replay/resistance:** one execution per approval/revision/idempotency key; duplicate, concurrent, old, somebody else's and replayed approvals create at most one canonical shoot; intentional identical separately approved shoots still work.
- **Rejection:** reject writes no shoot; rejection, approval and stale/foreign/expired cases are audited and read back.
- **One-login UX:** no second credential prompt only if option B (or A) is implemented; otherwise the extra first-party sign-in is explicit and not misrepresented.
- **Isolation:** tenant/company A vs B denial, viewer cannot decide, revoked/expired sessions denied, no cross-company data in errors.
- **Token custody (option B):** host stores only encrypted, per-subject session/refresh material; short-lived access tokens; audience limited to the iPix MCP route; no tokens in URLs, localStorage, model context or logs; rotation/revocation tests.
- **Evidence:** local exact-revision and replay tests, real local Supabase/MCP integration, authenticated staging browser journey with two companies, deployed SHA/digest and readback. No live claim from local/mock tests.

**Recommendation for the owner's decision:**

1. **If target-verifiable approval is required:** pursue **option A** upstream; do not hand-build a second approval engine in iPix.
2. **If a one-login native journey is required now and an auth-boundary change is approved:** choose **option B** and run a small approved PoC (host embed + host token bridge + MCP policy + native card reading stored revision); keep option C as fallback.
3. **If no auth-boundary change is approved:** keep **option C**; native decide/save stays blocked, and the native card must not claim one-login or write authority.
4. **PR #176 stays draft/blocked.** Do not merge it as a native approval feature; any security-regression test stays enforced.

**Status:** architecture recommendation and criteria only; no auth boundary, MCP policy, token custody, staging or production change was made. The PoC is pending owner approval.

## 2027-01-01 — Native UX migration: six external pages and task map

**Goal:** OpenBot is the only customer-facing iPix business UI. One login, native editable forms, native approval cards and in-chat confirmation — no external business URLs, new tabs, iframes or second sign-ins. Keep initial Google/Microsoft OAuth and third-party connections; keep the consent backend's validation, RLS and RPCs.

The audit below was read-only on `origin/main` `770c16ed7`. Live staging sign-in behavior for each route is **NOT VERIFIED**.

### Confirmed external routes → native owners

| External route | Current source (origin/main) | Native replacement | Owner task | Phase |
| --- | --- | --- | --- | --- |
| `/oauth/plan` | `services/ipix-consent/person.ts` `PLAN_PATH`; `plan-form.ts`; external links from `supabase/functions/mcp/draft.ts` (`MCP_SHOOT_FORM_URL`), `agent-mastra/src/mastra/verified-costs.ts` (`IPIX_PLAN_FORM_URL`), `draft-form-view.ts` `sendLink` | Native `render_ui` editable shoot plan; reuse Planner/schema | IPI-1611, IPI-1508 | P0 |
| `/oauth/review` | `person.ts` `REVIEW_PATH`; `review.ts`; plan-form/MCP links | Native full-plan review + explicit approve/reject; exact stored revision | IPI-1495, IPI-1611 | P0 |
| `/oauth/booking` | `booking.ts` `BOOKING_PATH`; MCP `booking.ts` (`MCP_BOOKING_FORM_URL`) | Native editable booking form; existing availability/validation reads | IPI-1612, IPI-1596 | P0 |
| `/oauth/booking/review` | `booking.ts` `BOOKING_REVIEW_PATH`; studios/booking links | Native booking approval/confirmation card; existing reservation/decision RPCs | IPI-1613 | P0 |
| `/oauth/studios` | `studios.ts` `STUDIOS_PATH`; links in `booking.ts`/`studios.ts` | Native studio management, opening hours, closed days, availability | **IPI-1621** | P1 |
| `/oauth/register-brand` | `brand-form.ts` `BRAND_FORM_PATH`; backend `brand-intake-handler.ts` `/oauth/brand-intake` | Native brand creation/intake; reuse brand intake API | **IPI-1620**, IPI-1581/1585 | P1 |

### External link sources to remove/keep

- **Remove from the target customer journey:** `sendLink`/form links from MCP draft/booking (`MCP_SHOOT_FORM_URL`, `MCP_BOOKING_FORM_URL`), `IPIX_PLAN_FORM_URL` evidence links, consent form links to `/oauth/review`, `/oauth/booking`, `/oauth/booking/review`, `/oauth/studios`, `/oauth/register-brand`; external-business buttons in apps/bots. Cutover is **IPI-1622** after native parity and owner approval.
- **Keep:** initial OAuth/sign-in (`/oauth/login`, `/oauth/consent` as applicable and Google/Microsoft via Supabase), third-party connection authorization, and consent backend APIs used by native components. Do not delete fallback pages before approval.
- **Do not add:** a second approval engine, frontend, Planner, auth system, generic write MCP tool, service-role browser access, or `client_id` stripping.

### Task sequence (no duplicate work)

1. **P0 shared identity:** IPI-1504 + PR #177 (choose A receipt / B hosted embedded bridge / C first-party review; see addendum and security criteria). PR #176 stays draft/blocked.
2. **P0 shoots:** IPI-1611 (native plan/edit/display), IPI-1495 (review/save), IPI-1508 (catalog); PR #181/#175/#186 help.
3. **P0 bookings:** IPI-1612 (request form), IPI-1613 (exact review/approval), IPI-1593 epic.
4. **P1 management/onboarding:** IPI-1621 (studios), IPI-1620 (brand registration), IPI-1581 (onboarding epic), IPI-1587 (Brand DNA review).
5. **Cutover:** IPI-1622 removes external business links and verifies no external URL/second sign-in after native parity; approvals required before decommission.

### Acceptance (all six routes)

Sign in once; generate/edit; recalculate costs/availability; search/select; submit; review the exact immutable revision; approve or reject inside OpenBot; save once; refresh/resume; deny cross-company access; no unauthorized writes; no external business URL, tab, iframe or additional sign-in. Capture authenticated staging evidence (deployed SHA/digest, screenshots/logs, readback) before calling a journey migrated. Local/mock tests do not establish staging success.

## Delivery gates (2026-12-31)

| Order | Existing work | Required proof |
| --- | --- | --- |
| 1 | [OpenBot upgrade #179](https://github.com/amoai-tech/ipix-open/pull/179) | Open; verify current CI and obtain merge approval. |
| 2 | [Approval display #181](https://github.com/amoai-tech/ipix-open/pull/181) | Both chat and waiting approvals show old/new values, explicit null/empty string/empty list, zero and false; omitted fields are not deletions. Retarget main after #179 merges and rerun CI. |
| 3 | [Secure execution IPI-1495](https://linear.app/amo100/issue/IPI-1495) and [shoot approval IPI-1611](https://linear.app/amo100/issue/IPI-1611) | Prove trusted human identity, membership, exact immutable revision and idempotent save using existing boundaries. Denial writes no business record. |
| 4 | [Studio form #173](https://github.com/amoai-tech/ipix-open/pull/173) and [booking approval IPI-1613](https://linear.app/amo100/issue/IPI-1613) | Reuse the proven shoot boundary; bind studio, dates, price and revision; check availability at execution. |
| 5 | [Staging](https://ipix-open-staging-staging.up.railway.app/) | Verify deployed artifact, authenticated company A/B isolation, edit/approve/deny/retry and canonical read-back in the same chat. |

[Mastra #90](https://github.com/amoai-tech/ipix-open/pull/90) is merged as of this check; installed and deployed versions and NVIDIA certification remain separate evidence. The historical evidence below is dated December 30. A display fix is not authorization proof. No new infrastructure is proposed.

## 1. Verified facts versus remaining proof

| Component | Verified from | Current result | STOP / remaining proof |
| --- | --- | --- | --- |
| OpenBot release | [runtime pin](https://github.com/amoai-tech/ipix-open/blob/main/config/openbot-runtime.json), [root manifest](https://github.com/amoai-tech/ipix-open/blob/main/package.json), [official v1.4.5](https://github.com/CopilotKit/OpenBot/releases/tag/v1.4.5) | Current iPix repo/pin is **v1.3.1**, upstream **v1.4.5** is available. | Neither upstream docs nor a healthy Railway service certifies v1.4.5 is deployed. |
| CopilotKit | [app manifest](https://github.com/amoai-tech/ipix-open/blob/main/app/package.json), [skill UI](https://github.com/amoai-tech/ipix-open/blob/main/app/src/lib/copilot/skill-tools.tsx), [bot UI](https://github.com/amoai-tech/ipix-open/blob/main/app/src/lib/copilot/bot-tools.tsx) | Installed manifest targets **`@copilotkit/react-core` and `@copilotkit/runtime` 1.92.0**; native `useHumanInTheLoop` patterns already exist. | Verify actual installed declarations, UI lifecycle, sign-in access and secure click handler before implementing. |
| Mastra | [Mastra manifest](https://github.com/amoai-tech/ipix-open/blob/main/agent-mastra/package.json), [registry](https://github.com/amoai-tech/ipix-open/blob/main/agent-mastra/src/mastra/index.ts), [planner](https://github.com/amoai-tech/ipix-open/blob/main/agent-mastra/src/mastra/ipix/planner.ts), [upgrade PR #90](https://github.com/amoai-tech/ipix-open/pull/90) | Current main declares `@mastra/core` 1.89.0, `mastra` 1.43.0, `@ag-ui/mastra` 2.1.1. **PR #90 is open**, targeting core 1.91.0 / CLI 1.44.1 / client-js 1.66.1. Planner is fail-closed behind `IPIX_PLANNER_ENABLED` and its trusted authorizer. | Current runtime, compatibility, NVIDIA and auth certification cannot be inferred from PR content. Do not activate Planner or change version here. |
| OpenBot and Mastra on Railway | Live Railway staging service metadata, checked 2026-12-30; [deployment runbook](railway.md) | OpenBot, Mastra and consent services all have successful deployments. OpenBot staging Git source configuration points to `eba16459…`; Mastra staging has immutable image digest `886fcd1e…`; OpenBot has a mounted PostgreSQL volume. | Health/config ≠ authenticated journey; deployment SHA ≠ proven built artifact identity without provenance. |
| Supabase business functions | Live **read-only** `pg_proc` query on hosted iPix project, checked 2026-12-30; [schema](https://github.com/amoai-tech/ipix-open/blob/main/supabase/schemas/05_shoot_functions.sql) | Authenticated roles may call public wrapper RPCs; anonymous role denied. Private submit/decide/save functions contain **current-session** and **`client_id`-rejection** guards. Public wrappers delegate to private guarded functions with an empty search path. | A catalog/source check is not authenticated A/B browser acceptance. Preserve all existing guards and approved GRANTs. |
| Proposal submission | [consent server](https://github.com/amoai-tech/ipix-open/blob/main/services/ipix-consent/server.ts), [handler](https://github.com/amoai-tech/ipix-open/blob/main/services/ipix-consent/shoot-plans.ts), live consent Railway configuration | `POST /oauth/shoot-plans` is **implemented**, requires human Bearer token and exact Origin, computes/signs a proposal, and calls hosted `submit_shoot_plan_proposal`. Railway contains necessary variable *names*; values were not revealed. | Prove enabled browser action and signed-in first-party token. Do not create a duplicate endpoint. |
| Current review/save | [existing review code](https://github.com/amoai-tech/ipix-open/blob/main/services/ipix-consent/review.ts) | Existing human page calls `get_shoot_plan_approval` → `decide_shoot_plan_revision` → `save_approved_shoot` → `get_saved_shoot` as its user. | This is **not** the required in-chat flow; adapt its business functions, not its page or redirect. |
| MCP and studios | [MCP entrypoint](https://github.com/amoai-tech/ipix-open/blob/main/supabase/functions/mcp/index.ts), [booking tools](https://github.com/amoai-tech/ipix-open/blob/main/supabase/functions/mcp/booking.ts) | User-scoped MCP registers `show_brand_profile`; draft and booking tools are conditional. `find_studios` reads availability, `draft_studio_booking` only drafts and returns **`sendLink` to external page**, not confirmed booking. | Which tools are enabled on hosted Edge Function remains unverified. External `sendLink` does not satisfy native booking requirement. |
| Supabase security advisory | Hosted Supabase security check on 2026-12-30 | One **warning**: leaked-password protection disabled. No critical finding in the earlier critical-only check. | Separate admin security configuration review; not justification to weaken approval controls. [Password guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). |

**Security distinction:** A valid OpenBot session, signed `openbotRun`, an MCP OAuth token with `client_id`, a CopilotKit `respond()` response, and a Supabase first-party user session are **not interchangeable approval credentials**. [OpenBot signed-run/tool behavior](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/agent-frameworks.md), [Supabase OAuth RLS/token security](https://supabase.com/docs/guides/auth/oauth-server/token-security).

## 2. Architecture — where each existing part belongs

```mermaid
flowchart TD
    U[Human in one authenticated OpenBot chat] --> O[OpenBot native conversation and policies]
    O --> M[Existing Mastra via AG-UI]
    M --> P[Planner or authorized read-only MCP]
    P --> D[Structured draft and validated budget]
    D --> UI[Native CopilotKit editable review card]
    UI --> A{Human acts on stored exact revision}
    A -->|Reject| N[No business save; preserve outcome]
    A -->|Approve with verified first-party session| G[Existing consent or first-party action boundary]
    G --> V[Supabase validates current user, brand, revision, hash and retry]
    V --> S[(Supabase durable fashion business data)]
    S --> R[Read back canonical record]
    R --> O
    O --> U
    A -. Native Allow once/Deny only if governed tool path is proven .-> X[OpenBot approval enforcement]
    X -. Must not bypass first-party Supabase authorization .-> G
    O -. Platform data .-> PG[(OpenBot PostgreSQL)]
```

```mermaid
sequenceDiagram
    actor H as Producer
    participant O as OpenBot chat
    participant M as Mastra and planning tools
    participant C as Consent / trusted first-party boundary
    participant S as Supabase
    H->>O: Create and revise Maaji shoot
    O->>M: Draft with authorized brand data
    M-->>O: Structured plan; never approval
    O-->>H: Editable review card
    H->>O: Submit for review
    O->>C: Real human action with first-party Supabase token
    C->>S: Validate proposal, current user and sign payload
    S-->>O: Approval ID + revision + plan hash
    O->>S: Fetch stored latest revision under user identity
    S-->>O: Canonical plan and review status
    O-->>H: Full plan and explicit budget/differences
    alt Reject
      H->>O: Reject exact revision
      O->>S: Decide rejected with fresh user authorization
      S-->>O: Rejected, no shoot created
    else Approve
      H->>O: Approve exact revision
      O->>S: Decide approved as real first-party user
      O->>S: Save approved shoot idempotently
      O->>S: Read back saved shoot
      S-->>O: Verified shoot ID and status
    end
    O-->>H: Durable confirmation inside same conversation
```

These diagrams are **target behavior, not proof of an existing native end-to-end path**. The consent/first-party boundary may be used as a server behind the existing same-origin OpenBot UI, **not** as a new approval page, domain redirect or extra login.

## 3. Ordered implementation steps — one smallest secure vertical slice

Each step states the **outcome → exact destination → source/reference → change → evidence/STOP**. Follow the repository [engineering rules](engineering-rules.md), [API and migration compatibility](../api-and-migrations.md), [app guidelines](../app-guidelines.md), [design system](../design-system.md) and [iPix Supabase skill](../../.claude/skills/ipix-supabase/SKILL.md).

### Step 0 — Reconcile the actual runtime and concurrent PRs (READ ONLY)

- **Outcome:** One verified baseline before coding or upgrading.
- **Destination:** `config/openbot-runtime.json`, `package.json`, `bun.lock`, `app/package.json`, `agent-mastra/package.json`, `config/ipix/`, `agent-mastra/src/mastra/index.ts` and [PR #90](https://github.com/amoai-tech/ipix-open/pull/90).
- **Source/reference (REFERENCE):** [OpenBot v1.4.5 release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.4.5), [official upgrade rules](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/upstream-upgrades.md), [iPix Railway runbook](railway.md).
- **Inspect:** Current `origin/main`, PR #177 head, worktrees, PR #90 final head, approved Linear dependencies, installed package declarations/types, signed image provenance, actual Railway staging service config and runtime version logs (without disclosing variables). Existing repo pin is v1.3.1; target release v1.4.5 **must not be called deployed**.
- **Do not:** Alter a shared checkout, reset branches, run migrations, modify hosted variables or merge PRs.
- **PASS:** Pinned source+installed+deployed matrix with exact SHA/digest and open dependencies recorded. **STOP:** Incompatible identity, migration or signed-image contract.

### Step 1 — Prove same-session human identity (P0 hard blocker)

- **Outcome:** OpenBot's currently signed-in human can perform a **human-click-only** first-party Supabase business action in the same chat, including after refresh, without a redirect or second login.
- **Destination:** Existing auth/session code in `app/src/lib/auth/`, `services/ipix-consent/client.ts`, `services/ipix-consent/consent.ts` (verify actual path), and `services/ipix-consent/review.ts`. Source: [iPix OpenBot–Supabase sign-in design](openbot-supabase-sign-in.md), [Supabase session guidance](https://supabase.com/docs/guides/auth/sessions), [OAuth client token policy](https://supabase.com/docs/guides/auth/oauth-server/token-security).
- **Method:** Trace the actual native OpenBot session for both **Supabase/Okta and Google** login. Determine if a **genuine non-`client_id` Supabase first-party user JWT** is already available to the browser action, through an existing approved auth integration. Verify issuer, audience, signature/`auth.getUser`, expiry, `auth.sessions`, actor and live company role. Identity may not come from browser organization IDs, email, metadata, model output, Bot token or OpenBot's run assertion.
- **Change:** Prefer **REUSE** of existing first-party auth state; no custom login or impersonation. If unavailable, STOP and present a **minimal, separately reviewed** in-chat host-auth bridge design reusing consent service; prove it can satisfy first-party Supabase RPC requirements without a new login. The old separate review page is not an acceptable fallback for this feature.
- **Verify:** Real signed-in valid user succeeds; app OAuth token, anonymous, expired/revoked, different account, wrong company, stale tab and invalid origin all fail with zero writes. **STOP:** Any identity cannot be proven or requires exposing a JWT to Mastra/LLM.

### Step 2 — Prove OpenBot's governed native approval (P0 experiment, no writes)

- **Outcome:** Native OpenBot `Always ask` displays **Allow once / Deny** inside the authenticated conversation, even when user's mode is Auto/Skip approvals.
- **Destination:** Existing OpenBot admin policy/config (no custom approval DB), current connector registration in `supabase/functions/mcp/index.ts`, agent bridge `agent-mastra/src/mastra/index.ts`.
- **Official sources:** [OpenBot v1.4.5 approvals and priority](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/approvals.md), [OpenBot custom MCP registration](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/plugins/mcp-by-url.md), [OpenBot agent callback and tool handoff](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/agent-frameworks.md).
- **Native setup to test (after admin approval):** In the installed version's **Admin → Connectors** verify iPix's existing custom MCP, scoped to approved people and tools. Give the test Bot **only** a harmless non-write, non-sensitive action. In **Admin → Approvals**, configure that exact action **Always ask**. Confirm actual installed UI labels and settings before changing. Use a fresh conversation; test user Auto and Skip mode.
- **Critical implementation detail:** v1.4.5 documents `POST /api/agent-tools/call` with callback credential + `openbotRun`, but **approval-needing actions are refused on direct callback**: Mastra must finish its AG-UI run leaving the tool call for OpenBot to execute and ask. Do not call a privileged tool directly from Mastra to bypass this handoff. v1.4.5's new `openbotPerson`/`openbotThreadId` forwarded props **exclude Mastra-connected Bots**.
- **PASS:** Human Allow once triggers one harmless operation, Deny triggers none, approval appears inside chat, Auto/Skip cannot bypass, no additional login, action and actor visible in audit. **STOP:** Approval cannot bind to the right call/actor or can be bypassed. **Do not register write tools yet.**
- **Boundary:** A native tool approval does **not** alone authorize a Supabase shoot write; the existing business RPC rejects connector OAuth `client_id` and requires a first-party current session.

### Step 3 — Reuse deployed proposal staging (P0)

- **Outcome:** A full, deterministic shoot plan is staged to Supabase as a **pending exact revision**, under a genuine first-party user.
- **Destination:** `services/ipix-consent/shoot-plans.ts` → `shootPlanHandler` / `submit`, `services/ipix-consent/config.ts` → `shootActions`, `services/ipix-consent/server.ts`, `supabase/functions/mcp/index.ts` → `registerDraftTool`, `agent-mastra/src/mastra/ipix/compose-shoot-plan.ts`.
- **Source/reference (REUSE):** [Existing proposal handler](https://github.com/amoai-tech/ipix-open/blob/main/services/ipix-consent/shoot-plans.ts), [existing RPC schema](https://github.com/amoai-tech/ipix-open/blob/main/supabase/schemas/05_shoot_functions.sql), [Supabase OAuth security](https://supabase.com/docs/guides/auth/oauth-server/token-security).
- **Change:** **No new endpoint**. Reuse `POST /oauth/shoot-plans`, which already accepts Bearer user token, checks exact Origin, computes/validates proposal and signs it with a server-only HMAC; its matching Supabase RPC is already live. Only adapt how an authenticated **human chat action** calls it, if Step 1 proves that user token. Do not give `SHOOT_PLAN_SIGNING_KEY`, first-party JWT or service-role to the agent/MCP/frontend.
- **Verify:** Complete Maaji plan with correct line-item sum and ceiling; pending approval ID/revision/hash read back; missing inputs/brand DNA assumptions explicit; token missing, wrong Origin, foreign brand or overbudget rejected. **STOP:** Source plan differs from stored plan in a way the user cannot review, or server and DB validators disagree.

### Step 4 — Add the native stored-revision review renderer (P0; minimal UI only)

- **Outcome:** Human can review/edit the actual **stored revision**, not model arguments, then approve/reject inside OpenBot.
- **Destination:** Candidate new `app/src/lib/copilot/shoot-plan-tools.tsx` and `app/src/components/approvals/shoot-plan-review.tsx`, registered through the **existing** provider/container entrypoint only after verifying it. Existing patterns: `app/src/lib/copilot/skill-tools.tsx` → `useHumanInTheLoop` / `ProposedSkillRender` and `bot-tools.tsx` → `ProposedBotRender`.
- **Official source:** [CopilotKit–Mastra human-in-the-loop](https://docs.copilotkit.ai/mastra/human-in-the-loop/index); agent-invoked `useHumanInTheLoop` versus server-invoked `useInterrupt`, both supported as **distinct** patterns. [OpenBot app UI rules](../app-guidelines.md), [design](../design-system.md).
- **Change (ADAPT):** One purpose-built accessible card displays brand, products, talent, studio, dates, channel deliverables, line-item costs/total, current approval status and **revision/hash** fetched via first-party `get_shoot_plan_approval`. Explicitly show changed old/new values and prevent confirmation when hash mismatch, expired, non-current or pending network read. Use existing draft form components where valid. Do not use generic `ActionDetails`/`InlineApproval` as the authoritative plan. Preserve chat/thread history and mobile states.
- **Important:** `useHumanInTheLoop.respond()` informs the agent/UI; it is **not business authorization**. A server-originated Mastra `suspend()`/`useInterrupt` is optional only if durable workflow recovery truly requires it; do not build a duplicate suspend engine.
- **Verify:** Approved plan exactly matches database snapshot; edits create a new verified revision through an existing validated workflow or separately reviewed minimal additive path; stale card never approves, reject/no-write, keyboard/mobile and refresh correctly restore state. **STOP:** No secure revision replacement exists—never approve a silently changed plan.

### Step 5 — Execute approval and save only as the real user (P0)

- **Outcome:** The human's explicit approval saves **once**, and the result appears in the same conversation.
- **Destination:** **REUSE** business logic from `services/ipix-consent/review.ts` → `renderReview` / `decide` / `save`, but **DROP** the page and `/oauth/review` navigation. Reuse `public.decide_shoot_plan_revision`, `public.save_approved_shoot`, `public.get_saved_shoot`, and private membership/revision guards in `supabase/schemas/05_shoot_functions.sql`.
- **Source/reference:** [Existing review implementation](https://github.com/amoai-tech/ipix-open/blob/main/services/ipix-consent/review.ts), [Supabase secure API/RLS](https://supabase.com/docs/guides/api/securing-your-api), [current session guidance](https://supabase.com/docs/guides/auth/sessions).
- **Change:** The **direct human click**, not a model tool-call or `respond()` payload, calls the existing RPCs with the genuine first-party user session verified in Step 1. The backend rereads approval ID, latest revision, hash, current membership and role, validates exact approved revision, executes idempotently, then reads back the canonical saved shoot. Prefer existing method or consent service behind same-origin chat, **no new domain/page/login**. Add an API route only for a demonstrated gap, obeying [API-first compatibility rules](../api-and-migrations.md). Never send browser/AI-supplied identity or approval status as trusted evidence.
- **Proof:** Allow → one saved shoot and read-back; reject → zero; revoked user, viewer, Org A/B, changed budget/hash, old revision, expired session, direct model callback, forged token, duplicate/concurrent requests → zero unauthorized or duplicate writes. Repeat after refresh/restart.
- **STOP:** A user-scoped first-party token is inaccessible; or permission safety requires removing the existing `client_id` guard. **Do not weaken the guard, add service-role bypass or use OpenBot run assertion as a signed human decision.**

### Step 6 — Decide if OpenBot's *exact* native Allow once/Deny must authorize the database write

- **Outcome:** Meet the explicit product requirement **native OpenBot approval card**, not merely a React human-review card.
- **Decision:** If Step 2 tool governance can deliver a **verified human-approved exact action** to a server which independently validates the **same real first-party Supabase user and stored revision**, adapt only the smallest supported governed action boundary. If it cannot, **STOP and record it as a product gap**; Step 5's in-chat human form is not falsely labeled OpenBot-native `Allow once`.
- **Avoid:** Minting a first-party Supabase token for an arbitrary OpenBot OAuth app token; trusting signed `openbotRun` without approval evidence; generic MCP decide/save; service-role writes; UI state as receipt.
- **Reference (REFERENCE ONLY):** [OpenBot approvals](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/approvals.md), [OpenBot agent tools](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/agent-frameworks.md), [Supabase OAuth access tokens](https://supabase.com/docs/guides/auth/oauth-server/token-security).
- **PASS:** One native Allow once/Deny card in current chat, valid first-party actor and exact approved revision validated inside backend, durable audit, denied direct invocation. If this cannot be proven without custom security infrastructure, present minimal options for owner decision before any code or DB change.

```mermaid
flowchart TD
    A[Can chat provide genuine first-party Supabase identity?]
    A -->|No| B[STOP: design secure in-chat identity bridge]
    A -->|Yes| C[Can human review stored exact revision in chat?]
    C -->|No| D[Add minimal CopilotKit review renderer]
    C -->|Yes| E[Try governed OpenBot approval action]
    D --> E
    E --> F{Does its authorized execution prove person + exact action?}
    F -->|Yes| G[Revalidate in Supabase and save once]
    F -->|No| H[STOP: native gate to database write unproven]
    H --> I[Use human-click first-party path only if explicitly accepted as a distinct UI]
    G --> J[Read back and confirm in chat]
```

### Step 7 — Extend the same proven mechanism to studio/talent booking (P1)

- **Destination:** `supabase/functions/mcp/booking.ts` → `find_studios`, `draft_studio_booking`; existing booking schema/API and secure booking request/reservation RPCs after inspecting actual definitions. **Do not create vendor booking marketplace or second calendar engine.**
- **Source (REUSE):** [Current booking MCP](https://github.com/amoai-tech/ipix-open/blob/main/supabase/functions/mcp/booking.ts), [tracked booking schema/migrations](https://github.com/amoai-tech/ipix-open/tree/main/supabase).
- **Gap:** Current tool returns `sendLink` to external booking page; `find_studios` states availability **holds nothing**. The target chat card must show choice, time zone, date/time, availability, complete price and expiry. User's native approval is intent to request/reserve only—not external supplier confirmation or payment.
- **Change:** First reuse existing availability reader and human-approved server booking RPC, atomically recheck availability and tenant/price/revision before reservation; return pending/confirmed/unavailable accurately. Add only the missing adapter/rendering surface after existing RPC authorization is proved. Never invent availability, quoted price, payment or confirmed suppliers.
- **PASS:** One in-chat internal studio booking, deny/no reservation, stale availability refused, double-book prevention, same-company isolation, retry once, readback. **STOP:** External URL/new login is needed or existing booking RPC is not authorized.

### Step 8 — Release and upgrade dependencies (separate PRs, no simultaneous unbounded upgrades)

**Recommendation:** Complete **Mastra PR #90 first** against its exact locked versions, then move OpenBot **v1.3.1 → pinned v1.4.5** in a **separate vendor integration/release PR** with migration/backups and native approval regression, then address **CopilotKit** in its **own compatible upgrade PR**. This ordering reduces moving parts and makes regressions attributable. If a specific v1.4.5 capability is required for the P0 proof, test it in isolation without changing the deployed release prematurely.

```mermaid
flowchart LR
    A[Current v1.3.1 baseline] --> B[Prove security contracts without upgrading]
    B --> C[PR 90 Mastra 1.91: CI + NVIDIA + auth]
    C --> D[Review and pin OpenBot v1.4.5 separately]
    D --> E[Check database migrations, rollback and signed images]
    E --> F[Separate CopilotKit version upgrade]
    F --> G[Authenticated staging E2E and release approval]
```

| Release step | Precise work | Evidence / STOP |
| --- | --- | --- |
| 8A Mastra PR #90 | In [existing upgrade PR](https://github.com/amoai-tech/ipix-open/pull/90), reconcile model-lock, `bun.lock`, NVIDIA Lightning/Super bounds, AG-UI callbacks, error handling and auth isolation. Never copy upgrade into PR #177. | Fresh required GitHub CI, reviewed final head, reproducible pinned build, authenticated NVIDIA streaming and tool continuation, cancellation, wrong-token refusal. Merge/deploy **only with approval**. |
| 8B OpenBot v1.4.5 | Pin exact signed upstream tag/source, manifest/build provenance, Docker entrypoint, PostgreSQL migrations, app/server API compatibility and rollback recovery using [upstream release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.4.5), [upstream upgrade docs](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/upstream-upgrades.md), [iPix runtime pin](https://github.com/amoai-tech/ipix-open/blob/main/config/openbot-runtime.json), [deployment rules](railway.md). | Isolated environment migration compatibility and backup restore proof, native Always ask/Skip/Auto/restart, OAuth sign-in, existing Mastra model choice, plugins, media, memory, brand isolation. Do not assume rollback-compatible; current pin explicitly records `rollbackCompatible: false`. Separate owner release approval. |
| 8C CopilotKit | Inventory `@copilotkit/react-core`, `@copilotkit/core`, `@copilotkit/runtime` and `@ag-ui/{client,core,mastra}` against the **new approved** OpenBot commit, installed types and frozen lockfile. [Official Mastra HITL](https://docs.copilotkit.ai/mastra/human-in-the-loop/index), [official AG-UI](https://docs.ag-ui.com/). | Separate Renovate/upgrade PR, no blind "latest"; React UI cards and tool rendering, typed event streams, suspend/resume, mobile, auth and approvals all pass. Do not mix with PR #90 or vendor migration. |
| 8D App integration | Only after P0 sign-in/approval proof, build the smallest source change (one vertical slice) under the right accepted feature PR. | Focused tests + synthetic A/B Supabase replay + actual authenticated staging E2E + verified deployed SHA/digest, logs and restart. No production approval implied. |

**Potential concurrency optimization:** While Mastra PR #90 is being completed, research and code-review OpenBot v1.4.5 and CopilotKit compatibility **read-only or in isolated branches**, but do not merge/deploy simultaneous runtime upgrades. Avoid repeated compatibility audits by sharing one pinned evidence matrix in each PR.

## 4. Example implementation checklist and commands

Use the worktree policy: `/home/sk/ipix-open-wt/ipi-1495-native-chat-approval/`. **First check** `git worktree list --porcelain`, existing branches/PRs and `git status --short`. Do not create a duplicate worktree if this issue already has one. Any feature implementation must branch from current verified `origin/main` or the approved integration base; **PR #177 remains docs only**.

Source scripts verified in current [root manifest](https://github.com/amoai-tech/ipix-open/blob/main/package.json):

```bash
# Inspect first; commands only in a safe clean existing worktree.
git worktree list --porcelain
git status --short
git fetch origin
git rev-parse HEAD
git rev-parse origin/main

# From the verified worktree, after reviewing env and package setup:
bun install --frozen-lockfile
bun run lint
bun run typecheck
bun run test:ci
bun run build

# Existing local isolated database runner, only after verifying
# destination/fixtures. It must not target hosted customer data:
bash scripts/ipix-supabase-local-smoke.sh

# Existing signed image/release verification after an approved upgrade:
bash scripts/check-ipix-railway-image.sh
```

Tests to add to existing focused suites (not a new test framework): (1) true first-party session and stale/revoked/cross-tenant denial, (2) native approval Allow once/Deny and bypass refusal, (3) exact snapshot/revision/hash/budget/role, (4) approve→one saved readback / reject→zero, (5) retries/concurrency, (6) restart+refresh account change, (7) studio availability/requote and booking status, (8) post-upgrade AG-UI and NVIDIA stream. Record PASS/FAIL/BLOCKED individually. **Do not run write tests on hosted iPix without explicitly approved isolated QA setup.**

**Minimum PR proof:** one real authenticated human journey; both company A and B tests in both directions; no new sign-in/domain; audit of actual user, precise revision/hash and one write; denied direct API/tool invocations; deterministic budget; signed artifact SHA and provenance; consent path and session refresh/restart; actual database read-back; CI and rollback instructions. A 200 health result, mocked UI or green docs check does **not** certify this feature.

## 5. Pre-merge / post-merge stop points

- **For documentation PR #177:** review factual accuracy and source URLs; keep existing `approval-and-save.md`, ADR 001 and Plan 20; check rendered Mermaid, check links/format, confirm no runtime files or schema changed, merge only after owner approval. This merely publishes the implementation guide to `main/docs/ipix/`.
- **For later feature PR:** secure user/session proof first, isolated local test evidence, GitHub CI/security review, correct API compatibility and approvals, then separately authorized Railway staging deployment and authenticated QA. No hidden feature flags switched on during docs merge.
- **For production:** separately approved backup, migration and deployed artifact evidence, full tenant/approval/booking/browser QA on the exact staging SHA and immutable image; do not migrate or deploy merely because this document says how.

**Final acceptance:** User asks → AI prepares a realistic draft → edits/approval in the *same* authenticated OpenBot chat → server verifies **real human + latest exact revision + current membership + one-time execution** → Supabase saves once → confirmation in chat. No external approval link, login, new domain, self-approval, duplicate booking or invented supplier confirmation.


## P0 blocker resolution — evidence and decision (2026-12-30)

**Verified evidence, not an implemented fix.** Fresh hosted Supabase read-only catalog query returned anon_execute=false for all public/private submit_shoot_plan_proposal, decide_shoot_plan_revision and save_approved_shoot functions. All three private implementations contain both client_id and has_current_shoot_session guards. Public wrappers delegate to private functions (prior catalog inspection). Reproduce:

```sql
select n.nspname,p.proname,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
 position('client_id' in p.prosrc)>0 as app_guard,
 position('has_current_shoot_session' in p.prosrc)>0 as session_guard
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where p.proname in ('submit_shoot_plan_proposal','decide_shoot_plan_revision','save_approved_shoot','has_current_shoot_session')
order by 1,2;
```

**Root cause:** [iPix sign-in design](https://github.com/amoai-tech/ipix-open/blob/main/docs/ipix/openbot-supabase-sign-in.md) explicitly says OpenBot receives an OAuth client token restricted to reads; the consent page keeps its separate first-party access token in its browser origin, without renewal. Local identity mapping was proven Dec 24, not current hosted browser access. [Existing consent client](https://github.com/amoai-tech/ipix-open/blob/main/services/ipix-consent/client.ts) implements password and Google PKCE token acquisition, not a cross-origin first-party session exchange. Do not assume browser storage is shared or copy tokens via URLs/postMessage.

**Official research:** [OpenBot architecture](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md) documents server-side MCP grants, policy and audit; native browser components can act as the signed-in person through existing server endpoints. [Approvals](https://github.com/CopilotKit/OpenBot/blob/main/docs/approvals.md) describes Allow once/Deny and auditing. [Host token exchange](https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md) documents RFC 7523 signed host-person assertions and restricted token endpoint configuration; this is delegated identity, NOT an approval receipt or a Supabase first-party token. Main docs must be reconciled with installed version. [Supabase custom access token hook](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook) modifies claims at issuance, not per-action human consent. Do not strip client_id or mint a first-party session from a connector token.

### Concrete decision and implementation gates

1. REUSE: trace original sign-in and server-held identity in OpenBot; inspect actual auth handlers, account/session storage and consent client. Prove stable issuer+subject mapping, current first-party session, expiry/revocation, both Google and Okta paths. Record only redacted claim presence and status, never tokens. If the existing first-party session is inaccessible from chat, mark this route BLOCKED rather than add a hidden login or token transfer.
2. REFERENCE: inspect installed native approval decision handler and governed executor using [pinned agent docs](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/agent-frameworks.md) and [architecture](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md). Trace server-authenticated decider, exact immutable tool arguments, action digest, policy, approval lifecycle and replay. Test harmless Always ask action with Allow once/Deny, Auto/Skip, direct callback refusal and background initiator denial. No write grant yet.
3. ADAPT only if step 1 succeeds: use existing consent proposal handler and review RPCs from native human UI. If exact native Allow once is required, prove step 2 binds to that same actor and stored revision. A generic HITL response is not sufficient. Preserve first-party RPCs unchanged.
4. FALLBACK if first-party session unavailable: propose a narrow server-owned execution adapter at the actual governed post-approval boundary, not a model tool or generic MCP endpoint. Require authenticated human decision, immutable action digest bound to canonical approval ID/revision/hash, stable mapped Supabase user, current active membership and account/session validity, expiry and single-use execution key. Use supported native executor handoff first; no direct coupling to OpenBot internal PostgreSQL tables unless supported contract is proven. If necessary, separately review an additive restricted RPC/transaction with least-privilege server-only credentials, explicit actor validation, no generic service-role access, atomic receipt consumption + business save + audit, and unchanged existing client_id guards. This is a design alternative requiring security approval, not an existing capability. If no supported trusted decision/identity boundary exists, STOP.
5. Verify exact approved revision from database, reject stale edits, deny direct/forged calls, revoked users and cross-tenant actions; concurrent retries return same saved record. Confirm in authenticated staging chat with no external URL or login. Native card approval must be correlated to the actual persisted audit and shoot. No upgrade alone proves this.

```mermaid
flowchart TD
 A[Original authenticated OpenBot session] --> B{Existing first-party Supabase session accessible?}
 B -->|Yes| C[Reuse existing guarded RPCs]
 B -->|No| D[Inspect governed post-approval executor]
 D --> E{Trusted actor and exact approval evidence available?}
 E -->|No| F[Stop and report missing native contract]
 E -->|Yes| G[Review minimal restricted execution adapter]
 C --> H[Prove native Allow once binds exact revision]
 G --> H
 H --> I[Validate membership revision expiry and replay]
 I --> J[Save once and read back in chat]
```

**Acceptance evidence required:** redacted actor/session mapping for both login paths; native approval audit correlation to exact revision/hash; approved one saved row, denied zero; direct callback/forgery/revocation/foreign tenant/stale revision denied; concurrency/restart same result; deployed SHA and authenticated browser trace. Current status: catalog and official contracts PASS; actual native click-to-write NOT VERIFIED. No hosted changes or migrations performed.


## Implementation reconciliation: PRs #173 and #176

- [#173](https://github.com/amoai-tech/ipix-open/pull/173): REUSE native editable studio form and stale-form protections; no booking authority. External review remains transitional.
- [#176](https://github.com/amoai-tech/ipix-open/pull/176): BLOCK activation. Reviewed head ae5b95d96122c1af62a26a5e7aef1ae922e526f2. The proposed migration matches actor/tool/time, rewrites JWT client_id and recomposes the plan after approval. These conflict with exact-revision authorization. Its concurrency test permits any of three different requests to win. Require only the approved request to succeed.
- [OpenBot OTLP contract](https://github.com/amoai-tech/ipix-open/blob/main/docs/configuration.md#opentelemetry-export): export is nonblocking and may drop records after retries. Audit export is not a reliable authorization handoff. Inspect pinned native governed executor for authenticated decider and exact action digest before implementing an adapter. STOP if unavailable.
- Hosted read-only evidence: `select to_regclass('ipix_private.openbot_approvals'), to_regprocedure('public.save_openbot_approved_shoot(text,text)');` returned two NULL values. Proposed table/RPC absent; no hosted migration applied by this review.

### Correction order

1. Trace native executor and stable issuer/subject identity; no email-only remapping or second login. Verify exact action evidence on harmless tool first.
2. In `supabase/functions/mcp/draft.ts` stage immutable complete plan before approval; `openbot.ts` accepts only the stored revision and trusted action evidence. Never recompose after approval.
3. Revise proposed migration and declarative schema together, preserve original JWT and existing public RPC guards. Explicit internal authorized transaction validates actor, membership, revision/hash, expiry and unique operation; consume approval atomically and return canonical persisted result. No time-window content deduplication.
4. In `supabase/tests/mcp_http.py` add wrong-plan race, direct MCP during pending approval, cross-session, stale revision, revoked identity, dropped/reordered events, identical separately approved shoots and retry/readback tests. Update migration checksums and generated types using repository workflow.
5. Run isolated smoke and native authenticated browser acceptance before activation. Keep feature off. Only then extend #173 to booking with transactional availability/price recheck.

Local workstation offline: production code corrections and tests NOT RUN. Review comments posted to all three PRs. No migration, merge or deployment authorized.


## Isolated real-service regression reproduced — PR #176 (2026-12-30)

**FAIL: P0 unsafe approval binding, reproducible in the disposable local Supabase/MCP stack.** Worktree: `/home/sk/ipix-open-wt/ipi-1611-approve-in-chat/`, reviewed initial SHA [ae5b95d](https://github.com/amoai-tech/ipix-open/commit/ae5b95d96122c1af62a26a5e7aef1ae922e526f2). A synthetic `approval.person_decided` OTLP record had the actor, tool, and timestamp but *no approved plan hash, immutable revision, or tool-call binding*. The test then submitted **Maaji UNAPPROVED DIFFERENT PLAN**. Current `save_shoot_plan` + `save_openbot_approved_shoot` returned `saved: true` and persisted that different shoot. Expected refusal. The injected negative test exited **1 with SECURITY REGRESSION**; this is a confirmed local authorization weakness, not a staging claim. The full log is private; only sanitized output should be shared.

**Blocking regression preserved in [PR #176 commit 431d184](https://github.com/amoai-tech/ipix-open/commit/431d184039b5b15ba12445868dc5a1a1d007f090)**: `supabase/tests/mcp_http.py` now requires unbound events to save **zero** shoots and `docs/ipix/openbot-supabase-sign-in.md` prominently forbids activation. CI should remain **red on the security test until a verified implementation fixes the flaw**; never skip, weaken, or delete the test to make CI pass. The test fixture uses synthetic OTLP: a real OpenBot Allow once/Deny export in staging still needs separate verification.

**Native source/contract evidence:** Current iPix v1.3.1 [approval OpenAPI](https://github.com/amoai-tech/ipix-open/blob/main/api/openapi/approvals.yaml) describes approval actions with `threadId` and `toolCallId`, but approval args returned for display may be shortened and masked; the approval list is person-scoped. It is **not** a complete immutable execution attestation. [OpenBot OTLP configuration](https://github.com/amoai-tech/ipix-open/blob/main/docs/configuration.md#opentelemetry-export) confirms export is asynchronous, does not block execution, and can drop records. Do not use it to authorize writes. [Supabase OAuth token security](https://supabase.com/docs/guides/auth/oauth-server/token-security) explicitly treats `client_id` as a security boundary: do not remove it from `request.jwt.claims` to invoke existing first-party approval RPCs.

**Additional identity finding:** OpenBot [web client](https://github.com/amoai-tech/ipix-open/blob/main/app/src/lib/auth/client.ts) authenticates with **Better Auth web-session cookies** (with `credentials: include`). The consent [browser session](https://github.com/amoai-tech/ipix-open/blob/main/services/ipix-consent/session.ts) holds a first-party Supabase JWT in its **own origin's localStorage**. These are **separate credential surfaces**; the current implementation does not prove the OpenBot chat can securely reuse the consent first-party JWT, particularly after Google sign-in. Never copy tokens across origins or via a model/URL to bridge this.

**STOP/decision:** Do not apply `20261230183000_openbot_approvals.sql`, enable the `MCP_OPENBOT_*` write path, grant `save_shoot_plan`, merge/deploy #176, or proceed to live booking. Instead prove one trusted **post-approval exact-action** execution contract (native OpenBot policy enforcement + authentic actor + original tool-call digest + same persisted revision + single-use execution) or one genuine first-party in-chat Supabase user action. If neither exists in the installed version, request a narrowly scoped **upstream OpenBot capability / reviewed adapter design** before implementing any privileged write. Do not use unreliable OTLP or expand OAuth token privileges to get a green test.

**Independent reuse:** The existing [PR #173](https://github.com/amoai-tech/ipix-open/pull/173) native edit-form test `bun test app/tests/ipix-shoot-form.test.tsx` passed **20/20, 0 failures** on the workstation; this is UI proof only, not human-approved studio booking.
