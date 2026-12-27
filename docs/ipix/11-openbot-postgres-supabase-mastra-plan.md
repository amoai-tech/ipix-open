# iPix Open — OpenBot, PostgreSQL, Supabase and Mastra integration plan

**Status:** Proposed implementation guide under the accepted [ADR 001](adr/001-migrate-ipix-into-openbot.md); documentation only. Not a production deployment approval.
**Updated:** 2026-12-24 (documentation reconciliation; no deployment approval).
**Owner task:** [IPI-1489](https://linear.app/amo100/issue/IPI-1489). Existing implementation tasks retain their scope, dependencies and acceptance criteria.
**Reviewed source:** [main 716a7bb0](https://github.com/amoai-tech/ipix-open/commit/716a7bb0e099e9e40d417ea6f553ed3879a85f4f); runtime v1.2.22, source baseline v1.2.7. Official release source [73e904ce](https://github.com/CopilotKit/OpenBot/commit/73e904cee35dc2b8fe6c3a24f1500d073848ba38). Deployment and schema observations below are dated prior audit evidence, not independently rerun in this documentation PR.

> Supporting architecture reference. Follow [Plan 20](20-mastra-completion-plan.md) for execution order and gates. ADR 001 and engineering rules remain binding; Option A is the conditionally approved shoot-drafting target under ADR 001 (26 Dec 2026); retain the accepted Mastra Planner runtime until the evidence and security gates pass.

## Current execution summary — 2026-12-24

Source baseline: iPix main `cc8d03c0b`, configured OpenBot v1.3.1. Older release and catalog observations below are historical, not current runtime evidence. IPI-1560 owns the separate v1.3.3 upgrade.

- Proposed under IPI-1561: native TypeScript LangGraph supports general Bots; one private native Mastra runtime supports specialist computation and workflows. OpenBot owns native tool routing, delegation and review. Reuse the same authorized business tools; do not give either engine administrative Supabase MCP or unrestricted database credentials.
- Supabase Auth is the business identity authority. Native OpenBot sessions and platform PostgreSQL remain separate. The managed service token authenticates transport, not a customer. Verify current membership on each business operation and resume.
- MVP membership supports many employees and brands per organization, one organization per user. Native invitation acceptance must be bound to verified Supabase identity and consent before enrollment. No email-only linking or direct browser membership insertion. Unrelated customers remain isolated deployments until separately certified.
- The repository tracks five business migrations. All five were applied to the hosted project by December 24, 2026, and the 16 reference-media links imported, both checked read-only on December 24, 2026. The approval and checks are recorded on IPI-1532, which owns the hosted release.
- First restrict broad administrative tools (IPI-1492) and fix misleading approval values (IPI-1556). Then prove authenticated read, invite/revoke, A/B denial, exact approval and single durable save using IPI-1504/1505/1494/1495/1552/1561. No public onboarding until the isolated pilot passes.

See [database documentation](database/README.md) and [native framework guide](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/agent-frameworks.md). Current upstream documentation is research, not a reason to change pinned dependencies.

## 1. Outcome and decisions

A fashion producer signs in once, selects an authorized brand, asks for a six-look photoshoot, reviews a structured proposal, edits it, approves the exact revision and saves one durable production record. A different customer cannot read or change it. Brand Intelligence follows the same review principle, with its own database contract.

Use native OpenBot/CopilotKit for the application, native PostgreSQL for OpenBot operational records, Supabase Auth/Postgres for fashion identity and business truth, one private native Mastra runtime for agent computation and Cloudinary for media. Keep the existing `config/ipix/` distribution. Reuse native features and the existing schema and tests before adding code. No legacy runtime calls, second customer shell, duplicate Planner, profile synchronization service, Redis or token vault by default.

Retain the isolated single-customer pilot. The owner correction in ADR 001 makes `agent-mastra/` the canonical destination for one private Mastra runtime per environment, hosting Production Planner and other approved agents. `services/ipix-planner/` is migration source and temporary rollback only. Public SaaS is a proposed later phase; the preferred first commercial topology is separate customer deployments after review. A shared multi-customer deployment is **not** approved: separately prove entitlement, native organization boundaries, account mapping and all tenant surfaces before requesting owner approval. A shared OpenBot organization plus Supabase RLS is not sufficient isolation for unrelated customers.

**Current release boundary:** v1.2.22 observations below are historical. The [v1.2.25 pilot candidate](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.25) is subject to certification in [IPI-1549](https://linear.app/amo100/issue/IPI-1549); this PR branch config pins v1.3.1, not proof of a deployed or approved pilot upgrade. IPI-1548 owns upgrade acceptance. Verify exact running digest, bundled adapter and native actor contract against the approved release before activation. [Pinned pilot framework guide](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/agent-frameworks.md) is the pilot reference; older examples below are historical references, not installation instructions.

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
    O --> L["Native TypeScript LangGraph"]
    L -->|"Tool requests via OpenBot"| O
    O -->|"Native AG-UI; private ingress"| M["Private native Mastra"]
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
| Railway | Deployment, private connectivity, persistent volumes | Run OpenBot and the private native Mastra runtime |

Do not point OpenBot `DATABASE_URL` at the business Supabase database; do not copy native platform tables, threads, keys or framework memory into the business schema. No cross-database foreign keys or direct legacy API dependency. Do not assume Intelligence or Mastra memory is interchangeable with durable fashion data. Cloudinary identifiers and delivery access require the same tenant checks as business records; public reference media must be explicitly reviewed.

**Source → use:** [OpenBot v1.2.22 architecture](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/architecture.md) — REFERENCE ONLY: service/storage ownership, gateway and native organization routes; apply to config/ipix and deployment boundaries. [Deployment](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/deployment.md) — REFERENCE ONLY: supported deployment and persistence; verify actual volume/database mode and recovery in IPI-1491/1496. Do not reproduce an upstream development Compose stack as production infrastructure.

### Railway integration — separate v2 project

Use the canonical [Phase 2 deployment and identity guidance](phase-2-upgradeable-architecture.md#step-2--p0-deploy-a-private-managed-mastra-runtime) and its [conditional profile bridge decision](phase-2-upgradeable-architecture.md#step-3--p0-prove-identity-and-data-access-decide-profile-service); do not maintain a second service roster here. Plan a separate Railway v2 project patterned on MDE, with isolated development and production environments, one OpenBot and one private native Mastra service in each. Preserve existing deployments for rollback until separately approved cutover. The trusted host adapter/business tool placement must be proven against the signed image; a third service is conditional, not an assumed requirement. MDE's additional profile API is a reference for native-session-to-business-identity mapping, not an iPix dependency: iPix uses Supabase Auth as its business identity authority.

[IPI-1542](https://linear.app/amo100/issue/IPI-1542) owns the operational Railway inventory, exact deployed revisions, backup schedules, private networking and release evidence; keep environment-specific identifiers and dated observations in restricted operational records, not this guide. IPI-1493 owns Planner implementation and image contents; IPI-1491 owns native OpenBot packaging/deployment, IPI-1514 owns native Mastra compatibility/pins, and IPI-1540 owns signed OpenBot release acceptance. IPI-1542 coordinates private Railway deployment and verification after their applicable gates; IPI-1504/1492 own identity/tool authorization. Reuse the Phase 2 build, health and networking references and sections 5–8 below. Verify the exact compatible artifacts, same-environment private ingress, nonproduction memory, current actor and membership before discovery or runs. Planner inputs are authorized by trusted tools and outputs are proposals only. A public health check, a successful deployment or a shared service token proves neither user authorization nor tenant isolation. Keep production unchanged until applicable approvals and staging evidence pass.

## 3. Current evidence and reconciliation

| Evidence | Status / consequence |
| --- | --- |
| `config/openbot-runtime.json` on reviewed main | v1.2.22; source baseline v1.2.7; migrationFrom 0241, migrationTo 0285; configured pins, not running ledger |
| `supabase/migrations/` on reviewed main | Five tracked migrations: identity, shoot, schema quality, reference seed, reference media |
| [PR #47](https://github.com/amoai-tech/ipix-open/pull/47) / IPI-1518 | Candidate sixth migration for Brand Intelligence; separate from auth and Planner |
| [PR #15](https://github.com/amoai-tech/ipix-open/pull/15) / IPI-1492 | Merge conflict fixed; signed-source guard rejects QA OAuth UI changes inside vendor app; native hostToken integration not proven |
| [PR #17](https://github.com/amoai-tech/ipix-open/pull/17) / IPI-1493 | Corrected compute historically reviewed at `bd4400c4`; pre-merge Dec 16 candidate `6cff1eb0` is historical evidence only. PR #17 merged into main at `469fb14` on Dec 16; live registration and deployment remain unverified |
| [PR #48](https://github.com/amoai-tech/ipix-open/pull/48) / IPI-1535 | AI provider restoration/choice candidate; authenticated stream not certified here |
| Dec 15 deployment audit (prior evidence) | PR #53 merged/deployed at a9257723, OpenBot v1.2.22, native ledger 276 receipts, health/anonymous denial passed. PR #54 merged at 716a7bb0; standalone Core 1.89.0 / CLI 1.43.0, not a production artifact. Signed managed Core 1.82.0 / CLI 1.38.0 are manifest pins, actual bundled AG-UI adapter unverified. |
| Dec 15 staging test (prior evidence) | Chief of Staff → existing Production Assistant native handoff, one completed child run linked to parent, persisted matching tool output. Not private Planner or multi-tenant proof. [IPI-1538](https://linear.app/amo100/issue/IPI-1538). |
| Dec 15 database audit (prior evidence) | 4/5 hosted migrations, 49 text references, media pending, ten tables with RLS and zero anonymous SELECT grants. Three advisor warnings (two grants on same event-trigger function, leaked-password protection); review applicability, not proof of exploit. |
| Open production acceptance | Response completion status preceded full visible text in one test; later readback complete. PR #53 WebKit failed; later PR #54 WebKit passed; cause not certified. Real customer identity, isolation, approved save and recovery remain open. |

Untracked local working notes are not repository sources or release evidence. Use the tracked [03 database plan](database/03-Supabase-business-schema-plan.md), [migration manifest](database/migration-manifest.md), [ADR 001](adr/001-migrate-ipix-into-openbot.md), [engineering rules](engineering-rules.md) and [development workflow](development.md) to verify the decisions below.

- Retain the isolated single-customer pilot and native shared Mastra destination (ADR 001 and IPI-1489).
- Do not require a token vault or beta Server SDK without a demonstrated integration gap; these are proposed implementation constraints in sections 5–7, not new accepted architecture decisions.
- Historical database counts are not current proof. Reconcile the tracked migration ledger with the actual target under IPI-1532; do not infer hosted state from drafts.
- The task queue/claim prerequisite is retired under the tracked development workflow. Use live Linear and exact GitHub/runtime evidence instead.

**Dec 16 source and public verification refresh:** [PR #56](https://github.com/amoai-tech/ipix-open/pull/56) merged at `933ed439`. The existing main-branch verifier passed in [staging](https://github.com/amoai-tech/ipix-open/actions/runs/49739671977) and [production](https://github.com/amoai-tech/ipix-open/actions/runs/49739676046): health, anonymous session and unauthorized access only. PR #15 remains open at `f210d3d1`; PR #17 is merged (Dec 16, 09:37 UTC, merge commit `469fb14`); `6cff1eb0` identifies an earlier candidate, not the current PR status. Five migration files are tracked at the reviewed PR head. The configured vendor image digest is not the deployed fork image digest. Current hosted migration ledger, immutable running image identity and authenticated native actor forwarding remain NOT VERIFIED by this refresh; IPI-1532/1540/1542 retain their respective verification duties.

## 4. Phase 0 — secure foundation and release parity (P0)

### 0.1 — Restrict administrative tools and restore AI (independent work)

[IPI-1492](https://linear.app/amo100/issue/IPI-1492): inspect native tool grants and actual administrative MCP assignment. Remove broad customer access only with applicable owner approval; named administrator-only access if required. Customer tools must be typed, allowlisted, user-scoped and read-only initially. Do not replace an admin MCP with a service-role proxy.

[IPI-1535](https://linear.app/amo100/issue/IPI-1535): preserve approved shared provider configuration; NVIDIA is opt-in only if the current candidate proves supported native behavior. Test authenticated streaming, tool continuation and Stop. Never print provider keys or change production credentials without approval. Health alone does not prove AI.

**PASS:** customer cannot discover or invoke admin tools; admin access remains intentional; authenticated AI returns a real response. **STOP:** broad SQL/credential access, credit failure or missing owner approval.

### 0.2 — Native OpenBot PostgreSQL and signed release acceptance

[IPI-1540](https://linear.app/amo100/issue/IPI-1540) owns v1.2.22 release acceptance; [IPI-1514](https://linear.app/amo100/issue/IPI-1514) owns standalone compatibility. Reuse [PR #53](https://github.com/amoai-tech/ipix-open/pull/53), [PR #54](https://github.com/amoai-tech/ipix-open/pull/54) and [upgrade runbook](upstream-automation.md). No new updater.

1. Verify running release, actual migration ledger, deployed fork SHA, image digest, volume and native database mode. Compare against config/openbot-runtime.json. Do not substitute repository main for deployed identity.
2. Verify signed manifest, source archive and image digest. Use native startup migrations; actual ledger determines pending work. Do not manually edit native tables or replay already applied migrations. Preserve API compatibility.
3. Before an applicable new release, take consistent PostgreSQL and persistent-state backups and prove isolated restore. Existing verified recovery evidence can be reused for acceptance, not as a fresh cutover backup. Current policy is rollbackCompatible=false, recovery=restore-backup. No old-image rollback against migrated data.
4. Mount embedded PostgreSQL at /var/lib/postgresql (parent). Keep database, computer, supervisor and private framework ports inaccessible from the public network. Single-container restarts may cause downtime; verify resource limits, volume headroom and backup policy. Do not scale replicas over independent embedded databases.
5. Stage the exact approved release, verify authentication, grants, existing conversations and runtime tests, obtain independent review and production authorization, then record deployed SHA and internal release. Reuse scripts/verify-ipix-live.sh and existing post-deploy workflow. Source-only docs and standalone harness changes require no deployment if production artifact unchanged.

**Source → use:** [v1.2.22 release](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.22), [pinned deployment guide](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/deployment.md), [Railway health checks](https://docs.railway.com/deployments/healthchecks), [Railway volume backups](https://docs.railway.com/volumes/backups) — REFERENCE ONLY: existing Dockerfile.railway, release pin and CI. **PASS:** signed artifact and ledger, isolated restore, health and signed-in regression. **STOP:** incompatible ledger, signature mismatch, no recovery or unapproved cutover.

### 0.3 — Reconcile business database (parallel; separate approval)

[IPI-1532](https://linear.app/amo100/issue/IPI-1532) is the hosted migration owner; [IPI-1513](https://linear.app/amo100/issue/IPI-1513) owns coordinated business schema. Target project zjaybqqzobhyvknzfrph; never default to legacy. Verify environment assignment before using actual customer data. Read [API/migration rules](../api-and-migrations.md), [local Supabase](local-supabase.md), [03 database plan](database/03-Supabase-business-schema-plan.md) and [sample data manifest](database/sample-data-manifest.md).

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

1. Verify the installed native capability on the v1.2.25 pilot candidate for certification or a separately approved signed target; inspect existing app auth/provider and adapter extension points. No second customer chat shell. Select the smallest supported host integration; exact new adapter path only after that inspection in IPI-1504.
2. Verify the Supabase access token against the environment's issuer, signature, expiry and intended audience; use current membership from the database and current session validity for sensitive operations. Do not authorize using user_metadata, browser orgId, email or model output.
3. Issue a signed native assertion with ES256/RS256/EdDSA, kid and web-session typ openbot-embed-session+jwt; required iss, aud, stable sub, verified email, iat, exp (maximum five minutes), unique jti. Publish HTTPS JWKS; rotate keys safely. No keys or assertions in logs/model context.
4. Configure native `configureEmbed({ apiBaseUrl, getAssertion, onSignedOut })` and `/api/auth/embed/session`. Keep getAssertion stable; exact HTTPS origins only; select supported cookie mode for site topology. Test logout, session renewal, replay, revoked membership, key rotation and existing account collision (EMBED_EMAIL_TAKEN). Do not auto-link by email; existing-account migration requires explicit audited linking.
5. Keep the accepted isolated single-customer pilot. Configure local authority only after verifying the installed version's supported settings. Never turn every Supabase owner into an OpenBot administrator. Multi-customer authority intelligence-platform, org claim and first-admin bootstrap are later candidates, not pilot prerequisites; prove entitlement and platform isolation first.
6. Confirm native configuration names in the selected release: OPENBOT_EMBED_ISSUER/JWKS_URL/AUDIENCE/ORIGINS, BETTER_AUTH_SECRET/URL, INITIAL_ADMIN_EMAILS; embedded sign-in is incompatible with single-user mode and ops/external organization authority combinations named by the docs. HostToken key is optional and distinct from session signing. Do not replace existing secrets as part of a docs task.

**Source → use:** [pinned embedded sign-in](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/configuration.md#embedded-sign-in) — ADAPT: native assertion/session flow, configuration and `scripts/check-embed-token.ts`; destination IPI-1504 host integration and trusted adapter, not custom OpenBot auth. Validate token with native checker and real browser replay test (checker does not check jti replay). [Supabase Auth JWTs](https://supabase.com/docs/guides/auth/jwts) — REFERENCE ONLY: identity verification. [Sessions](https://supabase.com/docs/guides/auth/sessions) — REFERENCE ONLY: expiry and session revocation. **PASS:** two real QA identities, correct profile/membership, session and logout behavior; separate tenant contexts tested without admitting unrelated customers into one workspace. **STOP:** identity linking ambiguity, wrong issuer, shared tenant data, unproven token forwarding.

## 6. Phase 2 — authorized business tools (P0/P1)

[IPI-1492](https://linear.app/amo100/issue/IPI-1492) and [IPI-1494](https://linear.app/amo100/issue/IPI-1494). Inspect [PR #15](https://github.com/amoai-tech/ipix-open/pull/15) first: `supabase/functions/mcp/handler.ts`, `oauth-policy.ts`, `tools/fashion.ts`, `tools/whoami.ts`, `app/src/features/ipix-oauth/` and existing MCP QA tests. Reuse where supported; no duplicate MCP server by default.

There are three distinct credentials: Supabase user access token (business actor), OpenBot native session (platform access), and private transport key (service authentication). None substitutes for another. The native hostToken feature exchanges a signed OpenBot assertion at a host-controlled RFC 7523 endpoint for a person-scoped access token for MCP calls. It is not Mastra actor transport; do not wire it directly to Supabase OAuth 2.1's authorization-code/refresh-token endpoint. Existing PR #15 OAuth/consent is a separate candidate. Verify compatible native per-person connection support, consent and actor binding before choosing; do not introduce an external OAuth workaround against the ADR. If a supported route cannot be demonstrated, keep customer data disconnected and record a focused decision with IPI-1504/1492; no generic token vault.

Use the existing stable Supabase client for verified user JWT and scoped reads/RPCs. Evaluate the official Server SDK only if it fills a measured gap; pin exact version/lockfile and isolate it behind existing boundaries if adopted. Current beta/preview status must be rechecked. Do not give Mastra or customer tools a service-role key. Validate current membership for each requested brand and every run/retry; IDs are selectors, not authority. RLS plus explicit grants and narrow RPC checks are mandatory.

**Source → use:** [OpenBot hostToken](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/configuration.md#calling-an-mcp-server-as-the-person) — REFERENCE ONLY: allowed token endpoint, native app capability and grant exchange; verify native per-person invocation. [Supabase OAuth 2.1](https://supabase.com/docs/guides/auth/oauth-server) — ADAPT existing PR #15 OAuth policy only if compatible and approved; verify actor and consent. [Server SDK](https://supabase.com/docs/reference/server/introduction) — optional REFERENCE ONLY, evaluate verified auth/scoped client helpers rather than mandatory dependency. [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) — apply to existing schema and permission tests, not broad grants. **PASS:** real user JWT, whoami, own-brand read, foreign-brand denial and revoked user denial; no admin tool. In isolated QA, pair native user A’s session with user B’s otherwise-valid business credential, including users who share brand membership; reject the first tool call and any resumed call before business access, with no read or write under B. **STOP:** only shared token, raw identity from model or unsupported exchange.

**Actor forwarding acceptance:** trace a real signed-in QA user through native OpenBot, delegated Bot, private Planner and business reader. Bind the verified actor, organization, permitted brand and run at the trusted boundary; recheck current membership on continuation and retry. Test missing, expired, wrong-audience and mismatched actor credentials, including two users in the same organization. Deny before data access. A successful native login, service handshake or synthetic run is not this proof.

## 7. Phase 3 — native Mastra integration (P1)

[IPI-1493](https://linear.app/amo100/issue/IPI-1493) owns Planner computation; IPI-1552 owns migration into the native `agent-mastra/` registry. Read [.claude/skills/mastra/SKILL.md](../../.claude/skills/mastra/SKILL.md) and [managed upgrades](mastra-upgrades.md).

1. Reuse [PR #17](https://github.com/amoai-tech/ipix-open/pull/17) and its [Planner compute reference](13-planner-core.md), now under `services/ipix-planner/src/` (compose-shoot-plan, planning, plan-schema, product-ref, shot-list-from-references). COPY+CLEAN merged via PR #17 at `469fb14`; live registration and deployment are separate, unverified gates; do not repeat or create another Planner. Preserve native transport and upstream examples; extend only the approved registry and iPix modules. Legacy modules only as audited source, never live dependency.
2. ADAPT native registry `agent-mastra/src/mastra/index.ts`; REFERENCE ONLY `shared/harnesses.ts` for agent discovery/transport. Verify actual runtime packages, lockfiles, native discovery, private connectivity and build. No public ingress, no shared generic agent with production credentials.
3. The pinned v1.2.22 [Mastra framework guide](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/agent-frameworks.md#mastra) documents native Mastra registration and `@ag-ui/mastra` 2.1.0+ trusted run-guidance processor/capability pattern. Use only if installed compatible: `mastraRunGuidanceProcessor`, `withMastraRunGuidanceAuthority`, `registerMastraRunGuidanceCapabilities`; authenticate run and capabilities equally. Older adapters need the documented alternative system-to-developer message handling, not both. Verify role/tool guidance exactly once per AG-UI run, including each new continuation run; verify it remains available across model steps within that run without duplicate injection. [Pinned AG-UI example](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md#per-run-guidance) — ADAPT compatible transport only into the private service; never treat guidance as identity.
4. For the first Planner, pass authorized input (brand, refs and constraints) through the trusted server path. Pure calculation returns validated proposal; no database secret or write tool. Authenticate service ingress and bind run to verified actor/org/brand server-side. If per-user forwarding is needed, design a short-lived audience-bound actor assertion only after native path inspection; verify issuer, signature, expiry and scope, derive resource ownership server-side, fail closed. Do not imply that a Bot key or thread ID carries actor identity.
5. [Mastra middleware](https://mastra.ai/docs/server/middleware) and [request context](https://mastra.ai/docs/server/request-context) — ADAPT request authentication/context only after inspecting installed types; destination private Planner entrypoint and tool boundary. Do not assume context from AG-UI is trusted. Keep optional memory disabled until isolated storage and resource/thread ownership are proven; no production memory writes from QA. Reauthorize retries/continuations.
6. Reuse native OpenBot UI, stream, Stop, reconnect and review. Read [CopilotKit skill](../../.claude/skills/copilotkit/SKILL.md). Do not create a second provider or approval UI unless native components cannot meet the exact business contract.

**PASS:** deterministic planning tests, authorized streaming six-look proposal, guidance exactly once, rejection of invalid actor/run, Stop/resume/retry, memory isolation. **STOP:** missing native transport proof, untrusted context or shared production memory. Deploy private service only after applicable approval and gates.

**Shared-runtime gate (IPI-1552 / IPI-1504 / IPI-1492):** build and sign the extended image and pin its immutable digest per ADR 001. Use the managed transport token for service authentication only. Scope each agent's tool grants and runtime context; keep credentials outside model context and disable unnecessary shell/browser access. Prove that agent A cannot invoke agent B's ungranted tools, retrieve its memory or credentials, or cross an actor/organization boundary on delegation, retry or resume. If native signed actor forwarding is unsupported, keep Planner disabled; do not add a duplicate profile service or guidance receiver as a workaround.

## 8. Phase 4 — human approval and durable save (P1)

[IPI-1495](https://linear.app/amo100/issue/IPI-1495) and [IPI-1518](https://linear.app/amo100/issue/IPI-1518). Reuse existing native review surface and exact database contract, not a generic approval replacement. IPI-1551 owns replay and concurrency acceptance: bind approval to actor, organization, resource and exact revision; recheck current membership and atomically consume approval with an idempotent save. Test stale, revoked, foreign, rejected and concurrent duplicate requests. No activation before this gate passes.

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
    K -->|"Retry with original request identity"| F
    F -->|"Authorized exact committed replay"| K
```

For shoot: `stage_shoot_plan_revision` trusted server-only; derive actor from verified session, confirm brand membership, keep privileged staging credential outside agent/model/customer runtime. Existing ACL permits service_role for staging only: this is a narrow trusted backend path, not general RLS access. `decide_shoot_plan_revision` binds decision replay to the deciding actor, idempotency key and request hash. `save_approved_shoot` requires a current authenticated session and brand owner/editor membership, verifies the stored approval plan hash and approved status, and returns an existing shoot keyed by `approval_id`. The save RPC does not yet bind replay to the original saving actor or a request idempotency key. Both actor-bound replay and request-key binding for the save path are required work under IPI-1495, not existing guarantees. A user JWT alone is not proof of a human action: native recorded approval must bind exact revision and current actor; no approve/reject/save tool exposed for autonomous AI invocation. Verify direct RPC bypass threat and restrict the human path accordingly; do not claim native UI approval alone proves DB integrity.

**Execution boundary:** Mastra approval/suspension and CopilotKit review are orchestration, not authorization. Direct tool, HTTP, MCP, RPC and resume paths must not bypass the same server-side human-decision and exact-revision checks. A model-supplied approval flag is never sufficient. Where native suspension is used, persist isolated snapshots and test restart/recovery with the installed adapter; snapshots are not business approval records. Recovery may repeat a tool execution, so bind an idempotency key to the actor, tenant, action and exact revision/hash, enforce uniqueness atomically with the canonical write, and reject mismatched reuse. Return the existing result only after current authorization. See [Mastra human-in-the-loop](https://mastra.ai/docs/agents/human-in-the-loop) and [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys); current docs are reference only until installed-version compatibility is verified.

For Brand Intelligence: PR #47 adds brand_intake_drafts, brand_profile_approvals and brand_scores, with approved truth in brands.ai_profile. Keep the schema-only PR. Stage via trusted backend; approve/reject through human-authenticated exact-draft contract; get snapshot/read approved state through scoped RPCs. Check required evidence/missing claim representation with IPI-1518/1093; never invent claims to satisfy a validator. Fresh exact-head CI/review required; merge does not authorize hosted DDL. Coordinate the sixth migration after reference media and reviewed release gates.

**Source → use:** [03 schema plan](database/03-Supabase-business-schema-plan.md) section 6; [native approvals](../approvals.md) (REFERENCE ONLY for review, not business authority); [PR #47](https://github.com/amoai-tech/ipix-open/pull/47) candidate database contract. Existing schema/functions/tests are the destination under their owning tasks. **PASS:** reject leaves approved state unchanged; stale/foreign/expired/direct-write denied; concurrent/repeated approval/save yields one canonical result; refresh/restart readback and audit. In isolated QA, commit the exact human-approved revision, drop the response, restart the caller and retry; verify the same durable record is returned, no second record is created, and the approval still matches the actor, revision and hash. Reauthenticate and check current membership and exact request binding before any replay; only then return a matching committed result before applying latest-revision validation to a new write. Deny revoked, foreign or mismatched replay without disclosing the stored result. **STOP:** model self-approval, stale hash accepted, duplicate writes or missing current membership.

## 9. Phase 5 — real journey and safe release

| Order / priority | Existing task | Acceptance proof |
| --- | --- | --- |
| 0A / P0 | [IPI-1492](https://linear.app/amo100/issue/IPI-1492), [IPI-1535](https://linear.app/amo100/issue/IPI-1535) | Restricted admin tools and real AI |
| 0B / P0 | [IPI-1540](https://linear.app/amo100/issue/IPI-1540), [IPI-1496](https://linear.app/amo100/issue/IPI-1496) | Signed runtime and restore |
| 0C / P0 | [IPI-1532](https://linear.app/amo100/issue/IPI-1532), [IPI-1529](https://linear.app/amo100/issue/IPI-1529) | Business ledger and reference data |
| 1 / P0 | [IPI-1504](https://linear.app/amo100/issue/IPI-1504), [IPI-1505](https://linear.app/amo100/issue/IPI-1505) | Login, mapping and A/B QA |
| 2 / P1 | [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1493](https://linear.app/amo100/issue/IPI-1493) | Real authorized data and private Planner |
| 3 / P1 | [IPI-1495](https://linear.app/amo100/issue/IPI-1495), [IPI-1518](https://linear.app/amo100/issue/IPI-1518) | Exact approval and durable save; independent Brand DNA slice |
| 4 / P1 | [IPI-1497](https://linear.app/amo100/issue/IPI-1497) | Approved private staging pilot |

0A–0C and isolated development can progress independently; preserve formal Linear dependencies, one primary PR per deliverable and coordinated schema ownership. This is a plan, not a task status change. Do not hold local PR #47 review on unrelated deployment work. Do not onboard external customers until all applicable gates pass.

### Pilot acceptance checklist (full customer journey remains outstanding)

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

Platform isolation tests must cover native chat history, files, browser/computer sessions, credentials, delegated runs and memory independently of Supabase RLS. Test both allowed access and denied cross-user/tenant access, including reconnect and restart. Keep the approved isolated pilot; shared tenancy remains a separate approval.

Evidence: use PASS / FAIL / BLOCKED / NOT VERIFIED / N/A with exact command/result, SHA, CI URL, environment, actor-safe screenshot/log and next action. Local replay, fixture tests, green health, merged docs and a PR are distinct from a production journey.

## 10. Official reference index and maintenance

Version-pinned OpenBot sources govern this candidate. Moving documentation is discovery only: [main agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md), [main architecture](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md), [main configuration](https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md). Compare them with the selected release before adopting features. The corresponding pinned sources and intended uses are in phases 0–4 above. Main docs are discovery only, including [deployment](https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md). Context7 returned current Mastra documentation, not indexed 1.89.0; its OpenBot result was an unrelated project and was discarded. Verify installed exports and signed source before using any example. For Supabase/Mastra live documentation, match installed versions/exports and lockfiles before implementation; [Supabase changelog](https://supabase.com/changelog.md) is a preflight check, not authority to adopt alpha/beta features.

Read [engineering rules](engineering-rules.md), [development workflow](development.md) and [ADR 001](adr/001-migrate-ipix-into-openbot.md) first. Existing [feature catalog](01-openbot-feature-catalog.md), [roadmap](02-openbot-implementation-roadmap.md) and [business schema plan](database/03-Supabase-business-schema-plan.md) remain complementary; this integration guide does not replace their contracts. Update this guide only when an accepted architecture decision or verified integration changes, not for every status update. Linear remains the progress tracker. Report task completion separately from measured acceptance: passed applicable tests / executed applicable tests, with blocked and unexecuted tests explicitly listed. Do not treat merged documentation, task counts or public smoke results as production readiness. This architecture guide retains document number 11; reconcile the separate Chief of Staff plan numbering and index in PR #55 before merging that plan.

## 11. Native features: practical fashion product design

The existing [feature catalog](01-openbot-feature-catalog.md) and [roadmap](02-openbot-implementation-roadmap.md) own the broader feature inventory. This section translates the pinned v1.2.22 native capabilities into a concrete product journey. Availability in upstream documentation is not proof of enabled or entitled iPix behavior.

| Phase | Native feature | Fashion use case | Reuse / limit |
| --- | --- | --- | --- |
| Core | Home, channels, conversations | Ask iPix to plan a collection in one thread | Existing native conversation, not another chat |
| Core | Bot setup and handoffs | Chief of Staff calls Brand Knowledge then Production Planner | Directional grants, bounded calls |
| Core | Tenant package and knowledge | Approved brand guidelines, photography skills | config/ipix; versioned skills, authorized sources |
| Core | Apps / MCP | Read authorized brand facts and approved references | Narrow schemas, per-person access, no admin MCP |
| Core | Native components, gallery, canvas | Review shots, 12 requested assets and budget | Validate structured data; render proposals, not records |
| Core | Approvals, activity, Stop | Creative director approves exact revision; recover stopped work | Native review plus domain RPC; verify replay |
| MVP | Artifacts | Editable creative brief and production schedule | Native artifact drafts; approved version linked to domain record |
| MVP | Routines | Weekly seasonal trend research with sources | Read-only first; verified owner, quota, time zone and failure state |
| MVP | Linked apps | Authorized Drive documents and Shopify product facts | Least privilege; no auto-publish or purchase |
| Advanced | Temporary subagents / helpers | Compare independent research sources | Only when useful; no fan-out for deterministic calculations |
| Advanced | Governed browser/computer | Research public editorial references | Isolated computer and explicit policy; untrusted web content |
| Advanced | Analytics, publishing | Compare campaign performance and propose publishing | Provider truth, human approval; defer automatic writes |
| Deferred | Automatic Learning | Optional personalization | Disabled in current pilot; entitlement, consent and retention review first |

Source: [pinned architecture](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/architecture.md), [pinned configuration](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/configuration.md), [release v1.2.22](https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.22). REFERENCE ONLY for native capabilities; prove access and behavior in owning tasks.

### One main Bot; specialists and temporary helpers are different

[IPI-1541](https://linear.app/amo100/issue/IPI-1541) owns canonical Chief of Staff routing. Current config/ipix/agents.yaml seeds Production Assistant and Brand Knowledge; the existing runtime Chief of Staff is not an explicit seed in that file. Audit stable Bot IDs and the two similarly named production assistants before consolidation. Never delete existing conversations or reset a seed to rename it.

| Role | Responsibility | Tool boundary / real-world output |
| --- | --- | --- |
| Chief of Staff (proposed customer label Ask iPix) | Main conversation, route and combine | Direct response for simple requests; delegate necessary work; no autonomous approvals |
| Brand Knowledge | Permanent specialist | Read authorized brand DNA and guidelines, return sources and gaps |
| Production Planner | Permanent specialist, private Mastra | Compute shot list, budget and missing inputs; no write credentials |
| Intelligence | MVP specialist | Public/authorized research, sourced trends |
| Campaign Planner | MVP specialist | Creative strategy and brief using approved brand facts |
| Assets, Commerce, Publishing, Analytics | Later roles or tools | Provider-scoped actions and records, explicit approvals where consequential |

Use native Bot handoffs for permanent specialists. Temporary helpers are short-lived execution units, not additional customer-facing Bots or durable business owners. Prefer a deterministic tool for budget arithmetic and schema validation. Do not add Mastra supervisor orchestration alongside Chief of Staff for the same routing responsibility.

Pinned configuration documents BOT_HANDOFF_MAX_DEPTH default 1 and BOT_HANDOFF_MAX_PER_RUN default 3; administrator-managed directional grants in Bots → Setup → Bots it can ask. Start with those limits, verify effective deployment settings and test refusal. It separately documents BOT_SUBAGENTS_AT_ONCE (10), BOT_SUBAGENTS_PER_ANSWER (100), BOT_HELPERS_PER_TASK (6). These are upstream defaults, not confirmed iPix values or cost guarantees; propose lower concurrency/total counts for bounded pilot work, or disable unused helpers. Native runaway detection is not a guaranteed wall-clock or monetary cap: add measured request-level time/cost safeguards only at supported boundaries. Check actual supported model policy, Stop propagation and trace-linked outcomes before changing settings. No reverse handoffs for core roles.

```mermaid
flowchart TD
    U[Customer request] --> C[Chief of Staff]
    C --> Q{Need specialist?}
    Q -->|Brand only or combined| B[Brand Knowledge]
    Q -->|Shoot only| P[Private Production Planner]
    Q -->|Simple answer| R[Consolidated response]
    B --> J[Chief of Staff receives authorized facts]
    J -->|Combined request| P
    J -->|Brand only| R
    P -->|Validated proposal| R
    R --> H[Human review]
    H -->|Approved exact revision| S[Authorized business save]
    H -->|Rejected| N[No canonical write]
```

Acceptance: direct simple answer, brand-only handoff, shoot-only handoff, dependent brand-then-shoot, denied target, cycle/limit denial, partial specialist failure, Stop and retry; prove child runs and tool results, not model prose. Reuse the already verified staging direct handoff instead of repeating it. Only repeat with real private Planner once identity and isolation gates pass.

### Frontend and backend ownership

| Surface | Native reuse destination | Customer experience / proof |
| --- | --- | --- |
| Chat and reconnect | app/src/lib/copilot/provider.tsx, CopilotProvider, relative /api/copilotkit | One conversation, streaming and history restored |
| Generic cards and forms | app/src/lib/copilot/a2ui.ts, OPENBOT_UI / standardUI | Shot-list rows, cost totals, missing-input questions |
| Gallery | app/src/lib/copilot/gallery-registry.ts and gallery-tools.tsx | Authorized images, loading and access denied |
| Handoff rendering | app/src/lib/copilot/handoff-tool.tsx | See specialist working and completed outcome |
| Review | app/src/lib/copilot/approval-tools.tsx, InlineApproval (computer review reference only) | Exact business revision visible; separate trusted business authorization |
| Configuration screens | Native routes, tokens, PageShell and existing generated API client | Responsive keyboard-accessible light/dark interface |
| Backend platform | Signed OpenBot Hono API and native PostgreSQL | Authenticated workspace, policies, audit and queue |
| Private business execution | agent-mastra/src/mastra/; existing scoped MCP / RPC contracts | Schema-valid proposals and canonical approved record |

Paths are reference candidates from the tracked skills and must be checked against the signed release frontend before edits; do not assume checkout source baseline equals deployed code. Use native components/canvas and artifact surfaces first. If the required editable review is unsupported, document the gap and obtain approval for a supported extension or source-build approach; do not bypass the signed-source guard. Follow [app guidelines](../app-guidelines.md), [design system](../design-system.md), [CopilotKit skill](../../.claude/skills/copilotkit/SKILL.md) and [API compatibility](../api-and-migrations.md). Preserve pending/empty/partial/error states, focus, mobile usability and native auth. For native AG-UI event semantics use https://docs.ag-ui.com/; current CopilotKit research https://docs.copilotkit.ai/mastra/human-in-the-loop/index is reference only until installed exports and native review contract are proven.

### User journeys and workflows

| Journey | Input → specialist / tool → output → human action | Durable result |
| --- | --- | --- |
| Brand onboarding | Authorized owner selects brand → Brand Knowledge reads supplied evidence → missing facts and brand proposal → review | Approved brand profile; IPI-1518 contract |
| Core shoot | Six denim looks, requested 12 assets, USD 5,000 ceiling → Brand Knowledge then Planner → validated budget and sourced shots → edit/approve | One canonical shoot via existing exact-revision RPC |
| Campaign | Approved brand facts + collection brief → Intelligence / Campaign Planner → sourced creative direction → review | Approved campaign brief, schema only after approved scope |
| Asset preparation | Approved shoot → authorized Cloudinary references → select image versions and delivery transforms | Asset identifiers linked to approved records |
| Publishing | Approved campaign and channel → draft calendar → human reviews exact destination/content/time | Provider receipt after approved execution; no autonomous publish |
| Analytics | Authorized provider metrics → deterministic aggregations → sourced performance recommendations | Reporting snapshot if required; no fabricated conversions |

Core example: synthetic fixture previously returned 12 assets, USD 4,230 estimate and five sourced shots for six named looks; sixth look still needs input. This is regression evidence, not a live quote or complete plan. Missing coverage and unconfirmed fields block approval-ready status. The UI shows source, assumptions, currency and gaps; a user edit creates a new review revision, not an implicit save.

Use Mastra agents for flexible reasoning; typed tools for pure validated computations; a workflow only for deterministic multi-step dependencies or durable suspend/resume when the native path needs it. Do not create a workflow per simple read or a second scheduler. If Mastra persistence is required, isolate it in a dedicated restricted database/schema and verify version-specific storage ownership, resume lease behavior and resource/thread binding. Native OpenBot conversation/Intelligence is not automatically Mastra memory. References: https://mastra.ai/docs/workflows/overview, https://mastra.ai/docs/workflows/suspend-and-resume, https://mastra.ai/docs/storage, https://mastra.ai/docs/server/request-context. ADAPT compatible APIs only after inspecting exact installed types; Context7 current docs are not proof of Core 1.89.0 support.

## 12. Proposed public multi-tenant SaaS rollout (separate approval)

The accepted ADR is a private single-customer pilot. This proposal does not amend it or authorize provisioning, new public routes, billing or customer-data access.

| Option | Benefits | Limitations / gate |
| --- | --- | --- |
| Current Railway single container | Smallest existing setup | One trusted team, shared computer; no unrelated customers |
| Isolated customer deployment (recommended first beta) | Same signed distribution, separate platform state, credentials, browser, network | Cost per customer; prove deployment-wide separation, routing and operational lifecycle |
| Shared OpenBot with official isolated supervisor topology | Potentially better scale and utilization | Native organization authority, platform entitlement, isolated computers and all tenant surfaces need separate certification |
| Custom platform replacement | Maximum control | Duplicates working infrastructure; reject unless native gap proven |

```mermaid
flowchart TD
    U[Public customer portal - proposed] --> A[Verified Supabase Auth and membership]
    A --> R[Trusted workspace routing and provisioning]
    R --> OA[Brand A isolated OpenBot]
    R --> OB[Brand B isolated OpenBot]
    OA --> PA[(A native PostgreSQL)]
    OB --> PB[(B native PostgreSQL)]
    OA --> MA[A private Planner - proposal only]
    OB --> MB[B private Planner - proposal only]
    OA --> TA[A trusted business tools]
    OB --> TB[B trusted business tools]
    TA -->|Authorized input| MA
    TB -->|Authorized input| MB
    TA -->|Verified actor and RLS| D[(Supabase business DB)]
    TB -->|Verified actor and RLS| D
    TA -->|Authorized media| C[Cloudinary]
    TB -->|Authorized media| C
    MA -->|Proposal only| OA
    MB -->|Proposal only| OB
```

Per-customer isolation means a separately verified deployment/network, native database/volume, unique deployment identity, Intelligence scope, cookie origin, credentials, browser/files/artifacts and agent memory. Separate Railway environments alone are not proof; check public routing, private egress, cross-environment references and no shared privileged credentials. Use separate projects if the required boundary cannot be demonstrated in environments. A shared Supabase business project is acceptable only with verified membership, RLS and actor-scoped tools; stronger dedicated database isolation may be chosen for enterprise needs. Agents share one native runtime within each isolated deployment; sharing across unrelated customer deployments is not approved.

Public onboarding proposal: after private pilot acceptance and commercial/entitlement review, use a minimal host portal for signup, verified organization membership and supported native embedded sign-in. Do not build a second chat shell. The trusted provisioner derives tenant mapping from server records, not a URL or browser organization ID; idempotently creates the approved isolated workspace, verifies health and identity, then marks it ready. Failures keep the tenant unavailable and support safe retry. Use scoped provisioning credentials outside agents. Billing is a separate approved task: verified provider webhook, current subscription, quotas and reconciliation; never let a model create charges or grant entitlements. Define invite/revoke, export, retention, offboarding and recovery policies before public signup. No automated deletion without explicit authorized process.

Shared deployment alternative: pinned configuration documents local authority as one organization and intelligence-platform as a distinct authority requiring platform credentials. Confirm licensing, tenant provisioning/admin semantics, native supervisor/Helm and network boundaries with vendor before adopting. Do not confuse a per-person computer with organization membership proof. Kubernetes is optional, not a first-pilot dependency. Disable unused browser/shell capabilities for business agents; deny untrusted tool inputs, external prompt injection, and access to secrets or database network. Keep Learning off until approved. Official sources: https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/deployment.md and https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/architecture.md; https://docs.railway.com/networking/private-networking/how-it-works. REFERENCE ONLY; no new infrastructure in this PR.

## 13. Release and operating best practices

| Release path | Reuse | PASS / STOP |
| --- | --- | --- |
| OpenBot | Signed release manifest, Dockerfile.railway, config/ipix, existing updater | Staging exact artifact, native ledger, backup/restore, auth and health; STOP mismatched signature or recovery |
| Mastra | Existing Renovate/model-lock CI; signed extended native Mastra artifact | Frozen installs, actual AG-UI adapter, native auth/guidance, memory isolation; STOP untrusted context |
| Supabase | Versioned migrations, existing schema tests, single migration owner | Compare hosted ledger; local/staging replay, pgTAP allow/deny, fresh recovery and explicit approval; STOP target mismatch |
| Media | Existing Cloudinary ACL and reference release | Rights, version and authorized delivery; STOP unknown access |
| Docs/test-only | Focused static checks and review | No deployment if runtime artifact unchanged |

Prefer staging-first, approved exact commit, path-aware release selection and existing post-deploy verification; extend existing workflow instead of a second pipeline. Verify GitHub/Railway source settings and effective deployment SHA, not a stale source field. Separate readiness/health from continuous monitoring. Capture trace/run/parent-child IDs in restricted logs, model/latency/token usage, denied actions and recovery outcome without raw prompts, customer data or credentials. Use provider and Railway dashboards, native activity and observability before adding infrastructure. Establish measurable baseline and alert thresholds after real load tests; no invented SLA. PostgreSQL pools, TLS verification, least-privileged roles, connection limits, disk headroom and restore exercises apply to each store separately. Use native PostgreSQL migrations only for OpenBot, Supabase reviewed migrations for business schemas; do not copy platform tables into Supabase. No public database/admin MCP ports.

Read https://supabase.com/docs/guides/security/production-checklist, https://supabase.com/docs/guides/deployment/going-into-prod, https://supabase.com/docs/guides/database/postgres/testing-row-level-security, https://supabase.com/docs/guides/deployment/database-migrations and https://supabase.com/changelog.md. Use explicit grants in addition to RLS, current membership checks for updates and replay, least-privileged RPCs, narrow search_path for necessary privileged functions, verified session/issuer/audience and security-invoker views where appropriate. No service-role key in browser or agent. Review the existing event-trigger advisor warnings before any grant change, and password protection applicability. Dec 11 Realtime Replay and Dec 14 unchanged Edge Function deployment improvements are research candidates, not reasons to replace AG-UI history or existing release automation.

### PostgreSQL operating playbook (P0 baseline, P1 tuning)

The three stores serve different purposes. Apply each control to the actual owner, not to a convenient shared database. No configuration changes are authorized by this guide.

| Store / workload | Reuse and safe default | Evidence and STOP condition |
| --- | --- | --- |
| Native OpenBot PostgreSQL | Keep the native persistent volume and migration owner; use the version's native request/system pools and request limits | Measure active/idle connections, disk growth, backup/restore and startup ledger; STOP if the volume or connection budget is insufficient |
| Supabase business API | Existing user-JWT client and scoped RPCs; explicit grants plus RLS on exposed tables; current membership checked on reads, writes and retries | Inspect actual grants, policies, foreign keys and execution roles; prove own-tenant allow and foreign-tenant deny; STOP on a bypass role or missing policy |
| Private Mastra state (only if required) | Separate restricted persistence, version-compatible storage adapter; no business DB credential in the Planner | Restart suspended run, revalidate actor at resume, verify no cross-thread reads; STOP if state leaks or a snapshot can authorize a write |
| Persistent direct SQL service, if approved | Bounded pool with TLS certificate verification; direct/session pooling if needed; restricted non-bypass role and verified actor binding as below | Verify driver, certificate chain, connection ceiling and A/B reuse; STOP on bypass privilege or actor leakage |
| Short-lived SQL workload, if needed | Supavisor transaction pool only with compatible driver/query semantics; no incompatible prepared statements or session-dependent LISTEN/locks; same restricted role and actor binding | Test real driver, interleaved actor reuse and concurrent failure recovery; STOP on bypass privilege, actor leakage or unsupported semantics |

**Both business SQL pool options must preserve section 6.** Prefer the existing user-JWT Data API and scoped RPCs. If an approved trusted backend genuinely needs direct SQL, use a least-privileged login/effective role that cannot bypass RLS (not superuser, BYPASSRLS, service_role, table owner with bypass, or a role that can assume such privileges). A pooled login alone does not convey the user. For each transaction, derive actor claims and the permitted role from the verified server-side identity, set only transaction-local claims/role using the installed PostgreSQL/Supabase contract, and recheck current membership; never use model or client-supplied identity. Alternatively grant only explicitly actor-checked RPCs with independently validated actor binding and current membership, not arbitrary table access. Roll back on failure and verify context resets across reuse. Negative-test missing/mismatched/revoked actor and interleaved A/B requests including after error/retry. STOP if any role can bypass the intended policy, actor context can persist, or RPC access relies on caller-supplied identity without verification.

**Version matters.** The pinned v1.2.22 configuration documents request/system pool defaults of 10 and 4, with two additional connections per server (16 per server in the documented steady-state model). These are not observed iPix settings. Newer upstream main describes different pool defaults and an additional lock-pool/rolling-upgrade formula; do not transplant them to the signed release. Measure effective connections and reserve headroom for startup, old/new overlap where supported, backup and administration. For a single embedded instance, do not introduce an external pooler just to meet a hypothetical scale target. Keep native request limits enabled; measure real workloads before tuning.

**Database access and performance checklist:** In the existing schema task, inspect composite tenant/resource foreign keys, membership and foreign-key indexes, scoped queries and grants. Benchmark realistic filtered reads with EXPLAIN in a safe staging copy; monitor slow queries, lock waits, idle transactions, connection exhaustion and storage growth. Add indexes only for verified query patterns. Keep approval transactions short and use a unique idempotency constraint with atomic commit; do not hold database locks across model, human or provider waits. Prefer cursor pagination for large galleries only when needed. Test invoker views, narrowly granted RPCs and both USING/WITH CHECK where applicable. Do not add pgvector, Realtime, queues, a new migration or a second pool without a demonstrated consumer.

**Fresh read-only observation (2026-12-15):** Supabase MCP list_tables on the target public schema returned profiles, org_members, organizations and brands, all reporting RLS enabled. This is a four-table public-schema check, not a full schema, grant, policy, ledger or tenant-isolation audit. The earlier broader audit remains historical; IPI-1532 owns reconciliation.

**Sources → use:** [pinned OpenBot configuration](https://github.com/CopilotKit/OpenBot/blob/73e904cee35dc2b8fe6c3a24f1500d073848ba38/docs/configuration.md) — REFERENCE ONLY, actual deployed pool settings and native limits under IPI-1491/1540; [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres) and [pooling limits](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits) — ADAPT only if a direct SQL client is actually required; [RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security) and [RLS tests](https://supabase.com/docs/guides/database/postgres/testing-row-level-security) — ADAPT to actual schema/RPCs and existing tests in IPI-1494/1495/1532; [PostgreSQL EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html) — REFERENCE ONLY for measured staging optimization.

### Workflow acceptance matrix — test the customer outcome, not the chat answer

All rows are proposed tests. Use existing QA actors, native activity, browser tests and domain readback; do not add another test harness or claim production proof from fixtures.

| Phase / journey | Native UI and agent path | Business acceptance / negative test | Existing owner |
| --- | --- | --- | --- |
| Core: sign in and ask about brand | Native embed → Chief of Staff → Brand Knowledge; typed read | Authorized brand facts and sources; wrong org, revoked member and direct tool calls denied | IPI-1504 / 1492 / 1494 |
| Core: six-look shoot | Native handoff → private Planner → editable breakdown, shot list and missing-input form | User edits budget, approves exact revision; one persisted shoot; reject, stale draft and double-click cannot create another record | IPI-1493 / 1508 / 1495 |
| Core: reconnect and stop | Native chat/activity and existing recovery path | Stream completion agrees with durable readback; refresh/restart preserves authorized review; Stop and retry do not duplicate effects | IPI-1496 / 1538 |
| MVP: campaign and creative brief | Native artifact/canvas; Campaign Planner uses approved brand context | One approved brief can reference several shoots; changing source revision requires review; schema and roles first | Future approved campaign work |
| MVP: asset review | Native gallery and typed media tool | Only authorized image versions displayed; expired/foreign delivery denied; human approval before promotion | Existing media work / future asset review |
| Advanced: publishing / commerce | Native proposal card → scoped provider tool after human review | Exact channel/account/content/time or product selection; provider receipt verified; replay cannot double-publish or charge | Future approved provider work |
| Advanced: analytics and trends | Native read-only routine / report, sourced metrics | Date range, currency and attribution explicit; missing data shown rather than invented; scheduled report never publishes or spends | Future approved intelligence work |

Use [Mastra snapshots](https://mastra.ai/docs/workflows/snapshots) as REFERENCE ONLY for persisted suspend/resume behavior, not as business approval authority. Use [CopilotKit Mastra integration](https://docs.copilotkit.ai/integrations/mastra) as ADAPT guidance for interactive state/interrupts if the signed native renderer supports it. Do not install latest libraries or copy a second CopilotKit runtime; the actual adapter and installed exports are the compatibility gate. Use existing test commands discovered from package scripts and the owning PR; prove runtime with real authenticated actors before marking any row complete.

### Next execution order

| Priority | Existing task | Destination and smallest next action | PASS / STOP |
| --- | --- | --- | --- |
| P0 | IPI-1492 | PR 15: isolate QA OAuth host from vendor app without weakening strict policy | Provenance and OAuth tests pass; STOP unsupported native actor forwarding |
| P0 | IPI-1493 | PR #17 merged at `469fb14`: verify private compute integration and registration separately | Exact-head tests; STOP before live registration without identity/memory gates |
| P0 | IPI-1541 | config/ipix + native Bot setup: audit duplicates, bounded directional grants and routing | Correct native linked runs; STOP unapproved production grant change |
| P0 | IPI-1504 / 1505 | Native embed and existing QA actors | Real sign-in, replay/logout/revoke, actor mismatch denied |
| P0 | IPI-1494 | Existing business readers and RLS | Own data read; foreign brand denied |
| P0 | IPI-1508 / 1538 | Existing native components and canvas | Structured editable proposal, mobile and refresh |
| P0 | IPI-1495 / 1496 | Existing exact approval/save and native recovery | One approved record, no stale/revoked replay, complete text after Stop/reconnect |
| P0 | IPI-1497 | One isolated customer pilot | Authenticated end-to-end evidence and independent acceptance |
| P1 | IPI-1532 / 1520 | Existing reference media release | Approved migration and media ACL/rights |
| P1 | IPI-1540 / 1514 | Existing release evidence/model/adapter checks | Reconcile WebKit and actual adapter; no unnecessary redeploy |
| Later | Proposed separate SaaS work | Licensing, tenant provisioning, billing and public launch | Two independently isolated customer deployments, full lifecycle and security review |

Parallelize source-only Planner work, synthetic routing and native component evaluation with authentication work. Integrate only at proven boundaries. Do not change task dependencies or open duplicate tickets from this guide. Linear is live status authority.

### Public SaaS acceptance (all proposed, not certified)

- [ ] Approved commercial entitlement, topology and threat model; no shared computer for unrelated brands.
- [ ] Two independent tenant deployments with real QA users, separate browser/files/native state/memory/credentials and unauthorized routing denied.
- [ ] Business API, RPC, direct REST, media, realtime and delegated tool negative tests across tenants, including revoked membership and mismatched actor on resume.
- [ ] Provisioning retry, partial failure, invite/revoke, billing webhook deduplication, usage quotas and offboarding tested.
- [ ] Chief of Staff → authorized specialist → editable structured plan → exact human approval → single durable save and recovery.
- [ ] Isolated restore for each data owner, deployment rollback policy, monitoring, resource/cost baseline and independent security review.
- [ ] Explicit approval before public onboarding or production changes.
