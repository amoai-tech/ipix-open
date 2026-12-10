# iPix Open — OpenBot, PostgreSQL, Supabase and Mastra integration plan

**Status:** Proposed implementation guide under the accepted [ADR 001](adr/001-migrate-ipix-into-openbot.md); documentation only. Not a production deployment approval.
**Date:** 2026-12-09.
**Owner task:** [IPI-1489](https://linear.app/amo100/issue/IPI-1489). Existing implementation tasks retain their scope, dependencies and acceptance criteria.
**Reviewed baseline:** [main 2b5fd2d66](https://github.com/amoai-tech/ipix-open/commit/2b5fd2d6639bbec1d2bc1130b2a91e0d3e857b00); configured OpenBot runtime v1.2.12, source baseline v1.2.7. Target upgrade v1.2.14 is separate. Runtime, hosted schema and entitlement must be checked again before execution.

## 1. Outcome and decisions

A fashion producer signs in once, selects an authorized brand, asks for a six-look photoshoot, reviews a structured proposal, edits it, approves the exact revision and saves one durable production record. A different customer cannot read or change it. Brand Intelligence follows the same review principle, with its own database contract.

Use native OpenBot/CopilotKit for the application, native PostgreSQL for OpenBot operational records, Supabase Auth/Postgres for fashion identity and business truth, a private Mastra Planner for computation and Cloudinary for media. Keep the existing `config/ipix/` distribution. Reuse native features and the existing schema and tests before adding code. No legacy runtime calls, second customer shell, duplicate Planner, profile synchronization service, Redis or token vault by default.

The owner accepted the isolated single-customer pilot and dedicated Planner destination `services/ipix-planner/` in ADR 001. Keep the generic `agent-mastra/` harness reference-only. A shared multi-customer deployment is **not** approved: separately prove entitlement, native organization boundaries, account mapping and all tenant surfaces before requesting owner approval. A shared OpenBot organization plus Supabase RLS is not sufficient isolation for unrelated customers.

## 2. Target architecture (proposed, not runtime proof)

```mermaid
flowchart LR
    U["Producer"] --> H["iPix host / native UI"]
    H --> A["Supabase Auth"]
    H --> E["Trusted embed adapter"]
    E --> S[("Supabase business PostgreSQL")]
    E -->|"Signed embed assertion"| O["OpenBot / CopilotKit"]
    O --> P[("Native OpenBot PostgreSQL")]
    O --> I["CopilotKit Intelligence"]
    O -->|"Native AG-UI; private ingress"| M["Private Mastra Planner"]
    O --> T["Trusted iPix business tools"]
    T -->|"User JWT and membership"| S
    T --> C["Cloudinary"]
    T -->|"Authorized context via verified run"| M
    M -->|"Proposal only"| O
    O --> R{"Human review"}
    R -->|"Approve exact revision"| T
    R -->|"Reject"| X["No canonical write"]
```

| Component | Owns | Real-world example |
| --- | --- | --- |
| OpenBot / CopilotKit | Native chat, workspace, tools, review UI, run control | Producer edits a six-look shoot |
| OpenBot PostgreSQL | Platform people/sessions, roles, grants, policies, queue, audit | Remember workspace permissions and actions |
| CopilotKit Intelligence | Native threads, conversation memory, Learning | Resume an existing conversation |
| Supabase Auth | Stable user identity and login | Google sign-in; authenticated user UUID |
| Supabase PostgreSQL | Business profiles, organizations, membership, brands, shoots, approvals, scores | Retrieve the approved Maaji shoot |
| Private Mastra | Agents, workflow computation, validated proposals; isolated optional runtime memory | Calculate shot list and budget |
| Cloudinary | Authorized media storage, transforms and delivery | Product and approved reference images |
| Railway | Deployment, private connectivity, persistent volumes | Run OpenBot and the separately approved private Planner |

Do not point OpenBot `DATABASE_URL` at the business Supabase database; do not copy native platform tables, threads, keys or framework memory into the business schema. No cross-database foreign keys or direct legacy API dependency. Do not assume Intelligence or Mastra memory is interchangeable with durable fashion data. Cloudinary identifiers and delivery access require the same tenant checks as business records; public reference media must be explicitly reviewed.

**Source → use:** [OpenBot v1.2.14 architecture](https://github.com/CopilotKit/OpenBot/blob/v1.2.14/docs/architecture.md) — REFERENCE ONLY: service/storage ownership, gateway and native organization routes; apply to config/ipix and deployment boundaries. [Deployment](https://github.com/CopilotKit/OpenBot/blob/v1.2.14/docs/deployment.md) — REFERENCE ONLY: supported deployment and persistence; verify actual volume/database mode and recovery in IPI-1491/1496. Do not reproduce an upstream development Compose stack as production infrastructure.

## 3. Current evidence and reconciliation

| Evidence | Status / consequence |
| --- | --- |
| `config/openbot-runtime.json` on reviewed main | v1.2.12, source v1.2.7, migrationFrom 0206, migrationTo 0226; these are configured pins, not the running ledger |
| `supabase/migrations/` on reviewed main | Five tracked migrations: identity, shoot, schema quality, reference seed, reference media |
| [PR #47](https://github.com/amoai-tech/ipix-open/pull/47) / IPI-1518 | Candidate sixth migration for Brand Intelligence; separate from auth and Planner |
| [PR #15](https://github.com/amoai-tech/ipix-open/pull/15) / IPI-1492 | Candidate customer OAuth/MCP implementation, not proof of native hostToken integration |
| [PR #17](https://github.com/amoai-tech/ipix-open/pull/17) / IPI-1493 | Candidate pure planning logic in generic harness; adapt to approved private destination, not a second runtime |
| [PR #48](https://github.com/amoai-tech/ipix-open/pull/48) / IPI-1535 | AI provider restoration/choice candidate; authenticated stream not certified here |
| Prior Dec 9 audit (not independently rerun) | Reported 4/5 hosted migrations, 49 references, 0/16 media, embed disabled, administrative MCP broad grants, AI credit error; verify before acting |

Untracked local working notes are not repository sources or release evidence. Use the tracked [03 database plan](supa/03-Supabase-business-schema-plan.md), [migration manifest](data/migration-manifest.md), [ADR 001](adr/001-migrate-ipix-into-openbot.md), [engineering rules](engineering-rules.md) and [development workflow](development.md) to verify the decisions below.

- Retain the accepted isolated single-customer pilot and dedicated private Planner; keep the generic harness reference-only (ADR 001 and IPI-1489).
- Do not require a token vault or beta Server SDK without a demonstrated integration gap; these are proposed implementation constraints in sections 5–7, not new accepted architecture decisions.
- Historical database counts are not current proof. Reconcile the tracked migration ledger with the actual target under IPI-1532; do not infer hosted state from drafts.
- The task queue/claim prerequisite is retired under the tracked development workflow. Use live Linear and exact GitHub/runtime evidence instead.

## 4. Phase 0 — secure foundation and release parity (P0)

### 0.1 — Restrict administrative tools and restore AI (independent work)

[IPI-1492](https://linear.app/amo100/issue/IPI-1492): inspect native tool grants and actual administrative MCP assignment. Remove broad customer access only with applicable owner approval; named administrator-only access if required. Customer tools must be typed, allowlisted, user-scoped and read-only initially. Do not replace an admin MCP with a service-role proxy.

[IPI-1535](https://linear.app/amo100/issue/IPI-1535): preserve approved shared provider configuration; NVIDIA is opt-in only if the current candidate proves supported native behavior. Test authenticated streaming, tool continuation and Stop. Never print provider keys or change production credentials without approval. Health alone does not prove AI.

**PASS:** customer cannot discover or invoke admin tools; admin access remains intentional; authenticated AI returns a real response. **STOP:** broad SQL/credential access, credit failure or missing owner approval.

### 0.2 — Native OpenBot PostgreSQL and v1.2.14 upgrade

[IPI-1537](https://linear.app/amo100/issue/IPI-1537) owns the existing upgrade; reuse [PR #43](https://github.com/amoai-tech/ipix-open/pull/43) signed runtime-first approach and [upgrade runbook](upstream-automation.md). No new updater.

1. Record running release, actual migration ledger, deployed fork SHA, image digest, volume and native database mode. Distinguish prior upgrade baseline 0206 from expected applied 0226.
2. Verify signed release manifest, compatible source archive and image digest. Official policy accepts v1.2.12 / 0226 and targets 0241; expected 15 migrations if the actual ledger ends at 0226 (7 + 8); derive exact pending list from the signed artifacts. No intermediate deployment needed.
3. Take fresh consistent native PostgreSQL and persistent-state backups; prove restore in an isolated environment. Do not restore over a live database or downgrade over a migrated database. Release policy says rollbackCompatible=false, recovery=restore-backup.
4. Review `OPENBOT_BUG_REPORTS=off` with owner before cutover: v1.2.14 changes where user reports/attachments go. Apply approved configuration only; verify actual behavior. A single Railway container may restart despite upstream rolling-upgrade compatibility; schedule an approved maintenance window if needed.
5. Certify existing sessions, settings, conversations, grants, AI and database separation in staging; obtain exact-head review, CI and separate deployment approval. Confirm actual ledger and runtime health after release.

**Source → use:** [v1.2.14 release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.14) and [release-policy.json](https://github.com/CopilotKit/OpenBot/blob/v1.2.14/release-policy.json) — REFERENCE ONLY: compatibility, privacy and restore policy; destination existing runtime pin/updater under IPI-1537, not this docs PR. [Deployment](https://github.com/CopilotKit/OpenBot/blob/v1.2.14/docs/deployment.md) — operational preflight. **PASS:** exact release/ledger, isolated restore and signed-in regression. **STOP:** incompatible ledger, signature mismatch, no verified backup or unapproved cutover.

### 0.3 — Reconcile business database (parallel; separate approval)

[IPI-1532](https://linear.app/amo100/issue/IPI-1532) is the hosted migration owner; [IPI-1513](https://linear.app/amo100/issue/IPI-1513) owns coordinated business schema. Target project zjaybqqzobhyvknzfrph; never default to legacy. Verify environment assignment before using actual customer data. Read [API/migration rules](../api-and-migrations.md), [local Supabase](local-supabase.md), [03 database plan](supa/03-Supabase-business-schema-plan.md) and [sample data manifest](data/sample-data-manifest.md).

Compare hosted ledger with tracked migrations, schema, grants, policies and types. If reference media migration is pending, dry-run/replay it and verify reviewed 16-link import, repeatability and denial before separate authorized application. Do not edit a merged migration. Do not invent new tables for already implemented functionality. PR #47's sixth migration is a later separately approved release, not a prerequisite to the core shoot journey.

**PASS:** ledger matches authorized candidate; reference access and media ACLs verified; Org A/B denial. **STOP:** target mismatch, pending schema writer conflict, unreviewed seed/media or backup/authorization missing.

## 5. Phase 1 — one login and real customer authority (P0)

[IPI-1504](https://linear.app/amo100/issue/IPI-1504) owns embedded sign-in; [IPI-1505](https://linear.app/amo100/issue/IPI-1505) owns reusable QA actors. Reuse existing Supabase Auth and profile bootstrap; no second identity service or email-only account linking.

```mermaid
sequenceDiagram
    participant U as Producer / host
    participant A as Supabase Auth
    participant E as Trusted adapter
    participant O as OpenBot
    participant D as Supabase business DB
    U->>A: Sign in
    A-->>U: User session
    U->>E: Request embed assertion using user session
    E->>A: Verify identity and session
    E->>D: Check current membership
    alt Authorized
        E-->>U: Short-lived signed embed JWT
        U->>O: Native embedded session exchange
        O->>E: Verify against published JWKS
        O-->>U: Native session cookie
    else Invalid or revoked
        E-->>U: Deny
    end
    Note over O,D: Native session alone is not a Supabase business credential
```

1. Verify the installed native capability on v1.2.12 or selected signed target; inspect existing app auth/provider and adapter extension points. No second customer shell. Select the smallest supported host integration; exact new adapter path only after that inspection in IPI-1504.
2. Verify the Supabase access token against the environment's issuer, signature, expiry and intended audience; use current membership from the database and current session validity for sensitive operations. Do not authorize using user_metadata, browser orgId, email or model output.
3. Issue a signed native assertion with ES256/RS256/EdDSA, kid and web-session typ openbot-embed-session+jwt; required iss, aud, stable sub, verified email, iat, exp (maximum five minutes), unique jti. Publish HTTPS JWKS; rotate keys safely. No keys or assertions in logs/model context.
4. Configure native `configureEmbed({ apiBaseUrl, getAssertion, onSignedOut })` and `/api/auth/embed/session`. Keep getAssertion stable; exact HTTPS origins only; select supported cookie mode for site topology. Test logout, session renewal, replay, revoked membership, key rotation and existing account collision (EMBED_EMAIL_TAKEN). Do not auto-link by email; existing-account migration requires explicit audited linking.
5. Keep the accepted isolated single-customer pilot. Configure local authority only after verifying the installed version's supported settings. Never turn every Supabase owner into an OpenBot administrator. Multi-customer authority intelligence-platform, org claim and first-admin bootstrap are later candidates, not pilot prerequisites; prove entitlement and platform isolation first.
6. Confirm native configuration names in the selected release: OPENBOT_EMBED_ISSUER/JWKS_URL/AUDIENCE/ORIGINS, BETTER_AUTH_SECRET/URL, INITIAL_ADMIN_EMAILS; embedded sign-in is incompatible with single-user mode and ops/external organization authority combinations named by the docs. HostToken key is optional and distinct from session signing. Do not replace existing secrets as part of a docs task.

**Source → use:** [pinned embedded sign-in](https://github.com/CopilotKit/OpenBot/blob/v1.2.14/docs/configuration.md#embedded-sign-in) — ADAPT: native assertion/session flow, configuration and `scripts/check-embed-token.ts`; destination IPI-1504 host integration and trusted adapter, not custom OpenBot auth. Validate token with native checker and real browser replay test (checker does not check jti replay). [Supabase Auth JWTs](https://supabase.com/docs/guides/auth/jwts) — REFERENCE ONLY: identity verification. [Sessions](https://supabase.com/docs/guides/auth/sessions) — REFERENCE ONLY: expiry and session revocation. **PASS:** two real QA identities, correct profile/membership, session and logout behavior; separate tenant contexts tested without admitting unrelated customers into one workspace. **STOP:** identity linking ambiguity, wrong issuer, shared tenant data, unproven token forwarding.

## 6. Phase 2 — authorized business tools (P0/P1)

[IPI-1492](https://linear.app/amo100/issue/IPI-1492) and [IPI-1494](https://linear.app/amo100/issue/IPI-1494). Inspect [PR #15](https://github.com/amoai-tech/ipix-open/pull/15) first: `supabase/functions/mcp/handler.ts`, `oauth-policy.ts`, `tools/fashion.ts`, `tools/whoami.ts`, `app/src/features/ipix-oauth/` and existing MCP QA tests. Reuse where supported; no duplicate MCP server by default.

There are three distinct credentials: Supabase user access token (business actor), OpenBot native session (platform access), and private transport key (service authentication). None substitutes for another. The native hostToken feature exchanges a signed OpenBot assertion at a host-controlled RFC 7523 endpoint for a person-scoped access token for MCP calls. It is not Mastra actor transport; do not wire it directly to Supabase OAuth 2.1's authorization-code/refresh-token endpoint. Existing PR #15 OAuth/consent is a separate candidate. Verify compatible native per-person connection support, consent and actor binding before choosing; do not introduce an external OAuth workaround against the ADR. If a supported route cannot be demonstrated, keep customer data disconnected and record a focused decision with IPI-1504/1492; no generic token vault.

Use the existing stable Supabase client for verified user JWT and scoped reads/RPCs. Evaluate the official Server SDK only if it fills a measured gap; pin exact version/lockfile and isolate it behind existing boundaries if adopted. Current beta/preview status must be rechecked. Do not give Mastra or customer tools a service-role key. Validate current membership for each requested brand and every run/retry; IDs are selectors, not authority. RLS plus explicit grants and narrow RPC checks are mandatory.

**Source → use:** [OpenBot hostToken](https://github.com/CopilotKit/OpenBot/blob/v1.2.14/docs/configuration.md#calling-an-mcp-server-as-the-person) — REFERENCE ONLY: allowed token endpoint, native app capability and grant exchange; verify native per-person invocation. [Supabase OAuth 2.1](https://supabase.com/docs/guides/auth/oauth-server) — ADAPT existing PR #15 OAuth policy only if compatible and approved; verify actor and consent. [Server SDK](https://supabase.com/docs/reference/server/introduction) — optional REFERENCE ONLY, evaluate verified auth/scoped client helpers rather than mandatory dependency. [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) — apply to existing schema and permission tests, not broad grants. **PASS:** real user JWT, whoami, own-brand read, foreign-brand denial and revoked user denial; no admin tool. In isolated QA, pair native user A’s session with user B’s otherwise-valid business credential, including users who share brand membership; reject the first tool call and any resumed call before business access, with no read or write under B. **STOP:** only shared token, raw identity from model or unsupported exchange.

## 7. Phase 3 — native Mastra integration (P1)

[IPI-1493](https://linear.app/amo100/issue/IPI-1493) owns the single private Planner in `services/ipix-planner/`. Read [.claude/skills/mastra/SKILL.md](../../.claude/skills/mastra/SKILL.md) and [managed upgrades](mastra-upgrades.md).

1. COPY+CLEAN/ADAPT pure computation and tests from [PR #17](https://github.com/amoai-tech/ipix-open/pull/17), `agent-mastra/src/mastra/ipix/` (compose-shoot-plan, planning, plan-schema, product-ref, shot-list-from-references). Destination approved private service; keep generic harness unchanged. Legacy modules only as audited source, never live dependency.
2. REFERENCE ONLY native harness `agent-mastra/src/mastra/index.ts` and `shared/harnesses.ts` for agent discovery/transport. Verify actual runtime packages, lockfiles, native discovery, private connectivity and build. No public ingress, no shared generic agent with production credentials.
3. The official v1.2.14 [Mastra framework guide](https://github.com/CopilotKit/OpenBot/blob/v1.2.14/docs/agent-frameworks.md#mastra) documents native Mastra registration and `@ag-ui/mastra` 2.1.0+ trusted run-guidance processor/capability pattern. Use only if installed compatible: `mastraRunGuidanceProcessor`, `withMastraRunGuidanceAuthority`, `registerMastraRunGuidanceCapabilities`; authenticate run and capabilities equally. Older adapters need the documented alternative system-to-developer message handling, not both. Verify role/tool guidance once per run including continuation. [Pinned AG-UI example](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md#per-run-guidance) — ADAPT compatible transport only into the private service; never treat guidance as identity.
4. For the first Planner, pass authorized input (brand, refs and constraints) through the trusted server path. Pure calculation returns validated proposal; no database secret or write tool. Authenticate service ingress and bind run to verified actor/org/brand server-side. If per-user forwarding is needed, design a short-lived audience-bound actor assertion only after native path inspection; verify issuer, signature, expiry and scope, derive resource ownership server-side, fail closed. Do not imply that a Bot key or thread ID carries actor identity.
5. [Mastra middleware](https://mastra.ai/docs/server/middleware) and [request context](https://mastra.ai/docs/server/request-context) — ADAPT request authentication/context only after inspecting installed types; destination private Planner entrypoint and tool boundary. Do not assume context from AG-UI is trusted. Keep optional memory disabled until isolated storage and resource/thread ownership are proven; no production memory writes from QA. Reauthorize retries/continuations.
6. Reuse native OpenBot UI, stream, Stop, reconnect and review. Read [CopilotKit skill](../../.claude/skills/copilotkit/SKILL.md). Do not create a second provider or approval UI unless native components cannot meet the exact business contract.

**PASS:** deterministic planning tests, authorized streaming six-look proposal, guidance exactly once, rejection of invalid actor/run, Stop/resume/retry, memory isolation. **STOP:** missing native transport proof, untrusted context or shared production memory. Deploy private service only after applicable approval and gates.

## 8. Phase 4 — human approval and durable save (P1)

[IPI-1495](https://linear.app/amo100/issue/IPI-1495) and [IPI-1518](https://linear.app/amo100/issue/IPI-1518). Reuse existing native review surface and exact database contract, not a generic approval replacement.

```mermaid
flowchart TD
    A["AI proposes validated draft"] --> B["Trusted server stages revision"]
    B --> C["Producer reviews or edits"]
    C -->|"Edit"| B
    C --> D{"Human decision"}
    D -->|"Reject"| E["Record rejection; no approved write"]
    D -->|"Approve"| F["Verify session, membership, revision and hash"]
    F --> G{"Valid and current?"}
    G -->|"No"| H["Deny; reload or reauthenticate"]
    G -->|"Yes"| I["Atomic idempotent domain action"]
    I --> J[("Supabase approved record")]
    J --> K["Read back durable result"]
    K -->|"Same valid retry"| I
```

For shoot: `stage_shoot_plan_revision` trusted server-only; derive actor from verified session, confirm brand membership, keep privileged staging credential outside agent/model/customer runtime. Existing ACL permits service_role for staging only: this is a narrow trusted backend path, not general RLS access. `decide_shoot_plan_revision` and `save_approved_shoot` use authenticated user identity with exact approved revision/hash and idempotent save. A user JWT alone is not proof of a human action: native recorded approval must bind exact revision and current actor; no approve/reject/save tool exposed for autonomous AI invocation. Verify direct RPC bypass threat and restrict the human path accordingly; do not claim native UI approval alone proves DB integrity.

For Brand Intelligence: PR #47 adds brand_intake_drafts, brand_profile_approvals and brand_scores, with approved truth in brands.ai_profile. Keep the schema-only PR. Stage via trusted backend; approve/reject through human-authenticated exact-draft contract; get snapshot/read approved state through scoped RPCs. Check required evidence/missing claim representation with IPI-1518/1093; never invent claims to satisfy a validator. Fresh exact-head CI/review required; merge does not authorize hosted DDL. Coordinate the sixth migration after reference media and reviewed release gates.

**Source → use:** [03 schema plan](supa/03-Supabase-business-schema-plan.md) section 6; [native approvals](../approvals.md) (REFERENCE ONLY for review, not business authority); [PR #47](https://github.com/amoai-tech/ipix-open/pull/47) candidate database contract. Existing schema/functions/tests are the destination under their owning tasks. **PASS:** reject leaves approved state unchanged; stale/foreign/expired/direct-write denied; concurrent/repeated approval/save yields one canonical result; refresh/restart readback and audit. In isolated QA, commit the exact human-approved revision, drop the response, restart the caller and retry; verify the same durable record is returned, no second record is created, and the approval still matches the actor, revision and hash. **STOP:** model self-approval, stale hash accepted, duplicate writes or missing current membership.

## 9. Phase 5 — real journey and safe release

| Order / priority | Existing task | Acceptance proof |
| --- | --- | --- |
| 0A / P0 | [IPI-1492](https://linear.app/amo100/issue/IPI-1492), [IPI-1535](https://linear.app/amo100/issue/IPI-1535) | Restricted admin tools and real AI |
| 0B / P0 | [IPI-1537](https://linear.app/amo100/issue/IPI-1537), [IPI-1496](https://linear.app/amo100/issue/IPI-1496) | Signed runtime and restore |
| 0C / P0 | [IPI-1532](https://linear.app/amo100/issue/IPI-1532), [IPI-1529](https://linear.app/amo100/issue/IPI-1529) | Business ledger and reference data |
| 1 / P0 | [IPI-1504](https://linear.app/amo100/issue/IPI-1504), [IPI-1505](https://linear.app/amo100/issue/IPI-1505) | Login, mapping and A/B QA |
| 2 / P1 | [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1493](https://linear.app/amo100/issue/IPI-1493) | Real authorized data and private Planner |
| 3 / P1 | [IPI-1495](https://linear.app/amo100/issue/IPI-1495), [IPI-1518](https://linear.app/amo100/issue/IPI-1518) | Exact approval and durable save; independent Brand DNA slice |
| 4 / P1 | [IPI-1497](https://linear.app/amo100/issue/IPI-1497) | Approved private staging pilot |

0A–0C and isolated development can progress independently; preserve formal Linear dependencies, one primary PR per deliverable and coordinated schema ownership. This is a plan, not a task status change. Do not hold local PR #47 review on unrelated deployment work. Do not onboard external customers until all applicable gates pass.

### Pilot acceptance checklist (all runtime proof outstanding in this review)

- [ ] Exact candidate SHA, required CI, reviewed diff, signed deployed release and independent approval recorded.
- [ ] Native PostgreSQL and Supabase target/ledger, backup and restore tested separately; no cross-environment credentials.
- [ ] Real QA login, session renewal/logout/revoke, wrong issuer/replay/expired denial.
- [ ] Org A/B business isolation plus native conversation/files/tools/grants/credentials/memory and realtime access denial using isolated QA topology. Shared multi-customer topology requires separate certification and approval.
- [ ] Real authorized brand/reference read and Cloudinary delivery check.
- [ ] Six-look proposal streams; edit, Stop, error, reconnect and retry behave correctly; no duplicated role/tool guidance.
- [ ] Human reject and approve exact revision; duplicate/concurrent attempts yield one record; stale/foreign rejected; no autonomous approve/save.
- [ ] Durable readback after refresh and restart; audit tied to actual actor and revision.
- [ ] Existing native UI responsive, loading/empty/error states and accessible review; no new UI dependency without need.
- [ ] Approved staged deployment, health/logs and rollback rehearsal; owner approves any production action.

Evidence: use PASS / FAIL / BLOCKED / NOT VERIFIED / N/A with exact command/result, SHA, CI URL, environment, actor-safe screenshot/log and next action. Local replay, fixture tests, green health, merged docs and a PR are distinct from a production journey.

## 10. Official reference index and maintenance

Version-pinned OpenBot sources govern this candidate. Moving documentation is discovery only: [main agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md), [main architecture](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md), [main configuration](https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md). Compare them with the selected release before adopting features. The corresponding pinned sources and intended uses are in phases 0–4 above. For Supabase/Mastra live documentation, match installed versions/exports and lockfiles before implementation; [Supabase changelog](https://supabase.com/changelog.md) is a preflight check, not authority to adopt alpha/beta features.

Read [engineering rules](engineering-rules.md), [development workflow](development.md) and [ADR 001](adr/001-migrate-ipix-into-openbot.md) first. Existing [feature catalog](01-openbot-feature-catalog.md), [roadmap](02-openbot-implementation-roadmap.md) and [business schema plan](supa/03-Supabase-business-schema-plan.md) remain complementary; this integration guide does not replace their contracts. Update this guide only when an accepted architecture decision or verified integration changes, not for every status update. Linear remains the progress tracker.
