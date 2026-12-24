# iPix Mastra completion plan (what is missing, and in what order)

Status: proposal for review. Evidence snapshot 2026-12-22; historical runtime probes are not current release certification. Nothing here changes code, data, credentials or deployments.
Builds on [18-mastra-master-plan.md](18-mastra-master-plan.md), [19-openbot-copilotkit-plan.md](19-openbot-copilotkit-plan.md) and
[adr/001-migrate-ipix-into-openbot.md](adr/001-migrate-ipix-into-openbot.md). Where they disagree with this file, they win until reconciled.

## 1. Answer first

The new runtime (`agent-mastra`, one Mastra server, agents `openbot` and `production-planner`) is the right base. It has the Planner
core, its schemas, an eval and a fail-closed gate. It does **not** yet have: a connected, authenticated OpenBot-to-Mastra Bot, trusted
per-user identity, business tools against Supabase, durable workflow state, the Brand Intelligence workflow, the shoot-plan review
(approval) workflow, a Brand Knowledge agent, or a Chief of Staff. Customers see none of the Planner yet: it is deliberately absent from
the server's roster (`config/ipix/README.md`).

## 2. Verified facts (this repository, `origin/main` and live read-only checks)

| Fact | Evidence |
| --- | --- |
| One Mastra runtime, Core 1.89.0, CLI 1.43.0, Bun 1.4.5; AG-UI Mastra 2.1.1 (dev only) | `agent-mastra/package.json` |
| No `@mastra/pg`, `@mastra/memory`, `@mastra/observability` dependency | same file |
| Planner reuses migrated business modules; gate fails closed without a server grant | PR #91, `planner.test.ts` |
| Signed image built from main and smoke-tested for both providers | image workflow run 51140518728 |
| Staging Mastra service runs that image; private-network checks pass: health 200, no or wrong token 401, agents `openbot` and `production-planner` | read-only probe 2026-12-22 |
| `/openbot/capabilities` declares only `openbot.runGuidance`; the Planner declares none | same probe |
| `config/ipix` keeps the Planner out of the active roster and says not to register it by hand until IPI-1492 and IPI-1493 prove identity, isolation and discovery | `config/ipix/README.md` |
| Registry access requires owner review before the next release | read-only registry access audit; recheck current visibility and authorized pulls |
| Production Mastra release configuration is not certified | read-only service audit; recheck source, health and credential scope before release |
| PR #94 (open, clean) adds Bearer authentication for a connected Bot using a **separate** `CONNECTED_BOT_TOKEN`; `MANAGED_AGENT_TOKEN` stays on `x-openbot-agent-token`; each fails on the other's path | PR #94 diff |
| The image deployed to staging predates PR #94, so it does not accept Bearer authentication | digest of image workflow run 51140518728 vs PR #94 |
| OpenBot routes a connected Bot's models only if the Bot declares `custom["openbot.modelGateway"] = {version: 1}` **and** an admin turns on "Use this OpenBot's models" for the Bot | `docs/agent-frameworks.md` |

Not verified: PR #94's deployed behaviour, Supabase schema and RLS for these tools, any authenticated run, Linear task reconciliation.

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
| Server authentication | yes | token on every route but `/health` | Keep new; PR #94 adds the connected-Bot credential |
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

Rules: one runtime per environment; conversations stay in OpenBot; drafts may be persisted separately; only the approved revision becomes an approved business record; totals and permission
checks are ordinary code, never the model; crawled web text is data, not instructions.

## 5. Phases (each ends with evidence; stop conditions stop the next phase)

Section 8a governs reuse decisions: extend existing native capabilities first; introduce new agents, workflows or storage only for demonstrated gaps.

### Phase 1 (P0): secure foundation

Credentials are four different things and must never stand in for each other: `MANAGED_AGENT_TOKEN` (managed runtime), `CONNECTED_BOT_TOKEN`
(connected Bot, Bearer), the signed run identity (who the user and organization are), and Supabase user authorization (what data they may touch).
A valid connection credential never authorizes customer data.
1. Review PR #94; after merge, build, sign and verify a new image from main and redeploy staging to that digest (the running image predates it).
   Verify valid Bearer and managed credentials accepted, missing, wrong, cross-used and identical-token cases refused, over the private network.
2. Register and test only the general `openbot` agent using the native Mastra connection and separate Bearer credential after step 1 passes. Verify private reachability, discovery, streaming and tool continuation with synthetic data; keep business tools disabled.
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
| PR #94 review and merge, then a new signed image and staging redeploy | Owner | Open |
| Sign in to staging and add the Mastra Bot (`openbot` agent only) | Owner | Open |
| Identity design approval (IPI-1504) | Owner | Open |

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
