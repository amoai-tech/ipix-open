# Secure customer identity and Mastra pilot — execution roadmap

Owner: [IPI-1553](https://linear.app/amo100/issue/IPI-1553). Status: historical evidence and supporting reference only; Plan 20 governs execution. Snapshot: 2026-12-19, main b5c87f2af91599ef1983a9f2190b30d0b70c0b6d. Linear remains authoritative. Read [architecture](11-openbot-postgres-supabase-mastra-plan.md), [Planner](13-planner-core.md), [engineering rules](engineering-rules.md) and [roadmap](14-roadmap-v2.md) first.

> Historical security evidence and supporting checklist. [Plan 20](20-mastra-completion-plan.md) governs current execution and the conditional Option A trial. The snapshot below is not current readiness evidence; accepted ADR and engineering rules remain binding.

## Outcome and evidence

One customer signs in, delegates a fashion shoot to the existing private Planner, reads only their own brand records, reviews a draft and saves exactly one approved revision. No new auth service, database, agent runtime or gateway by default. Local reports 10 (customer security test results), 11 (customer security summary), 12 (security integration) under local docs/ipix/updgrades/ were reviewed; retain them locally rather than publishing duplicated reports and broken rendered CSS. Report 10 records 2/2 local QA runs, 250 HTTP requests (172 auth/data, 78 shoot); report 11 identifies missing identity/gateway; report 12 incorrectly generalizes forwardedProps to native Mastra. Corrected below. These are historical local results, not hosted proof.

Fresh baseline: Planner 45/45 tests, 228 assertions, build exit 0; fixture inference only. Build warns about factory entry shape and in-memory storage; investigate supported configuration and native persistence ownership, do not add duplicate memory. Railway staging OpenBot and production OpenBot /health returned status ok; staging Planner deployment SUCCESS, private, Wait for CI true. Both OpenBot service source configs point to main snapshot above; actual running package versions and migration ledger still require verification. Main signed runtime v1.2.25, managed Core 1.82.0/CLI 1.38.0; standalone Planner Core 1.89.0/CLI 1.43.0, AG-UI Mastra 2.1.0. Do not conflate them. No hosted DB changes or customer access in this audit.

## Progress tracker

Four checkpoints per task: baseline implementation/evidence, focused proof, integrated proof, acceptance. Percentages are provisional checkpoint estimates, not probability or test pass rate. Green = accepted, yellow = partial, red = blocked/failing gate, blue = not started. PR state checked for 14/15/16/17/50/53/54/59. A merged PR is not acceptance.

| Task | Outcome | Status | Complete | PR / evidence |
| --- | --- | --- | ---: | --- |
| [1489](https://linear.app/amo100/issue/IPI-1489) | Architecture acceptance | 🟡 | 50% | [50](https://github.com/amoai-tech/ipix-open/pull/50) merged; acceptance pending |
| [1505](https://linear.app/amo100/issue/IPI-1505) | QA accounts | 🟡 | 75% | [16](https://github.com/amoai-tech/ipix-open/pull/16) merged; local proof twice, acceptance pending |
| [1490](https://linear.app/amo100/issue/IPI-1490) | Signed runtime | 🟡 | 50% | [53](https://github.com/amoai-tech/ipix-open/pull/53), [59](https://github.com/amoai-tech/ipix-open/pull/59) merged; actual runtime proof pending |
| [1491](https://linear.app/amo100/issue/IPI-1491) | Native tenant | 🟡 | 25% | [14](https://github.com/amoai-tech/ipix-open/pull/14) open |
| [1514](https://linear.app/amo100/issue/IPI-1514) | Mastra compatibility | 🟡 | 50% | [54](https://github.com/amoai-tech/ipix-open/pull/54) merged; bundled adapter proof pending |
| [1504](https://linear.app/amo100/issue/IPI-1504) | Trusted identity | 🔴 | 0% | blocked 1505/1490; no implementation PR verified |
| [1492](https://linear.app/amo100/issue/IPI-1492) | Customer authorization | 🟡 | 25% | [15](https://github.com/amoai-tech/ipix-open/pull/15) open; genuine sessions pending |
| [1552](https://linear.app/amo100/issue/IPI-1552) | Private Planner gateway | 🟡 | 50% | private deployment, fixture tests; no adapter PR verified |
| [1493](https://linear.app/amo100/issue/IPI-1493) | Native Planner | 🟡 | 50% | [17](https://github.com/amoai-tech/ipix-open/pull/17) merged compute only |
| [1494](https://linear.app/amo100/issue/IPI-1494) | Authorized readers | 🔵 | 0% | blocked 1492/1493 |
| [1551](https://linear.app/amo100/issue/IPI-1551) | Save replay security | 🔵 | 0% | implementation not verified |
| [1508](https://linear.app/amo100/issue/IPI-1508) | Native interactive catalog | 🔵 | 0% | implementation not verified |
| [1495](https://linear.app/amo100/issue/IPI-1495) | Approval/save | 🔴 | 0% | blocked 1551/1508/1494 |
| [1496](https://linear.app/amo100/issue/IPI-1496) | Recovery | 🔵 | 0% | implementation not verified |
| [1497](https://linear.app/amo100/issue/IPI-1497) | Secure pilot | 🔴 | 0% | blocked 1541/1495/1504/1509/1506/1496 |

Historical checkpoint total 15/60 = 25% (listed tasks only; external blockers IPI-1541, IPI-1509 and IPI-1506 remain tracked in Linear and are excluded from this denominator) (conservative, unverified implementation gets zero; not production success rate). Local focused test success 100%; new identity/gateway and genuine staging E2E not run. Production release gate FAIL until all critical criteria pass.

## Architecture and dependencies

```mermaid
flowchart TD
 A[QA and signed runtime] --> B[Trusted identity]
 B --> C[Current membership and resource authorization]
 D[Mastra compatibility] --> E[Private Planner gateway]
 C --> E
 F[Native tenant] --> G[Native Planner registration]
 E --> G
 G --> H[Authorized readers]
 H --> I[Exact revision approval and save]
 J[Replay security and native UI] --> I
 I --> K[Recovery and customer pilot]
```

```mermaid
sequenceDiagram
 participant U as Customer
 participant O as OpenBot and CopilotKit
 participant M as Private Mastra
 participant S as Supabase
 participant G as Model gateway
 U->>O: Sign in and request shoot
 O->>M: Native signed run and model route
 M->>S: Verify mapped identity and membership
 alt Authorized
 M->>G: Scoped model request
 M->>S: RLS scoped reads
 M-->>O: AG-UI draft
 O-->>U: Review draft
 else Denied
 M-->>O: Reject before inference
 end
```

```mermaid
flowchart LR
 A[Draft] --> B{Human decision}
 B -->|Edit| A
 B -->|Reject| C[No save]
 B -->|Approve| D[Validate exact revision and actor]
 D --> E[Atomic idempotent save]
 E --> F[Read back and recover]
```

## Historical execution steps and stop conditions (do not execute)

The following snapshot, including retired `services/ipix-planner/` paths, is preserved for evidence only. Use Plan 20 and ADR 001 for current implementation.

1. **Foundation — 1489/1505/1490/1491/1514.** REFERENCE [signed release](https://github.com/CopilotKit/OpenBot/tree/e0fd8e72519c9cd28cda3f15e1651a509e409dc2), [CLI 3.2.0](https://github.com/supabase/cli/releases/tag/v3.2.0), [AG-UI adapter](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md). Inspect config/openbot-runtime.json, agent-mastra/bun.lock, services/ipix-planner/bun.lock, installed adapter and actual hosted version/ledger. Accept existing local QA only after evidence review; no redundant reruns unless relevant code changes. PASS signed runtime, tenant restart and exact installed versions. STOP on mismatch; do not upgrade both runtimes in one unverified change.
2. **Identity — 1504.** REFERENCE [pinned agent framework](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/agent-frameworks.md), [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser). Inspect pinned issuer/receiver and PR #15 branch `scripts/ipix-oauth-qa/client.ts` (QA harness, not a production identity bridge; absent from main). Native Mastra receives reserved context entries OpenBot signed run assertion and OpenBot model route, not forwardedProps. Determine actual signed claims, trust keys, audience, expiry, replay and run binding; a signed run may not contain sufficient customer identity. Map verified canonical subject to Supabase UUID and current membership using supported host identity contract. Never map by email alone, browser orgId, thread ID or BOT_KEY. PASS genuine distinct sessions, logout/revocation, wrong issuer/audience/signature and replay denied. STOP if native contract insufficient; document smallest approved gap.
3. **Authorization — 1492.** ADAPT PR #15 branch `supabase/functions/mcp/oauth-policy.ts` and `supabase/functions/mcp/tools/fashion.ts` only if needed (not yet on main); preserve external OAuth audience policy. [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Mastra identity](https://mastra.ai/docs/guides/authentication-identity), [request context](https://mastra.ai/docs/server/request-context). Verify membership on protected operations, RLS with user-scoped credentials, explicit grants and resource ownership. Never bypass with service-role key or editable metadata. PASS own read/write, foreign/anonymous/revoked denied, concurrent A/B isolation. STOP on any leakage.
4. **Gateway — 1552.** ADAPT services/ipix-planner/src/mastra/index.ts and index.test.ts; existing Authorize/PlannerGrant, createPlanner and resolveGatewayEndpoint. Current default at index.ts:548 createPlanner(() => null) intentionally denies all customer runs; no gateway supplied. [Pinned gateway contract](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/agent-frameworks.md#run-on-this-openbots-models) documents modelGateway v1 and native renewal: only 401 with x-openbot-pass: expired triggers POST gateway root /pass and one retry; other 401/403 denied. Verify exact root and /v1/chat/completions path, fixed approved HTTPS origin, no redirects or credential logging. [Railway private networking](https://docs.railway.com/networking/private-networking/how-it-works) uses encrypted WireGuard, but current Planner rejects non-loopback HTTP; do not weaken check. Prefer supported HTTPS route; any alternative transport needs reviewed narrow contract. MDE passFetch/RunPass is REFERENCE ONLY, pin exact source before adapting. Declare capability and enable admin switch in approved staging only after receiver tests. PASS real NVIDIA and OpenAI selection, stream continuation, renewal, disable and Stop; fixture only until identity gates pass.
5. **Native Planner and data — 1493/1494/1541.** ADAPT existing production-planner registration, config/ipix and compose-shoot-plan.ts, ShootPlanReaders, supabase/schemas/05_shoot_functions.sql list_shoot_references and 06_shoot_security.sql. [CopilotKit Mastra](https://docs.copilotkit.ai/mastra), [pinned OpenBot](https://github.com/CopilotKit/OpenBot/tree/e0fd8e72519c9cd28cda3f15e1651a509e409dc2). Reuse native Chief of Staff delegation, AG-UI role/tool guidance exactly once per model call including continuation, no duplicate memory. Fixture readers can progress independently; real readers require authorization. PASS own reference provenance, empty state, no invented products or prices, deterministic budget, foreign denial.
6. **Approval/recovery — 1551/1508/1495/1496.** ADAPT existing shoot RPCs and native approval UI, [CopilotKit HITL](https://docs.copilotkit.ai/mastra/human-in-the-loop/index), [local approval docs](../approvals.md). HITL UI is not business authorization. Existing `supabase/schemas/05_shoot_functions.sql:369` save_approved_shoot(p_approval_id uuid) replay does not bind original actor/request; 1551 owns fix. Review API/migration rules before additive migration, preserve compatibility, no hosted migration without approval. PASS exact revision, rejected no write, concurrent retry one row, changed actor/request/stale/revoked denied, readback and refresh/restart. Do not autonomously publish/pay/delete.
7. **Release — 1497.** REFERENCE [Wait for CI](https://docs.railway.com/deployments/github-autodeploys#wait-for-ci), [Playwright auth](https://playwright.dev/docs/auth). Reconcile 1541/1509/1506 gates too. One issue per implementation PR, focused tests then full CI, review current head, explicit merge approval. Stage exact SHA, verify runtime versions, health/logs, actual native migration ledger, genuine isolated browsers, inference and durable readback. No production change until approved. Signed release rollback incompatible: verified backup/restore plan, not blind image downgrade.

## Failure register

| Priority | Failure | Fix / owner |
| --- | --- | --- |
| P0 | Null authorizer | Verified identity adapter 1504/1552 |
| P0 | Missing gateway | Native scoped model route 1552 |
| P0 | Service key confused with customer | Current membership and user-scoped access 1492 |
| P0 | Native A/B unproven | Genuine isolated sessions 1504/1492 |
| P0 | Save replay actor/request gap | 1551 before 1495 |
| P1 | Private HTTP rejected | Approved secure endpoint 1552 |
| P1 | Expired model credential | Native one-time renewal 1552 |
| P1 | In-memory warning | Verify native persistence/restart 1496; no duplicate storage |
| P1 | Factory build warning | Verify installed CLI entry contract 1514 |
| P1 | Local evidence mistaken for live | Separate staging acceptance 1497 |
| P2 | CLI drift/deprecated signup config | Pin CLI; separate upgrade review 1506 |
| P2 | Broken copied diagrams and duplicate reports | This canonical roadmap; retain original local notes |

## Historical verification and customer example (do not execute)

From the owning clean worktree run `cd services/ipix-planner && bun install --frozen-lockfile && bun test src && bun run build`. If DB/auth changes, from root run `bash scripts/ipix-supabase-local-smoke.sh` with verified isolated CLI 3.2.0 on PATH. Reuse existing identity_http.py, qa_customers.py and shoot.sql. Record exact SHA, command, exit, counts, environment, sanitized logs and negative cases. Do not claim local fixtures are live customers.

Synthetic Maaji and Agua Bendita accounts: each requests six looks, own references only; foreign request denied before inference/data access; budget example USD 4440 + 444 contingency = 4884 under 5000. Approve exact revision, retry once, refresh and read same saved record. Reject stale/foreign/revoked requests and prove no writes. Test Stop, tool continuation, provider switch and empty states. Use separate browser contexts and authorized QA accounts; no real customer data until approved.

Release checklist: [ ] exact signed runtime and adapter verified; [ ] identity and membership proof; [ ] real model gateway; [ ] authorized readers; [ ] approval/replay/recovery; [ ] full CI and review; [ ] exact staging SHA and genuine A/B evidence; [ ] explicit production approval. No checklist item is completed merely by this document.
