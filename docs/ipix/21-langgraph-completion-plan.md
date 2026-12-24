# Native LangGraph completion plan — iPix

Date: 2026-12-24. Status: native health verified in staging and production; functional certification incomplete. Owner: IPI-1561. Baseline: `cc8d03c0b5ed63d38bcd6fc239190a1389b36864`; upstream v1.3.1 `78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5`. This is a documentation proposal, not authorization to deploy or change existing bots.

## Decision and Mastra impact

Proposed, pending owner approval in [IPI-1561](https://linear.app/amo100/issue/IPI-1561): use native TypeScript LangGraph for configurable OpenBot assistants. Preserve Python compatibility and the existing private Mastra Production Planner. OpenBot owns conversation history, model selection, tool dispatch, delegation and approval UX; server identity and membership plus Supabase RLS own authorization. The proposed split would focus Mastra on specialized production workflow logic. Until approved, [engineering rules](engineering-rules.md) remain authoritative for agent ownership. Preserve its existing staging assistant as a diagnostic until migration is approved. No duplicate router, memory, scheduler, approval store, or Planner. The existing engineering rules and Mastra plan must be reconciled by their owners; this proposal does not silently override them.

| Role | Proposed engine | Example | Existing task |
| --- | --- | --- | --- |
| Production Assistant | Native TS | Draft a creative brief | IPI-1562 |
| Brand Knowledge | Native TS | Find approved brand colors | IPI-1476 |
| Research / Campaign | Native TS | Compare swimwear trends; draft launch | IPI-1480 / IPI-1562 |
| Chief of Staff | Native TS, native delegation | Coordinate specialists | IPI-1541 |
| Production Planner | Existing Mastra | Six looks under USD 5,000 | IPI-1552 / IPI-1493 |

Only Production Assistant and Brand Knowledge are confirmed in the inspected agents.yaml excerpt; other roles require inventory and approved configuration. Do not create duplicates.

```mermaid
flowchart TD
 A[Signed-in brand operator] --> B[OpenBot platform]
 B --> C[Native TypeScript LangGraph]
 B --> D[Private Mastra Planner]
 C --> E[Approved model route]
 D --> E
 C --> B
 D --> B
 B --> F[Authorized tools and human review]
 F --> G[Server validation and Supabase RLS]
```

## Source review and reuse map

All iPix links below refer to the inspected baseline, not a deployed image. REUSE means no code change unless a failing test proves a gap.

| Destination / symbol | Evidence and action | PASS / STOP |
| --- | --- | --- |
| agent-langgraph-ts/package.json | [REUSE](https://github.com/amoai-tech/ipix-open/blob/cc8d03c0b5ed63d38bcd6fc239190a1389b36864/agent-langgraph-ts/package.json): LangGraph 1.7.5, AG-UI 1.0.5, Node >=22.18; lockfile install | npm test and typecheck pass; stop on incompatible lock |
| agent-langgraph-ts/src/main.ts, server.ts | [REUSE](https://github.com/amoai-tech/ipix-open/blob/cc8d03c0b5ed63d38bcd6fc239190a1389b36864/agent-langgraph-ts/src/server.ts): port 4215, /health, managed-token header, constant-time comparison, bounded body and heap admission | private health; missing/wrong token denied; 413/503 and recovery tested |
| agent-langgraph-ts/src/run.ts, capabilities.ts | [REUSE](https://github.com/amoai-tech/ipix-open/blob/cc8d03c0b5ed63d38bcd6fc239190a1389b36864/agent-langgraph-ts/src/run.ts): StateGraph, streamed tool calls, host executes tools and returns results; [capabilities](https://github.com/amoai-tech/ipix-open/blob/cc8d03c0b5ed63d38bcd6fc239190a1389b36864/agent-langgraph-ts/src/capabilities.ts) declares toolsOff and client-executed tools | tool once, continuation, cancellation; no direct business tool execution |
| agent-langgraph-ts/src/models.ts | [REUSE](https://github.com/amoai-tech/ipix-open/blob/cc8d03c0b5ed63d38bcd6fc239190a1389b36864/agent-langgraph-ts/src/models.ts): server-selected model/effort and gateway route, deployment fallback | selected approved NVIDIA model verified, no silent fallback or cross-route credentials |
| Railway staging | [ADAPT Compose](https://github.com/CopilotKit/OpenBot/blob/78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5/docker-compose.yml), [Dockerfile](https://github.com/amoai-tech/ipix-open/blob/cc8d03c0b5ed63d38bcd6fc239190a1389b36864/agent-langgraph-ts/Dockerfile): Node 22.24, non-root, private 4215, LANGGRAPH_TS_AG_UI_URL, MANAGED_AGENT_TOKEN | inventory first; verify signed image and exact digest; no public ingress or duplicate service |
| agent-langgraph-agui | [REFERENCE](https://github.com/amoai-tech/ipix-open/tree/cc8d03c0b5ed63d38bcd6fc239190a1389b36864/agent-langgraph-agui): Python LangGraph 1.2.22, ag-ui-langgraph 0.0.45, hashed requirements | preserve existing consumers; no new Python deployment unless required |
| config/ipix/agents.yaml | [ADAPT](https://github.com/amoai-tech/ipix-open/blob/cc8d03c0b5ed63d38bcd6fc239190a1389b36864/config/ipix/agents.yaml): stable built-in roles, native skills | inventory and reuse IDs; no new registry or unsupported YAML |

Native contract: [configuration](https://github.com/CopilotKit/OpenBot/blob/78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5/docs/configuration.md), [agent frameworks](https://github.com/CopilotKit/OpenBot/blob/78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5/docs/agent-frameworks.md), [Fintech example](https://github.com/CopilotKit/OpenBot/tree/78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5/examples/fintech) MODEL ONLY, [AG-UI](https://docs.ag-ui.com/) REFERENCE. Verify exact symbols before implementation; no copying example credentials or deployment defaults.

## Core → MVP → Advanced

1. Core [IPI-1561](https://linear.app/amo100/issue/IPI-1561): inventory Railway staging and existing image provenance, reconcile IPI-1542/1548/1560. Use native New Bot, not connected remote-agent registration. Verify URL precedence (explicit TS URL, matching picked harness, Compose fallback); never assume missing TS silently falls back. Use existing managed token and native gateway, no new provider keys if gateway suffices. Run local tests, then approved private staging activation and authenticated synthetic journeys.
2. MVP [IPI-1562](https://linear.app/amo100/issue/IPI-1562): reuse approved roles and knowledge, prove cited research and directional native delegation to existing Planner only after its security gates. Reuse IPI-1541/1476/1480/1538. No customer data before IPI-1504/1492 pass.
3. Advanced [IPI-1563](https://linear.app/amo100/issue/IPI-1563): native scheduled digest, pause/recovery, scoped recipients, approved revision and idempotent save under IPI-1495. Learning off until separately approved. No new scheduler or orchestration service.

## Mastra plan changes (proposed, coordinate PR #100)

| Existing work | Disposition |
| --- | --- |
| PR #94/#99 and staging assistant evidence | Keep; no rewrite or deletion |
| PR #101 timeout/thinking | Continue for Mastra; do not copy blindly into TS; inspect native retry and thinking-binding first |
| PR #65 / IPI-1558 model gateway | Keep for connected Mastra if needed; native TS already has model routing; certify each independently |
| Brand Knowledge, Campaign, Chief of Staff | Pending owner decision in [IPI-1561](https://linear.app/amo100/issue/IPI-1561); no ownership transfer authorized; retain existing task owners |
| Planner validation, durable workflow, approval | Keep Mastra specialist scope; no duplicate LangGraph Planner |
| Trusted identity, tenant isolation, native UI | Shared platform gates; test both engines |

PR #100 remains open and owns Mastra evidence. Reported direct NVIDIA median first text 18.1s to 0.51s with thinking off is not a LangGraph benchmark. One budget result claimed USD 4,835 but summed to USD 5,235; enforce deterministic totals and exact revision server-side. Preserve default thinking until quality is proven. Existing ECONNRESET, thread lock 409, stalls and large prompts are risks to reproduce, not established LangGraph defects.

## Acceptance and red flags

| Gate | Required evidence |
| --- | --- |
| Provenance | exact OpenBot and TS deployed SHA/digest, signed artifact, private network, rollback target |
| Security | missing/wrong token denied; two authenticated QA orgs cannot read or act across boundaries; forged org, revoked membership and expired identity denied; token is service identity only |
| Streaming | OK, campaign draft, one website read, tool result continuation, native card, Stop and visible terminal error |
| Persistence | refresh and restart preserve OpenBot conversation; no claim of LangGraph checkpoint storage without evidence |
| Resilience | bounded provider wait, disconnect, retry before side effects, lock recovery, 413/503 admission, graceful shutdown; no duplicate writes |
| Performance | same model, prompt, effort and tools for TS vs Mastra; three runs minimum, median TTFT/total, failures and quality; no paid inference without approval |
| Approval | exact approved revision, deterministic budget, rejection no write, retry saves once; Planner remains disabled until its own gates pass |

Known source risk: run.ts explicitly has no step budget; verify host cancellation and bounded delegation rather than add another loop. server.ts documents upstream OOM incidents and heap admission guards; verify container sizing and image-heavy fashion workloads. Native health is verified in both environments; model compatibility and authenticated functional certification are NOT VERIFIED. No database credentials in harness by default; use authorized host tools. No production deploy, migration, secret change or merge without approval.

## PR execution and verification

Docs-only PR for IPI-1561 first. Implementation PR follows only for proven gaps. Worktree `../ipix-open-wt/ipi-1561-langgraph-plan/`; read AGENTS.md, engineering rules, relevant skills and current Linear. Use Graphify only if fresh and covered (upstream harnesses may be excluded). For implementation in a complete clean worktree:

```sh
cd agent-langgraph-ts
npm ci
npm test
npm run typecheck
```

Reuse existing CI and tests including server.test.ts, run-size.test.ts, shutdown.test.ts, model-route.test.ts, tools-off.test.ts. Verify installed versions after install. Run existing authenticated browser and Railway checks after explicit staging approval. Record PASS/FAIL/BLOCKED/NOT VERIFIED, exact SHA, CI, sanitized logs, screenshots and rollback. Stop on identity, provenance, compatibility or isolation failure. Follow-up verification below supersedes the initial source-only review. No runtime changes.

## December 24 follow-up evidence

- Railway SSH read-only checks: loopback port 4215 `/health` returned `{"ok":true,"harness":"langgraph-ts"}` in both ipix-open-staging and ipix-open-pilot. No new service is needed for the observed health endpoint. Deployment provenance and activation evidence are NOT VERIFIED; verify source SHA, signed artifact, deployed digest and rollback target under [Railway release gates](railway.md).
- Staging `/capabilities`: missing and wrong managed token returned 401; valid existing token returned toolsOff and clientExecutedTools version 1. Unauthenticated POST probes returned 401. This proves service authentication only, not tenant authorization.
- LOCAL, non-pinned Node 24.22.3: locked npm install and typecheck passed; three heap/admission cases failed (413 oversized run, concurrent admission, 503 heap pressure). Exact cause remains unverified. Pinned Node 22.24.0 Docker base: all three focused tests passed, and the complete engine suite passed 232/232 (zero failures or skips, 36.7 seconds), using a read-only worktree mount and no network. This is local pinned-runtime evidence, not deployed-image certification. Do not weaken tests or infer deployed failure.
- Authenticated native bot, NVIDIA selection, real tool continuation, refresh/restart, delegation and two-org isolation remain NOT VERIFIED in this follow-up. Prior Mastra QA is reported separately in PR #100.
- Collaboration gate: use OpenBot native delegation only after verifying its actual contract and approved specialist discovery. Planner stays disabled; no direct harness-to-harness credential forwarding. Test synthetic six-look request, denied delegation, exact revision approval and cross-org denial before enabling.
- No production changes. Next: verify deployed provenance and execute authenticated staging tests with authorized QA sessions. The pinned-runtime suite passed; investigate the non-pinned Node 24 discrepancy separately.
