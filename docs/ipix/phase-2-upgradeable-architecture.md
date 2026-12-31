# Phase 2 — Make iPix an upgradeable OpenBot distribution

> **Historical topology proposal (2026-12-06).** The dedicated Planner topology, paths, image and roster instructions below are historical, not implementation instructions. The accepted [ADR 001](adr/001-migrate-ipix-into-openbot.md) and [engineering rules](engineering-rules.md) govern: one private agent-mastra service per environment, Planner modules under agent-mastra/src/mastra/ipix/, and services/ipix-planner/ for migration and temporary rollback only. The 2026-12-26 conditional Supabase MCP drafting target does not replace the runtime baseline until Plan 20 gates pass. Retain the identity, memory, tool-grant, secret, runtime isolation and exact-revision approval requirements; verify current implementation and tests before use.


**Status:** Proposed architecture and implementation plan; not an accepted migration, deployment or security certification.
**Tracking:** [IPI-1489](https://linear.app/amo100/issue/IPI-1489), under [IPI-1488](https://linear.app/amo100/issue/IPI-1488).
**Baseline inspected:** 2026-12-06, [iPix main 0107b56b](https://github.com/amoai-tech/ipix-open/commit/0107b56ba780017a18f3c8349eb3935f0f8b798c), recorded OpenBot [843b8029](https://github.com/CopilotKit/OpenBot/commit/843b8029f210eee732b52f9458e4b23582111d44), release policy v1.2.7; Mastra Core 1.87.0, CLI 1.41.0, Bun 1.4.3. Recheck all pins before implementation. MDE reference: [fcdee5f9](https://github.com/amoai-tech/Open-mde/commit/fcdee5f9430fbc2dcdc43be27a823645e7631385).

## 1. Outcome and decision

Upgrade OpenBot without rebuilding the fashion product. Keep one GitHub repository, one canonical iPix tenant package, the native OpenBot application and one managed Mastra runtime. Use Supabase for fashion business truth and Cloudinary for media. The legacy iPix repository supplies audited migration code only; never call its deployed app.

**Recommended decision:** retain `config/ipix/` as the one canonical production tenant source. The existing loader, image path, CI and protected-path upgrade tools already support it. Adopt MDE's service separation and deployment patterns, not its directory convention. This is the smallest safe route to easier upgrades. The upstream-owned `examples/**` tree is also selected by the Python harness CI rule, so moving the tenant there adds collision, discovery and unnecessary CI risks without a demonstrated upgrade benefit.

If an `examples/ipix/` entry is later needed for demonstrations or a reproducible distribution workflow, first prove that concrete benefit and obtain owner approval. Prefer a generated/read-only example from the canonical package, without credentials or a second editable configuration. A production move is a separate ADR decision requiring atomic consumer, protected-path and CI changes. Until then, preserve upstream examples and the image runtime path `/app/config/ipix`. Follow [ADR 001](adr/001-migrate-ipix-into-openbot.md), [engineering rules](engineering-rules.md), AGENTS.md and the Mastra skill. Approval of this document does not authorize deployment or customer-data access.

Example: a designer signs in, selects Brand A, requests a six-look Shopify shoot, receives an evidence-backed draft and budget, edits it and approves it. iPix saves exactly the approved revision once. Brand B cannot read the draft, conversation, assets or shoot. After an OpenBot upgrade the same workflow and history still work.

## 2. Current evidence versus target

| Component | Observed on the baseline | Target |
| --- | --- | --- |
| OpenBot | Digest-pinned vendor server; checkout frontend packaged by Dockerfile.railway | Keep native server, tenant loader, UI, policy, approvals and runtime |
| Fashion package | config/ipix with two built-in Bots; remote Planner absent | Retain config/ipix, same tenant and seed identities |
| app | Native React/Vite app; no app/src diff against recorded upstream at inspection | Native routes, generated API client and reusable catalog; narrowly scoped fashion extensions only |
| agent-mastra | Generic openbot agent and managed service-token middleware; exact pins | Keep generic harness reference and managed upgrade tests; dedicated Planner service by default |
| management-agent | Native Kubernetes management/enrollment code, one changed source file against upstream | Preserve upstream management lifecycle; no Railway management service |
| Supabase | No tracked supabase tree on inspected main; database work in separate PRs/tasks | Reviewed migrations, grants, RLS and one deployment owner |
| Railway | Existing ipix-open-pilot with persistent PostgreSQL volume; newer deployments waiting for CI at inspection | Existing OpenBot service plus private Mastra in isolated QA first |
| MDE | Three deployed services in development: OpenBot, Mastra and profile | Reference deployment pattern only; no MDE runtime dependency |
| Planner | PR #17 contains deterministic core and synthetic tests, not registered on main | One dedicated native Planner with verified identity, streaming and approved save |

Graphify did not index ipix-open; direct Git comparison, pinned GitHub files and Railway service inventory were used instead. Inspection is not proof of runtime compatibility. Full production auth, signed resource-bound OAuth, restore, native Planner streaming and hosted integration remain open. Do not mark existing Linear items complete based on this plan.

## 3. Target source layout and ownership

```text
ipix-open/
  app/                         upstream React/Vite app; minimal extension points
  shared/ api/ tokens/         upstream contracts and design system
  management-agent/            upstream Kubernetes management; no fashion logic
  examples/                    unchanged upstream examples
  config/ipix/                 canonical tenant source
    brand.yaml
    agents.yaml
    channels.yaml
    model.yaml
    knowledge.yaml
    skills.yaml
    agents/ catalog/
    README.md
    .env.example               names/placeholders only, if needed
  Dockerfile.railway           existing OpenBot build recipe
  agent-mastra/
    Dockerfile
    src/mastra/index.ts         generic openbot harness; reference pattern
  services/ipix-planner/       approved Planner destination; implementation pending
    src/                       migrated fashion logic, tools, workflows and tests
  services/ipix-profile/       conditional private identity adapter (not approved yet)
  supabase/                    owned by database workstream, not a second schema
    migrations/
    tests/
  docs/ipix/
```

Keep the root Dockerfile and root build context where required by shared packages. **Accepted isolation decision (IPI-1489, 2026-12-07):** the owner approved a dedicated private iPix Planner under `services/ipix-planner/`, within the same repository, using native Mastra/AG-UI integration as a reference. ADR 001, engineering rules and the Mastra skill record this decision. IPI-1493 owns implementation and verification; independent review and identity, memory, tool-grant, secret and runtime isolation gates remain mandatory before registration or deployment. This documentation does not itself authorize a new deployment. Retain PR 17 as a compute reference only. Reconcile the existing PR 17 compute files with IPI-1493; move/reuse them once rather than copy or fork a second Planner. The generic `agent-mastra/` harness remains free of fashion registration, credentials and tools; preserve its existing managed dependency upgrades. A shared process is an exception requiring independent proof of per-Bot identity, tool grants, secrets, memory and agent selection, and an approved change to the isolation decision. Do not add a second frontend, AG-UI transport, login, migration executor or redundant memory implementation. A separately scoped native persistence instance is an isolation boundary, not a new memory engine.

```mermaid
flowchart TD
    U[Signed-in fashion customer] --> O[OpenBot and CopilotKit]
    O --> G[Native governed tool gateway]
    O -->|Native Mastra bridge| M[Private iPix Mastra]
    G --> A[Verified identity and membership boundary]
    M --> A
    A --> S[(Supabase fashion data and RLS)]
    A --> C[Cloudinary authorized assets]
    O --> P[(OpenBot PostgreSQL)]
    O --> I[CopilotKit Intelligence]
    A -.-> Q[Optional private profile bridge]
    Q -.-> S
```

Only OpenBot is public. The identity boundary is logical: it may be existing trusted server/tool code, not a mandatory new service. Keep OpenBot operational storage, Intelligence threads/memory, optional Mastra state and Supabase business records distinct; explicitly decide the owner of each record before wiring persistence.

## 4. Implementation sequence and source mapping

Each step uses a separate existing task/PR, with reviewed handoffs. Reconcile active worktrees and PRs before editing; do not reassign tasks or alter their dependencies merely because this plan exists. All checks below are future acceptance gates.

### Step 1 — P0: isolate the tenant package and keep upgrades safe

**Owner:** [IPI-1491](https://linear.app/amo100/issue/IPI-1491) and [PR 14](https://github.com/amoai-tech/ipix-open/pull/14); coordinate IPI-1490. Confirm package ownership before implementation.

**ADAPT:** [pinned native tenant package contract](https://github.com/CopilotKit/OpenBot/blob/843b8029f210eee732b52f9458e4b23582111d44/docs/configuration.md#tenant-package) and [MDE tenant package](https://github.com/amoai-tech/Open-mde/tree/fcdee5f9430fbc2dcdc43be27a823645e7631385/examples/mde). Use the five required YAML files, optional skills/agents and branding build pattern. Do not copy MDE agents, organization IDs, prompts or credentials.

- Inventory actual consumers using git grep and compare against recorded upstream. Keep tenant.id, agent/channel IDs, skill slugs, deployment identity, grants, history and volume stable. No reseeding by deletion.
- Retain `scripts/generate-app-config.ts`, `.env.example`, `docker-compose.yml`, `Dockerfile.railway`, its dockerignore, `scripts/check-ipix-railway-image.sh`, `tests/ipix-default-package.test.ts` and `tests/ipix-tenant-package.test.ts`. Verify current canonical paths and refuse missing/wrong packages; do not move them merely for layout.
- **ADAPT:** [integrate-upstream.ts](https://github.com/amoai-tech/ipix-open/blob/0107b56ba780017a18f3c8349eb3935f0f8b798c/scripts/integrate-upstream.ts) and [update-local.ts](https://github.com/amoai-tech/ipix-open/blob/0107b56ba780017a18f3c8349eb3935f0f8b798c/scripts/update-local.ts). Preserve existing config/ipix protection, user-supplied protected paths, clean-merge checks and independent publisher. Test the real integrateUpstream merge path using `tests/upstream-integration.test.ts` as well as `tests/update-local.test.ts` and `tests/upstream-upgrade-publish.test.ts`. Extend protections to approved dedicated iPix service source paths before activation; test upstream edits, renames and unexpected deletion. Do not allow candidate code to run with publishing credentials.
- If a future owner-approved example or production move proceeds, first update `scripts/ci-changes.ts` and `scripts/ci-changes.test.ts`: the current pythonHarness matcher includes examples/**. Use a dedicated iPix rule or narrow exclusion only where dependency evidence permits; assert tenant/package and release checks still run and unrelated Python matrix jobs do not. Preserve Python coverage for upstream examples and real shared dependency changes. Protect old and new source paths during any move; update all consumers, AGENTS.md, ADR, engineering rules, runbooks and skills atomically. Review active PRs #14–17 before changing shared paths.
- **PASS:** identical package contents and stable seeds, successful native image build and frontend branding, missing path rejected, explicit upstream example still loads, existing deployment config compatible, two starts with no duplicates, upgrade candidate altering protected paths refused; PR-relative diff contains no unrelated core edits.
- **STOP:** package identity drift, stale path, lost protection, unexpected grants, or existing installation state uncertain.

### Step 2 — P0: deploy a private managed Mastra runtime

**Owner:** IPI-1491 (deployment), [IPI-1514](https://linear.app/amo100/issue/IPI-1514) (pins), [IPI-1493](https://linear.app/amo100/issue/IPI-1493) (agent). Generic image compatibility checks can proceed independently. A dedicated Planner image requires the approved and reconciled architecture decision above, IPI-1493 implementation and isolation gates below.

**REFERENCE / ADAPT patterns only:** [generic Mastra Dockerfile](https://github.com/amoai-tech/ipix-open/blob/0107b56ba780017a18f3c8349eb3935f0f8b798c/agent-mastra/Dockerfile), [native harness index](https://github.com/amoai-tech/ipix-open/blob/0107b56ba780017a18f3c8349eb3935f0f8b798c/agent-mastra/src/mastra/index.ts), [MDE deployment guide](https://github.com/amoai-tech/Open-mde/blob/fcdee5f9430fbc2dcdc43be27a823645e7631385/examples/mde/README.md). Reuse frozen Bun install, build at image time, private service authentication and health probe patterns. Keep the generic image unchanged by Planner integration. IPI-1493 owns a dedicated entry point, exact pins, explicit agent registration and service-specific token/grants; port 4213 is a candidate to verify. Do not copy MDE secrets or activate its agent.

| Railway service | Build | Exposure and data |
| --- | --- | --- |
| ipix-open-pilot (retain existing name initially) | Dockerfile.railway from repo root | Public HTTPS, port 3001, existing OpenBot PostgreSQL volume |
| ipix-mastra (planned dedicated Planner) | services/ipix-planner/Dockerfile (planned; verify build context) | Private only; candidate port 4213; isolated runtime storage or verified stateless operation |
| ipix-profile (conditional) | reviewed narrow adapter, location decided in Step 3 | Private only; no new DB or port chosen until necessary |

Use a separate QA environment and isolated volume/Intelligence/Supabase/media/Mastra persistence targets. Before starting or discovering the Planner, prove isolated nonproduction memory and workflow storage (including connection identity, schema/role and tenant scope); if stateless, prove every memory operation is disabled or denied. Do not point QA at production stores even with synthetic prompts. Railway private DNS is environment-scoped. Use service references and native secret management, not copied values; verify network reachability from OpenBot and no public domain/TCP proxy on private services. Candidate OpenBot settings from MDE are PICKED_HARNESS_URL, PICKED_HARNESS_IMAGE, AGENT_ENDPOINT_ALLOWED_HOSTS and MANAGED_AGENT_TOKEN; verify exact names/semantics against the pinned runtime, including reference syntax and host/port. A harness token identifies a service, never a customer. Keep it out of browsers, tool payloads and logs. A model gateway credential must not grant business access. Verify port binding including private IPv6 behavior.

**REFERENCE:** https://docs.railway.com/deployments/monorepo (root context and complete dependency-aware watch paths); https://docs.railway.com/networking/private-networking (internal DNS); https://docs.railway.com/deployments/healthchecks (startup readiness, not continuous monitoring); https://docs.railway.com/deployments/github-autodeploys (CI gating, not human release approval); https://docs.railway.com/volumes/backups (backup plus actual restore proof). Configure both services' health checks, explicit deployment approval, bounded resource limits, rollback and sanitized logs. Watch shared packages, config, Dockerfiles, locks and relevant CI—not merely the service directory. Never disable required CI or deploy unreviewed main. Do not change the existing production volume or service name to make a pilot pass.

**PASS:** generic image build digest and fork SHA match reviewed revision; isolated generic health and authenticated discovery pass; invalid token fails; generic image retains exact openbot-only roster. Dedicated Planner image readiness/discovery is a Step 4 gate, after Step 3 isolation and identity proof.

**STOP:** unauthorized routes, uncertain credentials, storage isolation, backup or incompatible revision. Do not expose Planner discovery or stream before Step 3 passes.

### Step 3 — P0: prove identity and data access; decide profile service

**Owner:** [IPI-1504](https://linear.app/amo100/issue/IPI-1504), [IPI-1492](https://linear.app/amo100/issue/IPI-1492) / [PR 15](https://github.com/amoai-tech/ipix-open/pull/15), [IPI-1505](https://linear.app/amo100/issue/IPI-1505) / [PR 16](https://github.com/amoai-tech/ipix-open/pull/16). Database ownership: [IPI-1506](https://linear.app/amo100/issue/IPI-1506), [IPI-1511](https://linear.app/amo100/issue/IPI-1511), [IPI-1512](https://linear.app/amo100/issue/IPI-1512), [IPI-1513](https://linear.app/amo100/issue/IPI-1513).

**ADAPT:** [MDE identity and profile implementation](https://github.com/amoai-tech/Open-mde/tree/fcdee5f9430fbc2dcdc43be27a823645e7631385/examples/mde/data), specifically identity.ts, profile-http.ts, provision.ts and server.ts. Read the supported native session verification, narrow route and server-selected identity patterns. Do not copy the MDE organization mapping, business database roles or single-community assumptions. iPix is multi-brand. Verify native OpenBot identity/authority and available entitlement first; a profile service is conditional, not a second Auth provider. If native forwarding works, use it. If it does not, propose a reviewed private bridge under the proposed `services/ipix-profile/` or other agreed private extension point and prove it against the actual image. Do not introduce a custom token scheme just to make a demo succeed.

**REFERENCE:** https://mastra.ai/docs/guides/authentication-identity and https://mastra.ai/docs/server/request-context — trusted authentication and runtime context. Current docs are not a guarantee these exact APIs ship in 1.87.0; inspect installed types, lockfile and bundled adapter. Resolve verified user, issuer, audience, signature, expiry and current membership/role on the server before any data access. Resource IDs and model context are not authority. Use user-scoped RLS operations; if a narrow server RPC is necessary, review grants, search_path and ownership, default-deny and recheck identity inside the transaction. No service-role key as a user substitute.

**REFERENCE:** https://supabase.com/docs/guides/database/postgres/row-level-security, https://supabase.com/docs/guides/deployment/managing-environments and https://supabase.com/docs/guides/local-development/cli-workflows. Keep OpenBot migrations and Supabase business migrations separate, inventory actual tables, constraints, indexes, grants, policies, RPCs, functions, triggers, views and Storage. Use CLI local migrations and one reviewed migration owner; no schema reset or blind legacy migration replay against hosted data. RLS is row protection, not column permission. Test direct REST, GraphQL, RPC and Storage, not only UI filtering.

Ordinary OpenBot-to-Mastra identity forwarding and external MCP OAuth are separate contracts. Keep resource-bound MCP fail-closed; do not relax audience or client restrictions. [Supabase Auth PR 2894](https://github.com/supabase/auth/pull/2894) was previously observed unmerged; verify shipped issuer support, issue/refresh and revocation before enabling that external path. Reuse guarded loopback synthetic QA; older broad-bound QA must not be used until isolated. No production test users, shared customer memory or public management MCP.

**Pre-discovery isolation gate (IPI-1493 with IPI-1505):** inspect actual configured persistence and test isolated nonproduction Mastra and Intelligence stores, or prove the relevant APIs are disabled/denied in a stateless test mode. Negative-test attempted selection of production stores for message reads/writes, working memory, thread creation, title reads/writes and workflow state; reject before network access. Use isolated fixtures and target guards, not production probes. Verify Org A/B and Bot A/B identity, tool grants, secrets, memory and agent selection (including continuation, Stop and retry). A separate Railway service alone is not proof. A shared process is prohibited unless all five properties independently pass and the owner approves an exception. This gate precedes any Planner discovery or streaming.

**PASS:** two genuine independent QA sessions; A and B own reads succeed; foreign brands, threads, assets, direct API and attempted writes denied; expired/wrong issuer/forged token and revoked membership denied; a synthetic native integration probe (without customer Planner tools) carries trusted user context across continuation and retry; repeat on the dedicated Planner in Step 4. Record allowed/denied evidence and storage boundary checks.

**STOP:** unverified memory/agent isolation, service authentication alone, mocked claims or email matching.

### Step 4 — P1: register the real Planner and one native UI journey

**Owner:** [IPI-1493 / PR 17](https://github.com/amoai-tech/ipix-open/pull/17), [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1508](https://linear.app/amo100/issue/IPI-1508), [IPI-1509](https://linear.app/amo100/issue/IPI-1509).

**ADAPT:** [OpenBot framework guide at recorded upstream](https://github.com/CopilotKit/OpenBot/blob/843b8029f210eee732b52f9458e4b23582111d44/docs/agent-frameworks.md#mastra) and [AG-UI Mastra receiver guide](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md#per-run-guidance). Upstream describes native Mastra with @ag-ui/mastra 2.1.0 or later, authenticated guidance authority, processor and capabilities route; earlier adapters need different handling. The existing harness already implements guidance consumption and capabilities. Verify the actual bridge version bundled in the vendor server and installed receiver APIs; use one compatible receiver, never add a second processor by default. Prove standing role and granted tools reach the model exactly once on every run and tool-result/approval continuation. Guidance is not authorization.

**COPY+CLEAN / ADAPT:** reuse existing deterministic Planner in PR 17 (currently under agent-mastra/src/mastra/ipix); move the owned domain logic and tests into the dedicated service under IPI-1493, not a second implementation. Preserve exact managed pins and source-backed shot coverage. After the approved architecture reconciliation and Step 3, register one stable Planner ID at the approved isolated destination; reuse native discovery (shared/harnesses.ts, reachedThroughMastra), native CopilotKit catalog (app/src/lib/copilot/a2ui.ts), workspace (app/src/routes/_authed/_app/index.tsx) and generated API client. No new CopilotKit runtime, duplicate Planner or custom SSE. Use native patterns from [OpenBot architecture](https://github.com/CopilotKit/OpenBot/blob/843b8029f210eee732b52f9458e4b23582111d44/docs/architecture.md), not undocumented packaged backend source. Read full app-guidelines, design-system and api-and-migrations rules before touching screens, requests, tokens or schemas. Preserve 12-month API compatibility. Keep app/src changes narrowly scoped to reusable fashion components, not a replacement app.

**Image verification:** retain `scripts/ipix-mastra-docker-smoke.sh` exact generic openbot-only roster check. In the implementation PR, reuse its health, version, capability and invalid-token checks for the dedicated Planner image with an explicit exact expected Planner-only roster; fail on missing or extra agents and cross-service token/agent selection. Add focused negative tests. Extend existing Renovate managed package rules, pin guard, CI selector and required verify coverage to the approved dedicated package/lock/Dockerfile; preserve generic harness coverage and no automatic merge. Do not loosen the current smoke to accept any roster.

**PASS:** authenticated natural-language six-look request streams structured assets, sourced shots, estimated budget and explicit missing inputs; no fake coverage; role and tool guidance once on first turn and continuation; responsive UI, errors, denied tools, refresh and Stop; no customer data until authorized.

**STOP:** unsupported adapter, lost guidance, wrong roster, cross-tenant data or uncontrolled memory.

### Step 5 — P1: approve, save and certify the first workflow

**Owner:** [IPI-1495](https://linear.app/amo100/issue/IPI-1495), [IPI-1496](https://linear.app/amo100/issue/IPI-1496), [IPI-1497](https://linear.app/amo100/issue/IPI-1497), with [IPI-1507](https://linear.app/amo100/issue/IPI-1507) for providers and [IPI-1510](https://linear.app/amo100/issue/IPI-1510) for tool grants.

**ADAPT:** [ADR 001](adr/001-migrate-ipix-into-openbot.md) approval/save references, native OpenBot [approval documentation](https://github.com/CopilotKit/OpenBot/blob/843b8029f210eee732b52f9458e4b23582111d44/docs/approvals.md), and [Mastra workflows](https://mastra.ai/docs/workflows/overview). Verify actual native approval API and existing legacy save contract before wiring. AI proposes; person edits/approves exact revision; server uses the real human user-scoped Supabase credential for decision/save; trusted staging is separately authorized. No shared service-token or service-role substitute. Inside the same idempotent save transaction, first recheck the verified human actor, current organization membership and role, and brand/resource ownership. Under consistent locking, check for an already-committed result matching the authorized approval, actor/request binding, revision/hash and idempotency contract; a valid retry returns the existing canonical shoot with replayed=true, even if a newer draft now exists. Refuse mismatched replay requests or revoked access. For a new save only, verify the exact approved, latest revision/hash using a row lock or equivalent atomic expected-revision predicate that serializes conflicting edits. Reject changed, superseded, rejected or unapproved revisions without new production records. Write once, read back canonical result and audit. Reject or cancel before commitment means no new write; neither cancels an already committed action. No autonomous publishing, payments or deletion.

**PASS:** two QA users, own-data read and approved save; changed/stale revision refused; a concurrent-edit test stages a newer revision after approval and before save commits, proves the stale save is rejected and no shoot or child records are written; duplicate valid retries produce one shoot (including a matching retry after a newer draft is staged), revoked or mismatched replay denied, reject/no new write, disconnect/restart recovers the correct state, no cross-brand access. Replay actual browser flow, provider compatibility and telemetry, approved volume and DB backup/restore, separate release and customer launch approval.

**STOP:** any security or recovery test fails.

## 5. Upgrade policy: keep platform maintenance separate from fashion features

| Area | Owner and automation | Acceptance |
| --- | --- | --- |
| OpenBot | IPI-1490, existing upstream-upgrade workflow and integrate-upstream.ts | Verify published tag, official attestation and matching image, review conflicts, protect tenant and custom extensions |
| Mastra | IPI-1514, Renovate and exact managed dependency pins | Frozen lockfile, provider compatibility, Docker smoke, native stream regression |
| Frontend | Native app, narrow iPix extension modules | Generated API compatibility, existing design system, browser tests |
| management-agent | Upstream cluster lifecycle | Preserve enrollment, certificate, promotion, backup and Kube contracts; no standalone Railway agent |
| Supabase | IPI-1506 governance; IPI-1513 business DDL under IPI-1511 | Reviewed SQL migrations, RLS/grants, actual local replay, independent backup and restore |
| Deployment | IPI-1497, Railway | Approved exact revision, startup health, signed-in smoke, logs and rollback |

**REFERENCE:** [current upstream automation runbook](upstream-automation.md), [Mastra runbook](mastra-upgrades.md), [official upstream upgrade guide](https://github.com/CopilotKit/OpenBot/blob/843b8029f210eee732b52f9458e4b23582111d44/docs/upstream-upgrades.md), [Renovate](https://docs.renovatebot.com/). Keep automation as proposal-and-test, never automatic acceptance or silent force-push. PR #26 merged at this baseline; operational setup and first genuine automated proposal still need evidence. PR #27 merged, not proof of deployed standalone Mastra.

**management-agent is not a fashion AI agent.** Its [entry point](https://github.com/amoai-tech/ipix-open/blob/0107b56ba780017a18f3c8349eb3935f0f8b798c/management-agent/src/main.ts) uses Kube, enrollment and ManagementClient; its [Dockerfile](https://github.com/amoai-tech/ipix-open/blob/0107b56ba780017a18f3c8349eb3935f0f8b798c/management-agent/Dockerfile) includes kubectl. Keep source and tests for upstream compatibility. Review the one existing enroll.ts diff rather than remove it blindly. Do not deploy it to Railway just because it appears in the monorepo. Kubernetes management is a separate future entitlement/topology decision.

Upgrade rehearsal: record upstream baseline and current accepted fork SHA, run existing proposal workflow on a verified stable release in isolated QA, prove protected custom paths survive, run full required CI, then compare the real six-look journey before/after. Test backup/restore with matching keys and schema; release-policy.json controls recovery, not a guessed image rollback. Never downgrade a DB by changing an image tag alone. Track conflict count and manual core-file edits per upgrade; baseline measurements are pending, target zero unrelated custom core changes and zero lost tenant files. Do not claim a percentage improvement before measuring.

## 6. Verification and release checklist

Run in issue-specific worktrees using the repo's pinned Bun version. These commands are planned, not executed by this documentation PR. Check installed command options and actual test paths on each revision. Do not bypass preloads or CI selectors. Use approved local-only QA for tests that create state.

```bash
bun install --frozen-lockfile
bun run format:check
bun run lint
bun run typecheck
bun test tests/ipix-default-package.test.ts tests/ipix-tenant-package.test.ts
bun test tests/upstream-integration.test.ts tests/update-local.test.ts tests/upstream-upgrade-publish.test.ts
bun test tests/upstream-upgrade-checks.test.ts scripts/ipix-ci-policy.test.ts scripts/ci-changes.test.ts
(cd agent-mastra && bun install --frozen-lockfile)
bun test agent-mastra/src/mastra/index.test.ts scripts/ipix-mastra-policy.test.ts
bash scripts/check-ipix-mastra-pins.sh
bash scripts/check-ipix-railway-image.sh
docker build -f agent-mastra/Dockerfile -t ipix-mastra:qa .
bash scripts/ipix-mastra-docker-smoke.sh ipix-mastra:qa
```

The commands above are planned checks for the generic harness and existing tenant path only. Add the dedicated Planner image exact-roster smoke, isolation negatives and dependency/CI coverage under IPI-1493/1514 before registering it. Use existing Planner tests when PR 17 is incorporated, full required CI, real browser QA and existing database runners after the DB workstream provides the verified schema. Supabase CLI `supabase test db` applies to pgTAP suites only; other regression SQL uses its reviewed runner. Preserve exact-head logs, test counts, screenshots, deployed fork SHA and vendor digest without credentials. Review provider HTTP 403 and unsupported features explicitly rather than mark all providers compatible.

- [ ] Approved Phase 2 decision; one canonical config/ipix package; existing paths and consumers verified.
- [ ] Upstream examples unchanged, protected tenant files and local overrides survive real upgrade.
- [ ] Package builds and loads; seed IDs, roles, grants, history and existing volume preserved.
- [ ] Dedicated private Planner image, exact roster, isolated memory and native discovery/stream proof; generic roster unchanged.
- [ ] Verified per-user identity, two-brand allow/deny and direct API authorization proof.
- [ ] Complete six-look draft/review/save workflow, reject/retry/Stop/restart proof.
- [ ] Real browser, accessibility, provider and CI regression checks pass.
- [ ] QA backup restore and production release plan approved; no unapproved live migration.
- [ ] Exact production release identity, health and signed-in synthetic journey verified after separately approved deployment.

## 7. Decision and scope of this PR

This documentation PR proposes Phase 2 and maps existing tasks. It does not move the package, edit CI, add services, modify a database, change production settings or change task statuses to Done. Obtain architecture approval; then verify Step 1 without moving the existing package while isolated deployment and QA foundations progress independently under their existing owners. No new product epic or duplicate engineering task is necessary. The first milestone is the secure photoshoot journey, not a new set of dashboards.

Requested upstream references (moving main for research, not a release pin):
https://github.com/CopilotKit/openbot
https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md
https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md

Current iPix source entry points:
https://github.com/amoai-tech/ipix-open/tree/main/app
https://github.com/amoai-tech/ipix-open/tree/main/agent-mastra
https://github.com/amoai-tech/ipix-open/tree/main/management-agent
