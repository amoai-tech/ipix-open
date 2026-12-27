# iPix Mastra completion plan (what is missing, and in what order)

Status: staging integration partially accepted; production not certified. Evidence snapshot 2026-12-24 (including December 23 QA recorded in Linear IPI-1552). GitHub merge state and current source checked; runtime measurements below are from the supplied staging QA report, not a fresh replay. Nothing here changes code, data, credentials or deployments.
Builds on [18-mastra-master-plan.md](18-mastra-master-plan.md), [19-openbot-copilotkit-plan.md](19-openbot-copilotkit-plan.md) and
[adr/001-migrate-ipix-into-openbot.md](adr/001-migrate-ipix-into-openbot.md). This is the authoritative execution roadmap for IPI-1553, subject to accepted ADR 001, engineering rules and approved Linear requirements. Plans [11](11-openbot-postgres-supabase-mastra-plan.md), [18](18-mastra-master-plan.md) and [16](16-secure-customer-mastra-pilot.md) are supporting architecture, AI and historical security references; their older execution sequences do not override this roadmap. Plan 19 remains the supporting UI specification, subject to ADR 001, engineering rules and this roadmap’s security and execution gates. Conflicts with accepted decisions require owner resolution.

## 1. Answer first

One native Mastra runtime is reported working in staging (LIVE staging, IPI-1552, not replayed) with the general `openbot` agent, authenticated OpenBot chat and NVIDIA streaming. The Production Planner is deliberately disabled. Do not rebuild the integration. Finish acceptance and reliability work before enabling business tools, durable approvals or customer data.

## 2. Evidence and remaining acceptance

| Capability | Status and evidence |
| --- | --- |
| Secure connected Bot | PR [#94](https://github.com/amoai-tech/ipix-open/pull/94) merged; QA reports separate Bearer and managed credentials accepted, missing/wrong/cross-used credentials refused; identical-token refusal NOT VERIFIED |
| General assistant roster | PR [#99](https://github.com/amoai-tech/ipix-open/pull/99) merged; QA reports only openbot exposed with Planner flag unset; Planner stream refused |
| Signed staging image | Reported, LIVE staging, IPI-1552, not replayed: deployment of digest sha256:237e17046bf3bec3de015115017814907f8fbf30e8bdf9281b7584a26f35d133; [build evidence](https://github.com/amoai-tech/ipix-open/actions/runs/51264520111); health and credential checks repeated after restart |
| Database boundary | QA reports unused production Supabase variables removed and DATABASE_URL absent; no business data access authorized |
| Authenticated chat and NVIDIA streaming | PASS (reported, LIVE staging, IPI-1552, not replayed) for basic chat and campaign generation; one stalled chat |
| Model selector | BLOCKED; current index.ts declares runGuidance but not modelGateway; reconcile existing [PR #65](https://github.com/amoai-tech/ipix-open/pull/65) and IPI-1558 |
| Memory | OpenBot owns conversation history; Mastra reports no memory configured; refresh recall PASS (reported, LIVE staging, IPI-1552, not replayed); restart and durable workflow recovery not verified |
| Security | Connection authentication is not user authorization; two-organization isolation and signed identity acceptance remain blocked |
| Supabase business schema, grants, RLS and RPCs | NOT VERIFIED under the authenticated runtime role; business tools disabled pending section 2c and IPI-1494 |
| Linear and roadmap reconciliation | NOT VERIFIED for release readiness; reconcile current issues, PRs, CI and staging evidence per section 2c |
| Release | Registry private pull and rollback not certified; production untouched and not certified |

Staging QA evidence: [IPI-1552](https://linear.app/amo100/issue/IPI-1552). Core 1.89.0, CLI 1.43.0, AG-UI Mastra 2.1.1 and Bun 1.4.5 are the previous inspected baseline; recheck installed and deployed versions before runtime changes.

### 2a. Actual performance baseline (reported December 23)

Evidence label for every PASS in this table: reported, LIVE staging/provider QA, [IPI-1552](https://linear.app/amo100/issue/IPI-1552), not independently replayed.

| Test | Status | First visible text | Total |
| --- | --- | --- | --- |
| A: OK via OpenBot | PASS with one stall | 2.8–4.9 s; median about 2.9 s, three clean runs | not separately measured |
| A: direct Mastra | PASS | 0.60–0.82 s; median 0.77 s, three runs | not separately measured |
| B: campaign via OpenBot | PASS, slow | 21.7 s | about 24.5 s |
| B: direct Mastra | PASS | 6.9, 12.0, 12.6 s | 9.1, 13.9, 15.8 s |
| C: website tool and continuation | PASS for native OpenBot tool continuation; one read blocked, source accuracy unverified | not isolated | about 36 s |
| D: model selection | BLOCKED | — | — |
| E: refresh persistence | PASS: four facts recalled after reload via OpenBot history | not isolated | about 3.5 s recall |
| F: budget draft | FAIL (reported, IPI-1552): default thinking 2/3 exhausted token cap; thinking off 1/3 incorrect total; no writes | 15.9 s | about 47 s |
| Two-organization isolation | BLOCKED; two authorized sign-ins needed | — | — |

Earlier Maaji web research was exploratory. The subsequent formal Test C, E and F results above are reported in [IPI-1552](https://linear.app/amo100/issue/IPI-1552); they were not independently replayed. C used two native OpenBot web reads (one blocked); E recalled Ocean Bloom, USD 5,000, Cartagena and six looks. One earlier default-thinking F draft had correct arithmetic and missing-information warnings; the timings in row F describe that earlier run only. The later repeated tests failed certification: 2/3 default-thinking runs exhausted the token cap and 1/3 thinking-off runs produced an incorrect total. None proves Planner execution or Mastra durable memory. Direct campaign runs reported 474–667 hidden reasoning tokens. The provider returned private/nvidia/nemotron-3.5-super-120b-a12b while configuration names nvidia/nemotron-3.5-super-vl-120b-a12b; alias equivalence is unverified. No overall success rate is established. The following direct-provider comparison is not an end-to-end OpenBot benchmark.

| NVIDIA setting (3 runs each) | First text (seconds) | Total (seconds) | Reasoning tokens |
| --- | --- | --- | --- |
| Default | 18.1, 16.2, 19.2 | 21.2, 19.0, 22.2 | 948, 850, 1344 |
| Low effort | 14.8, 7.6, 36.5 | 17.5, 11.7, 39.8 | 958, 487, 985 |
| Off | 0.34, 0.51, 6.25 | 4.6, 5.0, 12.3 | 0, 0, 0 |

Latency-only comparison: median first text improved 97.2% (18.1 to 0.51 s); median total improved 76.4% (21.2 to 5.0 s), but thinking off failed budget arithmetic in 1/3 later runs. Do not enable it based on latency alone. All nine calls completed within 45 seconds and produced tables. Full campaign quality was not scored. NVIDIA streamed reasoning from about 0.3 s, but Mastra did not surface it in the earlier QA. Provider queuing is a hypothesis, not a confirmed cause of variance.

**Critical quality red flag:** later direct budget tests in IPI-1552 found only 2/3 correct totals with thinking off: one claimed USD 4,835 for items totaling USD 5,235, exceeding the USD 5,000 ceiling. Default thinking exhausted a 3,000-token cap on reasoning alone in 2/3 budget runs. Never use model arithmetic for approval or budget enforcement. Keep provider default unchanged; use deterministic totals and ceiling validation. Draft [PR #101](https://github.com/amoai-tech/ipix-open/pull/101) proposes opt-in `BOT_THINKING=off` and `BOT_MODEL_TIMEOUT_MS`; seven new tests and 139 passing harness tests are reported in Linear, not independently rerun. No deployment or default change.

### 2b. Errors, red flags and corrective work

| Priority | Observed symptom / risk | Next action and PASS evidence |
| --- | --- | --- |
| P0 | One chat stuck Thinking over a minute; direct NVIDIA probe without timeout hung over nine minutes | Inspect existing cancellation, provider timeout and retry paths; reproduce with bounded probes; prove timeout, visible error, Stop and subsequent successful request |
| P0 | THREAD_LOCK_RENEWAL_FAILED (409) on another active thread | Locate lock renewal and ownership code; reproduce concurrent runs without interrupting users; prove safe release and no duplicate execution; causation not established |
| P0 | APICallError and TypeError in earlier staging logs | Correlate sanitized error status, request, model and timestamps; reproduce before fixing; earlier sanitized logs identify ECONNRESET on NVIDIA chat completions; underlying cause and retry ownership not proven |
| P0 | No two-organization proof | Complete authorized QA sessions and signed identity tests; keep Planner and business tools disabled |
| P1 | Hidden reasoning delays first text | Check installed provider adapter and official NVIDIA model-specific controls; direct-provider off setting demonstrated; verify adapter mapping, full quality and end-to-end behavior before enabling PR #101 |
| P1 | Reported fixed prompt 29–43K tokens | Measure guidance, history, tools and skills separately; remove duplication only; preserve mandatory safety and tool guidance |
| P1 | Missing model selector | Reuse native model gateway per Phase 1 and PR #65; verify admin toggle, selected provider/model and continuation; no silent fallback |
| P1 | Batched logs and possible concurrent contention | Capture monotonic per-run timing, first event, first text, completion, tool duration and errors; redact secrets; repeat isolated baseline |
| P2 | No Mastra memory/store | Independently replay refresh recall reported in IPI-1552; restart remains NOT VERIFIED; add durable workflow storage only for demonstrated approval recovery needs |

Use [AI SDK streamText](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text), [NVIDIA model catalog](https://build.nvidia.com/), [Mastra docs](https://mastra.ai/docs) and [native gateway contract](../agent-frameworks.md#run-on-this-openbots-models) as research references, not verified installed API contracts. Inspect exact source and installed types before implementing fixes. Start with `agent-mastra/src/mastra/index.ts`; locate lock, timeout and prompt assembly symbols before assigning file-level fixes. No runtime changes authorized by this document.

### 2c. Next execution order

1. Preserve reported C and E evidence and F failure evidence from [IPI-1552](https://linear.app/amo100/issue/IPI-1552); independently verify source accuracy, refresh/restart boundaries and deterministic budget validation. F is a general-assistant draft, not Planner certification.
2. Arrange two authorized QA organization sessions; do not bypass Google sign-in or use shared credentials as user identity.
3. Reuse draft PR #101 for opt-in timeout and thinking control; verify cancellation, visible errors, retry ownership, recovery and quality before enabling either setting. Reproduce stalls and lock failures separately; do not interrupt other users.
4. Reconcile IPI-1558 and PR #65; verify model capability and reasoning controls, then compare authorized NVIDIA models using identical prompts and at least three runs per case.
5. Before enabling any business tool, inspect the actual Supabase schema, constraints, grants, RLS policies and RPC permissions read-only against the [business schema plan](database/03-Supabase-business-schema-plan.md). Prove authenticated organization A/B access in both directions, revoked membership, forged organization references and denied writes using the actual runtime role. Keep tools disabled on any failure.
6. Reconcile IPI-1504, IPI-1492/1493, IPI-1494/1495, IPI-1552, IPI-1553 and IPI-1558 against live Linear, current GitHub heads and CI, and staging evidence before marking work Ready or Done. Record exact evidence links and unresolved dependencies; leave incomplete gates open. No production release.

### 2d. Native engine coordination — proposed, owner approval pending

This proposal under IPI-1561 does not supersede sections 1–8 or authorize a role migration. Read-only Railway SSH confirmed native TypeScript LangGraph health on port 4215 in staging and production. Staging capability authentication accepted the existing managed token and denied missing/wrong tokens. This is not user authorization. See [PR #102](https://github.com/amoai-tech/ipix-open/pull/102) and IPI-1561. Native general assistants are the proposed reuse-first path; preserve the existing Mastra diagnostic assistant and specialist Planner, without a second router or memory system. No role migration is approved by this document.

Cross-engine delegation is NOT VERIFIED. Keep Planner disabled until trusted identity, exact discovery and tenant gates pass. Verify native OpenBot delegation using synthetic inputs, denied access, deterministic budget validation and exact revision approval. Do not forward shared harness credentials as user identity. Prior Mastra QA remains reported evidence; no new authenticated replay or production deployment was performed.

### 2e. Option A — conditional local connector trial (IPI-1493)

The accepted baseline remains the private native Mastra Planner in `agent-mastra/`. Do not migrate, register or retire it on the strength of this document. Reuse the existing user-authorized Supabase MCP brand connector for a small local experiment, not a second connector or a new agent runtime. OpenBot owns chat and native delegation; Mastra owns AI reasoning and complex workflows; Supabase owns authorized business records. Native Mastra integration uses its native API; do not add a generic AG-UI endpoint or duplicate gateway solely for this trial.

**Local compatibility trial: NOT VERIFIED (LOCAL, owner-reported) (26 Dec 2026; audit baseline `724924111`).** Evidence supplied by the owner in the updated audit, section 14; not independently replayed in this PR. No trial code is committed here.

| Local check | Reported result |
| --- | --- |
| Deterministic parity | 309/309 inputs (275 plans, 34 refusals) |
| Budget total parity | 114/114; not proof of budget enforcement |
| Slowest calculation / cold start | Under 8 ms / 95–247 ms |
| JavaScript memory | 24–29 MB under a 256 MB worker cap |
| Compressed rules | 0.7 MB, versus 10.4 MB with Mastra attached |
| Connector experiment | Valid synthetic draft returned; invalid channel refused |
| Existing tests / build | 151/151 passed; Mastra image build step passed |

The experiment reportedly replaces two Mastra helpers with a small validator and retains one copy of the rules. Hosted behavior, real user authorization, CPU accounting and budget enforcement are not certified. Obtain the trial diff, commands and logs; replay focused tests against current main before accepting the architecture change. Do not repeat unrelated experiments.

**Execution order (overrides older sequences where inconsistent; accepted ADR remains binding):**

1. Restore green main CI; reproduce the reported Chromium timeout. Reconcile live PR/Linear status before acting. PR 127 merged; verify deployed oversized-body protection (IPI-1529). PR 108 merged; verify budget migration `20261225014300` and Brand DNA migrations `20261226231242` and `20261227002838` against the target ledger before claiming hosted enforcement. Prior owner audit reported them absent; current hosted state is NOT VERIFIED. Prove existing connector A/B isolation, no membership and token refresh (IPI-1492). Update staging Mastra image/timeout under IPI-1552 with separate deployment approval.
2. Owner conditional approval received 26 Dec 2026; ADR 001 and `approval-and-save.md` record it. Review/replay trial evidence and pass security gates before activation. Until then retain the accepted Mastra Planner. PR 128 is merged. Under IPI-1493 reuse canonical `agent-mastra/src/mastra/ipix/compose-shoot-plan.ts`, its schemas and shared rules, plus `registerBrandTool` in `supabase/functions/mcp/tool.ts`; do not copy rules from the rollback-only `services/ipix-planner/`.
3. Merged PR 128 sets canonical `MAX_TRUSTED_REFERENCES` to 500 with 500 accepted/501 refused regression coverage; the rollback-only copy retains 200. Verify performance and channel relevance; the 200/201 boundary and relevance beyond the first 200 remain open. Test 200, 201 and 500, including relevant references beyond the first 200. Do not silently truncate required coverage. Channel specifications remain IPI-1494; label assumptions.
4. Add read-only `draft_shoot_plan` only after the preceding security, budget and architecture gates. Verify user OAuth, membership, RLS, revoked membership, expired token, forged organization and denied writes. Shared bot credentials and AI output are never user authorization. Configure native Chief of Staff delegation under IPI-1541; no duplicate agent runtime.
5. Under IPI-1495, specify and implement a separate reviewed migration for a narrowly scoped draft-only RPC before connecting proposal storage. Existing `stage_shoot_plan_revision` is service-role-only; do not widen its grants or expose service credentials. Derive actor from verified session, check current membership and brand permission in SQL, validate bounded inputs, recompute itemized totals and set trusted `expensesSource` in the database (never trust caller provenance). Store immutable pending revisions with actor-bound idempotency and expiry; reject conflicting retries. Grant only the intended authenticated draft operation, revoke default PUBLIC/anon execution, use fixed search path and least privilege. Test direct RPC calls bypassing the connector, forged actor/org/cost provenance, invalid totals, revoked membership, cross-tenant reads/writes, duplicate retries and app-token denial of decide/save. No final shoot write or approval from connector tokens. See [Supabase database functions](https://supabase.com/docs/guides/database/functions). Require isolated migration replay and explicit deployment approval. Stage a pending proposal only after these gates pass. Evaluate native OpenBot approval for sending for review. The audit reports that app-issued connector tokens cannot decide/save; verify the token contract and use the existing `services/ipix-consent/` first-party human session for final approval if confirmed. Require request-origin protection, exact revision, current membership, rejection/no-save, stale revision denial, idempotent save and restart recovery. Do not broaden service-role grants.
6. Certify authenticated staging ask/draft/propose/approve/save and recovery with two companies (IPI-1497). Verify model production rights (IPI-1557), signed Railway image, health and rollback (IPI-1542). Production Mastra is required only if the approved launch journey depends on it. Keep legacy Planner until replacement and rollback are proven. Use fallback only if funded and tested; inspect unique security work before closing older PRs. Production release requires separate approval.

```mermaid
flowchart TD
    A[Owner-reported local parity not verified] --> B[Review evidence and security gates]
    B --> C{Trial replay and security gates pass?}
    C -->|No| D[Retain accepted Mastra Planner]
    C -->|Yes| E[Shared rules and bounded references]
    E --> F[Authorized draft and proposal]
    F --> G[First-party human approval]
    G --> H[Exact revision saved once]
    H --> I[Two-company staging certification]
```

References (verify installed versions): [native OpenBot Mastra guide](https://open.bot/guides/mastra-agents-openbot), [OpenBot agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md), [Supabase MCP OAuth](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication), [Edge Function limits](https://supabase.com/docs/guides/functions/limits). Sections 3–8 retain baseline technical detail and security gates. This update records reported evidence, not deployment or migration approval.

## 3. Gap table: legacy iPix vs iPix Open

Legacy source: `ipixai` `src/mastra` (read-only reference; do not copy its runtime, database certificate or server wholesale).

| Capability | Legacy | iPix Open | Decision |
| --- | --- | --- | --- |
| Production Planner, plan schemas, composition, product refs, reference shot lists | yes | yes | Keep; extend |
| Planner tool gate (`planner-tool-gate.ts`) | yes | new gate in `ipix/planner.ts` | Keep new; port missing cases as tests |
| Brand Intelligence tools and workflow | yes | missing | Adapt (P1) |
| Shoot-plan review workflow (suspend, approve, resume) | yes | missing | Adapt (P1) |
| Workspace context, workflow identity | yes | different architecture | Adapt onto verified OpenBot identity only |
| Thread persistence, run control | yes | OpenBot owns conversations and Stop | Reuse OpenBot; do not port |
| Postgres store (`pg-store.ts`) | yes | missing | Evaluate (only if workflows must survive restart) |
| Server authentication | yes | token on every route but `/health` | Keep new; PR #94 merged the connected-Bot credential |
| Sentry | yes | missing | Evaluate after native tracing |
| Planner evals | no | yes | Expand |

## 4. Target shape

```mermaid
flowchart LR
  U[Brand user] --> OB[OpenBot: chat, models, approvals, UI]
  OB -->|Connected Bot: Authorization Bearer, separate token| M[One Mastra runtime]
  OB -->|Managed runtime: x-openbot-agent-token| M
  M --> I[Verify signed run identity and membership]
  I --> T[Authorized business tools]
  M --> A1[openbot]
  M --> A2[production-planner]
  M -.later.-> A3[brand-knowledge]
  M -.later.-> A4[chief-of-staff]
  T --> S[(Supabase: RLS and grants)]
  I --> W[Workflows: brand research, shoot-plan review]
  W -->|suspend| OB
  OB -->|human approves exact revision| W
  W -->|save once, idempotent| S
```

Rules: one runtime per environment (the proposed additional native engine in section 2d requires explicit owner approval before this rule changes); conversations stay in OpenBot; drafts may be persisted separately; only the approved revision becomes an approved business record; totals and permission
checks are ordinary code, never the model; crawled web text is data, not instructions.

## 5. Phases (each ends with evidence; stop conditions stop the next phase)

Section 8a governs reuse decisions: extend existing native capabilities first; introduce new agents, workflows or storage only for demonstrated gaps.

### Phase 1 (P0): secure foundation

Credentials are four different things and must never stand in for each other: `MANAGED_AGENT_TOKEN` (managed runtime), `CONNECTED_BOT_TOKEN`
(connected Bot, Bearer), the signed run identity (who the user and organization are), and Supabase user authorization (what data they may touch).
A valid connection credential never authorizes customer data.
1. PR #94 merged and signed staging image deployment reported complete; retain exact image and credential evidence.
   Replay the credential matrix over the private network; identical-token refusal remains NOT VERIFIED.
2. General Bot registration and basic streaming reported PASS; finish tool continuation and persistence acceptance. Reuse the existing general `openbot` registration; do not register a duplicate. Verify private reachability, discovery, streaming and tool continuation with synthetic data; keep business tools disabled.
3. Model route (required for user-selectable model acceptance): add the `openbot.modelGateway` v1 declaration to the `openbot` agent only after checking it against the deployed OpenBot version,
   then have an admin enable "Use this OpenBot's models" for the Bot. In `agent-mastra/src/mastra/index.ts`, inspect the existing managed routing functions but keep managed and connected-Bot renewal separate. For the connected-Bot gateway, consume the authenticated run's `forwardedProps.openbotModel` and `forwardedProps.openbotModelRoute`, not the managed "OpenBot model route" context entry; verify the installed Mastra adapter's transport mapping before implementation (see [native gateway contract](../agent-frameworks.md#run-on-this-openbots-models)). Validate provider, model and gateway destination against server policy before any outbound request. Renew connected-Bot access with POST to the validated gateway's pass endpoint using only the route's refresh credential as the Authorization bearer. Never attach `MANAGED_AGENT_TOKEN`, `CONNECTED_BOT_TOKEN` or `x-openbot-agent-token` to connected-Bot gateway requests; do not reuse the managed `runPassFrom` / `RunPass` renewal path for connected Bots. Preserve managed renewal unchanged. Reject invalid routes without silent fallback or forwarding credentials to untrusted hosts. Evidence: select Nemotron Lightning, then Super VL; sanitized provider-call evidence proves each selected model handled its request, including tool continuation. Test expired-pass renewal with a captured outbound request proving the refresh bearer is used and the engine header and unrelated credentials are absent; also test invalid destinations, concurrent selections and managed renewal regression. Reconcile IPI-1558 before implementation.
4. Trusted identity (IPI-1504): resolve user and organization on the server from the signed run identity, never from browser-sent ids. Define,
   and get approved, how a verified OpenBot user becomes an authorized Supabase user (database role, membership check, least privilege). A
   publishable key does not identify a customer; elevated credentials must never be used as customer authorization. Verify both least-privilege grants and RLS under the actual authenticated database role.
5. Tenant isolation (IPI-1492): two real organizations, both directions; expired identity, removed member and forged organization reference refused.
6. Make the image package private and give Railway a pull credential (owner action); any alternative source build must satisfy the same signed-image policy and separate release approval. Verify
   the previous signed image can be redeployed (rollback test). Verify, without writing, which database each Railway service actually targets.
- Planner registration gate: IPI-1492 and IPI-1493 must prove per-user identity, tenant isolation and exact agent discovery before a reviewed code change registers the Planner. Never manually register it or reuse a pilot roster with real data. Verify and remove stale Planner grants through a separately approved cleanup before user access (see [tenant package rules](../../config/ipix/README.md)).
- Stop: any failure keeps Planner and business tools disabled.

### Phase 2 (P1): business tools on Supabase

Structured tools first: brand profile, products, guidelines. User-scoped credentials plus RLS; never a service-role key. Reuse the schema plan in
[database/03-Supabase-business-schema-plan.md](database/03-Supabase-business-schema-plan.md) and the `ipix-supabase` rules. Evidence: a user reads their
own brand; the same call for another organization is refused.

### Phase 3 (P1): durable approval state, verified before the approval workflow

First check whether OpenBot already keeps enough approval state; if not, evaluate `@mastra/pg` `PostgresStore` on an isolated staging database and dedicated schema. Pin versions compatible with Core 1.89.0 and check the
installed types before use. Evidence: suspend, restart Mastra, resume the same authorized run. Stop on wrong database, unexpected schema changes
or excess grants. Adapt only the configuration ideas from the legacy `pg-store.ts`.

### Phase 4 (P1): Planner journey with approval

Reuse OpenBot approval and the existing Planner first (PR #86, PR #89). If native approval state cannot meet the recovery and revision requirements, adapt the legacy `shoot-plan-review` workflow using native suspend and resume with durable snapshots. Evidence:
Maaji six-look plan at USD 5,000 (fixture total 4,590); revise to 3,500 (stays `needs_input`, over-ceiling message); approve saves the exact
revision once, in one database transaction with a unique idempotency constraint and a server-validated approval receipt bound to the revision; reject creates no approved record; a retried approval does not duplicate; refresh and restart keep state.

Identity and permissions are checked again when a suspended workflow resumes. Retries are bounded, with timeouts, cancellation and visible error states.

### Phase 5 (P1): Brand Intelligence, Brand Knowledge, Chief of Staff

Adapt the legacy research tools and workflow (Firecrawl, structured profile, sources kept, human review before save). Fetches are restricted
to the brand's own public http(s) URLs (block private and metadata addresses: SSRF), with size and time limits; page text is untrusted data. Extend the existing knowledge and general-assistant roles first. Register separate Mastra agents only if a demonstrated capability or permission gap requires them; start with an explicit workflow (brand context, then Planner), and evaluate native delegation only afterward.

### Phase 6 (P1/P2): quality

Evals for budget, brand facts, tool choice, security (Brand A cannot read Brand B), approval and recovery; native tracing before Sentry;
redact credentials and personal data from traces. Memory and knowledge retrieval only when OpenBot's own context is shown to be insufficient.

## 5a. Release thresholds (proposed, not yet met)

Record the exact revision, model, test fixture, numerator, denominator and failures per scenario. Report skipped or blocked cases separately; never count them as passes. Require all mandatory security cases to execute and pass. Agree the sample size before certification; no runtime success rate is established by this document.

100%: valid and invalid credential cases, cross-organization and expired-identity rejection, unauthorized approval rejection, duplicate prevention,
budget arithmetic, exact approved revision persistence, restart recovery, model routing, critical security regressions. At least 98% valid
structured output and streaming completion; at least 95% correct tool choice and brand-fact accuracy. Repeat across both NVIDIA models and
two organizations; one demonstration is not evidence.

## 6. Do not

Add a second Mastra server or one service per agent; copy the whole legacy app; perform unrelated Mastra upgrades during these phases (review necessary security and compatibility updates through [the managed upgrade runbook](mastra-upgrades.md), with pinned dependencies, focused CI and separate release approval); use the managed agent token
as user authorization; let the model compute totals; run migrations or point a store at a production database without review; make the
image public to avoid registry credentials.

## 7. Open decisions and blockers

| Item | Needed from | Status |
| --- | --- | --- |
| Make image package private; Railway plan and pull credential | Owner | Open |
| Production Mastra configuration and release readiness: review before activation; any removal requires separate approval | Owner | Open; not touched |
| PR #94 merge and signed staging redeploy | Owner | Merged; deployment PASS (reported, LIVE staging, IPI-1552, not replayed) |
| Sign in to staging and add the Mastra Bot (`openbot` agent only) | Owner | PASS (reported, LIVE staging, IPI-1552, not replayed); remaining acceptance in section 2 |
| Identity design approval (IPI-1504) | Owner | Open |
| Actual Supabase schema, grants, RLS and RPC acceptance under authenticated runtime role | Engineering / authorized QA | NOT VERIFIED; business tools disabled until both-direction isolation and denied writes pass |
| Linear and roadmap reconciliation against current PR, CI and runtime evidence | Engineering | Open; no readiness claim until evidence and dependencies agree |

## 8. Implementation handoff

| Outcome | Destination / reuse | PASS evidence and stop condition |
| --- | --- | --- |
| Secure connection | `agent-mastra/src/mastra/index.ts`, PR #94; ADAPT native connection contract | Exact signed image, separate credential matrix and private Bot connection; stop on any unauthorized success |
| Identity and discovery | `agent-mastra/src/mastra/ipix/planner.ts`, `config/ipix/agents.yaml`; ADAPT existing gate, IPI-1504/1492/1493 | Two-organization isolation and reviewed exact discovery; stop before registration on failure |
| Business tools and approval | Existing Planner modules, schema plan and native approval contract; ADAPT, IPI-1494/1495 | Authorized reads, exact approved revision saved once; stop on RLS or receipt failure |
| Release | `.github/workflows/ipix-mastra-image.yml`; REUSE | Verify signature, provenance, digest, staging health and rollback; no production deployment without separate approval |

Reconcile these work items against live Linear before implementation. Pin upstream examples to the deployed version and inspect installed symbols before copying; the moving links below are research references, not compatibility proof.

## 8a. Native capability and migration map

All destination paths below are proposed unless already present. Keep existing modules in place; no empty scaffolding. Inspect the installed exports, lockfile and dependency closure before adding a package. The legacy links pin the inspected source; upstream documentation is a research reference until matched to the installed release.

| Outcome | Source / symbol and reuse decision | Destination and acceptance |
| --- | --- | --- |
| Brand research | [Legacy tools](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/tools/brand-intelligence.ts), startBrandAnalysis and schemas — ADAPT; never expose approveDraft as model-authorized approval | ipix/tools/brand-intelligence.ts; bounded public crawl, validated sources and authorized draft |
| Research workflow | [Legacy workflow](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/workflows/brand-intelligence.ts), validateBrand, startCrawl, waitForCrawl, extractProfile, saveDraftAndWait, commitOrReject — ADAPT | ipix/workflows/brand-intelligence.ts; replace Next.js and privileged clients, verify membership on start and resume |
| Shoot approval | [Legacy review](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/workflows/shoot-plan-review.ts), stageRevision, awaitDecision — ADAPT | ipix/workflows/shoot-plan-review.ts only if native approval state is insufficient; exact revision receipt, replay and concurrent approval tests |
| Trusted context | [Legacy workspace context](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/agents/active-workspace-context.ts), formatActiveWorkspaceContext — ADAPT presentation only | existing trusted identity boundary; never accept context text as authorization |
| Runtime storage | [Legacy pg-store](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/pg-store.ts), createMastraStorage — MODEL only | conditional ipix/storage/postgres.ts; no legacy project, role or certificate; inspect initialization and migration privileges before connecting |
| Brand Knowledge | existing config/ipix/agents.yaml knowledge role — REUSE first | add ipix/agents/brand-knowledge.ts only if existing role cannot deliver required tools; approved facts and tenant isolation |
| Chief of Staff | existing general assistant and explicit workflow — REUSE first | conditional ipix/agents/chief-of-staff.ts; one brand-to-shoot journey without duplicate execution |
| Memory and Stop | [Legacy thread persistence](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/thread-persistence.ts) — REFERENCE ONLY | prove native OpenBot refresh, cancellation and continuation before adding storage |
| Quality | existing ipix/planner-eval.test.ts and index.test.ts — EXTEND | deterministic budget, tool continuation, auth, recovery; native traces before Sentry |

### Native APIs and release checks

- [Mastra registry](https://mastra.ai/reference/core/mastra-class), [workflows](https://mastra.ai/docs/workflows/overview) and [suspend/resume](https://mastra.ai/docs/workflows/suspend-and-resume): verify createWorkflow, createStep, registration, resume authorization and state persistence in installed versions. Do not treat a resume payload as an approval receipt.
- [Storage](https://mastra.ai/docs/storage) and [composite storage](https://mastra.ai/reference/storage/composite): evaluate compatible PostgresStore and workflow-only storage. Separate migration and runtime privileges where supported; test initialization on disposable staging first. DATABASE_URL alone does not configure Mastra storage.
- [AG-UI pinned integration](https://github.com/ag-ui-protocol/ag-ui/tree/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript): inspect native guidance exports; replace rather than stack processors; prove role/tool guidance exactly once on continuation.
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and [API security](https://supabase.com/docs/guides/api/securing-your-api): inspect actual grants, RLS and RPCs read-only; prove membership and user-scoped access, including revoked membership on resume.
- [Firecrawl](https://docs.firecrawl.dev/): validate redirects and resolved addresses, block private and metadata targets, bound retries and cost, preserve source provenance.
- [Railway private networking](https://docs.railway.com/guides/private-networking) and [healthchecks](https://docs.railway.com/guides/healthchecks): production release configuration is not certified. Keep inactive pending owner-approved release verification. Verify staging digest, private reachability, health, rollback, database target and credential scope first. Check production auto-deploy controls before merging runtime changes.

### Delivery order and example

1. Certify connection and identity; use synthetic data until isolation passes.
2. Deliver the existing Planner with authorized products, exact-revision approval and readback. A six-look shoot costing USD 4,590 fits USD 5,000 but exceeds USD 3,500 by USD 1,090.
3. Adapt brand research and approved profile retrieval. Research a brand, review sourced findings, then use its approved guidelines in a shoot.
4. Coordinate the existing roles; add specialist agents only when a distinct tool or permission boundary justifies them.
5. Add observability and evaluations incrementally with each slice, not only at release. Defer vector search and extra memory until a measured gap exists.

Linear owns scope and dependencies. Reconcile IPI-1504, IPI-1492/1493, IPI-1494/1495, IPI-1552 and IPI-1548 before marking any work Ready; do not create duplicate tasks. No production changes are authorized by this plan.

## 8b. Execution diagrams (target behavior, not deployed proof)

### Identity and tool access

```mermaid
flowchart TD
  A[Authenticated OpenBot run] --> B{Connection credential valid}
  B -->|No| X[Deny]
  B -->|Yes| C{Trusted run identity valid}
  C -->|No| X
  C -->|Yes| D{Current membership and tool permission}
  D -->|No| X
  D -->|Yes| E[Execute scoped tool]
  E --> F[(Supabase grants and RLS)]
  F --> G[Validated result]
```

### Shoot approval and retry

```mermaid
sequenceDiagram
  actor U as Brand user
  participant O as OpenBot
  participant M as Mastra
  participant D as Supabase
  U->>O: Request shoot
  O->>M: Authorized run
  M->>O: Validated draft revision
  O->>U: Review exact revision
  alt User approves
    U->>O: Approve revision
    O->>M: Server-verified approval reference
    M->>M: Recheck membership and revision
    alt Recheck fails
      M-->>O: Refused, no approved record created
    else Recheck passes
      M->>D: Atomic idempotent commit
      alt First valid approval
        D-->>M: Durable receipt
      else Duplicate valid approval
        D-->>M: Existing result, no duplicate write
      end
      M-->>O: Confirm saved revision
    end
  else User rejects
    U->>O: Reject
    O->>M: Record rejection
    M-->>O: No approved record created
  end
```

### Brand Intelligence

```mermaid
flowchart TD
  A[Authorized brand request] --> B[Validate public URLs]
  B --> C[Bounded crawl]
  C --> D[Extract structured facts and sources]
  D --> E[Validate draft]
  E --> F{Human review}
  F -->|Reject| K[Close without approved record]
  F -->|Edit| G[Revise draft]
  G --> E
  F -->|Approve| H[Recheck identity and exact revision]
  H --> L{Recheck passes}
  L -->|No| N[Refuse without approved write]
  L -->|Yes| I[Atomic idempotent commit]
  I --> P{Duplicate valid approval}
  P -->|Yes| Q[Return existing result]
  P -->|No| R[Return durable receipt]
  Q --> J[Use approved context in Planner]
  R --> J
```

### Staging release gates

```mermaid
flowchart TD
  A[Reviewed runtime PR] --> B{Merge approval and release controls}
  B -->|Pass| C[Build sign and verify immutable image]
  C --> D[Deploy staging only]
  D --> E{Health auth streaming and isolation pass}
  E -->|No| F[Stop and investigate or approved rollback]
  E -->|Yes| G[Record acceptance evidence]
  G --> H{Separate production approval}
  H -->|Not approved| I[Keep production unchanged]
  H -->|Approved| J[Follow production release runbook]
```

Use [GitHub Mermaid guidance](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) and verify rendered diagrams during review. These diagrams describe desired behavior, not implemented or certified functionality.

## 9. References

- Mastra: [docs](https://mastra.ai/docs), [workflows](https://mastra.ai/docs/workflows/overview), [suspend and resume](https://mastra.ai/docs/workflows/suspend-and-resume), [storage](https://mastra.ai/docs/storage), [memory](https://mastra.ai/docs/memory/overview), [evals](https://mastra.ai/docs/evals/overview), [observability](https://mastra.ai/docs/observability/overview), [repository](https://github.com/mastra-ai/mastra)
- OpenBot: [agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md), [agent-mastra](https://github.com/CopilotKit/OpenBot/tree/main/agent-mastra), [business-intelligence example](https://github.com/CopilotKit/OpenBot/tree/main/examples/business-intelligence)
- CopilotKit: [Mastra](https://docs.copilotkit.ai/mastra), [human in the loop](https://docs.copilotkit.ai/mastra/human-in-the-loop/index); AG-UI: [docs](https://docs.ag-ui.com/)
- Supabase: [row level security](https://supabase.com/docs/guides/database/postgres/row-level-security); Railway: [private registries](https://docs.railway.com/guides/private-registries), [private networking](https://docs.railway.com/guides/private-networking)
- Repository: [agent-mastra](https://github.com/amoai-tech/ipix-open/tree/main/agent-mastra), [config/ipix](https://github.com/amoai-tech/ipix-open/tree/main/config/ipix); legacy: [ipixai src/mastra](https://github.com/amoai-tech/ipixai/tree/main/src/mastra)
