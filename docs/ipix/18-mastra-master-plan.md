# iPix OpenBot — Mastra Master Plan

> Supporting planning reference. For current execution and gates use [Mastra completion plan](20-mastra-completion-plan.md); accepted ADR and engineering rules take precedence. ADR 001 records conditional owner approval of Option A for shoot drafting on 26 Dec 2026. Retain the existing Planner baseline until Plan 20 gates pass; Mastra remains the specialist runtime.


Status: proposed roadmap, not production verification. Related: [IPI-1548](https://linear.app/amo100/issue/IPI-1548/epic-upgrade-ipix-openbot-and-mastra), [IPI-1489](https://linear.app/amo100/issue/IPI-1489). Linear remains the task source of truth.

## Summary

Core proves one secure six-look Production Planner journey with Chief of Staff, Brand Knowledge and Production Planner. MVP connects brand intelligence, campaigns, briefs, shoots, assets and commerce/content drafts. Advanced adds approved publishing, analytics and proactive learning. Reuse existing native OpenBot functionality before custom code.

## Architecture

```mermaid
flowchart TD
 A[OpenBot workspace] --> B[CopilotKit and AG-UI]
 B --> C[Private Mastra Production Planner]
 C --> D[Typed tools and workflows]
 D --> E[Server authorization and approval]
 E --> F[Supabase fashion records]
 E --> G[Cloudinary media]
 E --> H[Approved commerce and publishing providers]
```

Current implementation must follow [engineering rules](engineering-rules.md). The following implementation target follows the merged architecture correction [PR #83](https://github.com/amoai-tech/ipix-open/pull/83); implementation acceptance gates remain. Target: native shared `agent-mastra/` (IPI-1489, PR #83 merged). Existing `services/ipix-planner/` is migration source and temporary rollback only. Distribution: `config/ipix/`. Plan separate Railway project ipix-openbot-v2, modeled on [MDE](https://railway.com/project/d456d918-b057-4685-ac5a-6f584ccf8ac5), with one OpenBot and one private Mastra per isolated environment. IPI-1542 owns infrastructure; IPI-1552 owns migration. No provisioning or cutover until separately approved. Legacy iPix is migration reference only. No second Planner, runtime, memory system, approval registry or storage service without demonstrated need. Follow ADR 001 and the managed Mastra upgrade runbook: keep the iPix-owned module separate, minimize native registry imports, preserve it across Renovate and upstream sync, and verify the signed extended image, roster, guidance, tenant isolation and regression tests before proposing any pin change. STOP if the shared process cannot enforce agent-specific authorization and credential isolation.

## Core, MVP and Advanced

| Phase | Agents or logical roles | Workflows | Proposed tools | CopilotKit UI |
|---|---|---|---|---|
| Core | Chief of Staff, Brand Knowledge, Production Planner (exactly three logical roles) | Context, draft, validate, approve, save | getBrandContext, getProductionContext, calculateBudget, generatePlanDraft, validatePlan, requestApproval, getApprovedResult | Streaming, plan card, approval, history |
| MVP | Retain all Core roles; extend with approved creative, content, asset and crew capabilities per doc 12 | Brand intake, campaign, brief, shoot, asset review, product linking, content draft | researchBrand, searchBrandKnowledge, getProducts, generateCampaignDraft, generateShotList, getChannelSpecifications, calculateSchedule, analyzeAsset, getAssetMetadata, matchProducts, generateContentDraft | Shared state, editable artifacts, page context, tool rendering |
| Advanced | Retain Core and MVP roles; add approved commerce, publishing, analytics and events capabilities per doc 12 | Publishing, talent shortlist, performance, learning | getCampaignMetrics, searchTalent, detectProductionRisks, publishApprovedContent, generatePerformanceReport | Alerts, reports, dynamic surfaces |

[Doc 12 — Chief of Staff and fashion AI team](12-chief-of-staff-agent-plan.md) owns the phased role roster. Chief of Staff remains the coordinator; no separate Supervisor. Roles need not be separate registered agents. Promote only when specialist reasoning warrants it. Tool names are proposals, not claims of existing symbols. Reconcile with current code. Commerce is outside Core and requires an approved provider boundary and phase decision; a 20-product Shopify shoot is a later-phase example only. Events and contests remain separate.

## P0 priority journey

```mermaid
flowchart TD
 A[Login] --> B[Select authorized brand]
 B --> C0[Ask Chief of Staff]
 C0 --> C1[Brand Knowledge retrieves authorized context]
 C1 --> C[Production Planner receives scoped context]
 C --> D[Generate validated structured plan]
 D --> E[Review exact revision]
 E --> F{Human decision}
 F -->|Edit| D
 F -->|Reject| G[No business mutation]
 F -->|Approve| H[Server validates identity membership and revision]
 H --> I{Authorized and current}
 I -->|No| J[Reject]
 I -->|Yes| K[Idempotent durable save]
 K --> L[Read back and reopen plan]
```

Core handoff acceptance: prove Chief of Staff delegates to Brand Knowledge and then Production Planner with the same verified actor and authorized brand scope; reject missing grants, foreign context and revoked membership. Record trace evidence and no duplicate calls. Logical roles need not be separate registered agents.

Core example: plan a six-look fashion shoot within a $5,000 budget using the six-look golden fixture. No Shopify or commerce dependency. AI proposes shot list, timeline, deliverables and budget. Manager edits and approves. Server saves exactly that revision once and returns the durable result. Rejected drafts never mutate approved records.

Native suspend/resume is orchestration, not authorization. Validate input/output, recheck membership on resume, audit approver and revision, reject stale approvals and reconcile external side effects before retry. Never authorize via browser orgId, thread ID, shared token, user metadata or model output. No autonomous publishing, payment, deletion or self-approval.

## Brand Brain

Core: persistent conversation and workflow state. MVP: approved brand documents, scoped retrieval, citations and optional semantic recall. Advanced: observational memory and reviewed performance learning. Conversation memory is not business truth. Example: upload guidelines once and reuse them in briefs and asset reviews. Test Org A/B retrieval isolation and document revocation.

## Dependency-ordered implementation

| Step | Priority | Outcome | Destination to inspect | PASS / STOP |
|---|---|---|---|---|
| 1 | P0 | Reconcile IPI-1548 and existing PRs | lockfile, manifests, AGENTS.md | Exact versions and compatible CI; stop on mismatch |
| 2 | P0 | Native Planner registration and guidance | agent-mastra/ native registry and adapter; migrate verified Planner logic/tests | Role and tool guidance once per run, retained across model-request continuation without duplicate injection; stop on missing or duplicated guidance |
| 3 | P0 | Trusted identity and tenancy | existing auth, domain APIs, RLS | Org A/B denial; stop on leakage |
| 4 | P0 | Streaming and persistent history | existing adapter and storage | refresh, restart, cancellation; stop on loss |
| 5 | P0 | Real typed tools and structured plan | existing Planner tools and agents | grounded data and schema validation; stop on fake facts |
| 6 | P0 | Approval card and exact save | existing workflows, UI, RPC | edit/reject/stale/retry tests and read-back; stop on unauthorized or duplicate write |
| 7 | P0 | Core live journey | existing CI and Railway | deployed SHA, health, logs and authenticated browser evidence |
| 8 | P1 | Brand intake and Brand Brain | existing tools and knowledge integration | approved profile, citations, isolation |
| 9 | P1 | Campaign and brief | existing workflow registry | approved campaign and brief |
| 10 | P1 | Shoot and assets | existing production logic and Cloudinary | channel-aware plan and reviewed assets |
| 11 | P1 | Product linking and content | provider APIs and existing UI | actual product link and editable drafts |
| 12 | P1 | MVP live journey | existing CI and Railway | one real brand journey end to end |
| 13 | P2 | Approved publishing | existing Postiz integration if verified | exact approved payload, provider receipt, reconciliation |
| 14 | P2 | Analytics and learning | existing metrics APIs | grounded report, reviewed learning |
| 15 | P2 | Proactive intelligence | native scheduling or compatible Mastra harness | bounded jobs, restart/retry and no unauthorized writes |

Before implementation read live Linear, AGENTS.md, engineering rules, relevant skills; Graphify before broad reading; inspect worktrees and origin/main. Read API/migration and design guidelines as applicable. Pin exact example commit and source symbol; inspect installed types. Use COPY+CLEAN / ADAPT / REFERENCE ONLY / DROP. Do not create duplicate tasks. One issue per PR, existing Bun scripts, focused tests first. Require approval for production migrations and merge.

## Official references and reuse instructions

### OpenBot and UI

| URL | Instruction |
|---|---|
| https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md | Preserve native boundaries |
| https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md | Compare Railway deployment |
| https://github.com/CopilotKit/OpenBot/tree/main/agent-mastra | ADAPT native shared registry and HTTP server; pin compatible source |
| https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md | Verify guidance once per run, retained across continuation without duplicate injection; upstream identifies @ag-ui/mastra 2.1.0 as first run-guidance release, not an iPix version pin |
| https://github.com/CopilotKit/OpenBot/releases | Verify compatible release |
| https://github.com/ag-ui-protocol/ag-ui/tree/main/integrations/mastra/typescript | Inspect adapter receiver |
| https://mastra.ai/integrations/agentic-ui/copilotkit | ADAPT integration |
| https://docs.copilotkit.ai/mastra | ADAPT native UI |
| https://docs.copilotkit.ai/mastra/human-in-the-loop/index | ADAPT approval rendering |
| https://docs.ag-ui.com/ | Verify stream events |
| https://mastra.ai/docs/v0/frameworks/agentic-uis/copilotkit | Historical only |

### Core

| URL | Instruction |
|---|---|
| https://mastra.ai/docs/agents/tools | Typed tools |
| https://mastra.ai/docs/agents/structured-output | Validate drafts |
| https://mastra.ai/docs/agents/human-in-the-loop | Native approval |
| https://mastra.ai/docs/agents/resumable-streams | Recover stream |
| https://mastra.ai/docs/agents/guardrails | Validate model behavior |
| https://mastra.ai/docs/agents/processors | Only missing context or validation |
| https://mastra.ai/docs/workflows/workflow-state | Typed execution state |
| https://mastra.ai/docs/workflows/control-flow | Static branching |
| https://mastra.ai/docs/workflows/agents-and-tools | Reuse tools |
| https://mastra.ai/docs/workflows/snapshots | Persist progress |
| https://mastra.ai/docs/workflows/suspend-and-resume | Resume exact run |
| https://mastra.ai/docs/workflows/human-in-the-loop | Approval steps |
| https://mastra.ai/docs/memory/message-history | Restore history |
| https://mastra.ai/docs/memory/multi-user-threads | Isolate ownership |
| https://mastra.ai/docs/storage | Reuse storage |
| https://mastra.ai/docs/auth/agent-identity | Verify identity propagation |
| https://mastra.ai/docs/auth/simple-auth | REFERENCE ONLY: static token for service-to-service ingress, never end-user or tenant authorization. Follow the [trusted identity and Supabase authorization contract](database/03-Supabase-business-schema-plan.md) and [Phase 2 identity guidance](phase-2-upgradeable-architecture.md#step-3--p0-prove-identity-and-data-access-decide-profile-service); fail closed without verified actor and current membership. |
| https://mastra.ai/docs/guides/authentication-identity | Trusted server identity |
| https://mastra.ai/docs/guides/context-engineering | Relevant brand context |

### MVP

| URL | Instruction |
|---|---|
| https://mastra.ai/docs/knowledge/scopes-and-access | Scope brand retrieval |
| https://mastra.ai/docs/knowledge/agents-and-tools | Authorized retrieval |
| https://mastra.ai/docs/knowledge/pinned-context | Approved guidelines |
| https://mastra.ai/docs/knowledge/sequences | Evaluate ingestion |
| https://mastra.ai/docs/knowledge/search | Search knowledge |
| https://mastra.ai/docs/knowledge/load-your-content | Import documents |
| https://mastra.ai/docs/knowledge/importers | Reuse ingestion |
| https://mastra.ai/docs/studio/knowledge | Inspect retrieval |
| https://mastra.ai/docs/memory/semantic-recall | Relevant history |
| https://mastra.ai/docs/memory/memory-processors | Control context |
| https://mastra.ai/docs/connections/mcp | Authorized connectors |
| https://mastra.ai/docs/guides/mcp-authentication-authorization | Secure connectors |
| https://mastra.ai/docs/skills | Fashion instructions |
| https://mastra.ai/docs/subagents | Bounded delegation |

### Advanced

| URL | Instruction |
|---|---|
| https://mastra.ai/docs/workflows/dynamic-workflows | Adapt campaign steps |
| https://mastra.ai/docs/workflows/time-travel | Development replay only |
| https://mastra.ai/docs/harness/durable-agents | Evaluate crash recovery |
| https://mastra.ai/docs/harness/background-tasks | Bounded long jobs |
| https://mastra.ai/docs/harness/goals | Bounded goals |
| https://mastra.ai/docs/harness/schedules | Scheduled reports |
| https://mastra.ai/docs/harness/agent-controller | Evaluate run control |
| https://mastra.ai/docs/memory/observational-memory | Preference learning |
| https://mastra.ai/docs/guides/multi-agent-systems | Coordinate specialists |
| https://mastra.ai/docs/signals/thread-streams | Evaluate progress delivery |
| https://mastra.ai/docs/browser | Competitor research |
| https://mastra.ai/docs/channels | Additional channels |
| https://mastra.ai/docs/connections/sdk-agents | External specialists |
| https://mastra.ai/reference?list=acp | Interoperability only if needed |

### Deployment and tests

| URL | Instruction |
|---|---|
| https://mastra.ai/docs/server/server-adapters | Preserve integration |
| https://mastra.ai/docs/server/mastra-client | Reuse SDK |
| https://mastra.ai/docs/deployment/mastra-server | Verify Railway |
| https://mastra.ai/docs/deployment/workers | Evaluate workers |
| https://mastra.ai/docs/auth/workers | Protect workers |
| https://mastra.ai/docs/studio/deployment | Protected development tooling |
| https://mastra.ai/docs/studio/editor | Inspect behavior |
| https://mastra.ai/docs/studio/auth | Protect Studio |
| https://mastra.ai/docs/studio/observability | Trace failures |
| https://mastra.ai/docs/guides/build-an-eval-loop | Evaluate groundedness |
| https://mastra.ai/docs/guides/testing-stateful-agents | Test continuation |

### Examples and templates

| URL | Instruction |
|---|---|
| https://github.com/orgs/mastra-ai/repositories | Discover maintained repos |
| https://github.com/mastra-ai/mastra/tree/main/templates | Find templates |
| https://github.com/mastra-ai/mastra/tree/main/examples | Find examples |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra | ADAPT streaming and UI; no second runtime |
| https://github.com/CopilotKit/CopilotKit/tree/main/examples/canvas/mastra | ADAPT editable artifacts; no standalone frontend |
| https://github.com/mastra-ai/mastra/tree/main/examples/agent | ADAPT agent and tools; drop demo data |
| https://github.com/mastra-ai/mastra/tree/main/templates/template-company-knowledge | ADAPT ingestion and citations; no duplicate vector DB |
| https://github.com/mastra-ai/mastra/tree/main/templates/template-chat-with-pdf | ADAPT guideline extraction |
| https://github.com/mastra-ai/mastra/tree/main/templates/template-deep-search | ADAPT bounded research |
| https://github.com/mastra-ai/mastra/tree/main/examples/evals-with-memory | ADAPT memory tests |
| https://github.com/mastra-ai/mastra/tree/main/examples/durable-agents | REFERENCE recovery |
| https://github.com/mastra-ai/mastra/tree/main/templates/template-agent-harness | REFERENCE only; no second platform |
| https://github.com/mastra-ai/mastra/tree/main/templates/template-browser-agent | REFERENCE controlled research |
| https://github.com/mastra-ai/mastra/tree/main/templates/template-customer-feedback-summarization | ADAPT feedback analysis |

## Verification and release gates

- [ ] Authenticated streaming, role and guidance continuation.
- [ ] Org A/B isolation across tools, memory, knowledge, approvals, Cloudinary media references and Supabase approved-plan save/read-back. With two real QA identities, verify own assets and saved plans are accessible, foreign asset references/delivery and direct plan reads/writes are denied, including after revocation and reload; no leaked media URL or unauthorized business mutation.
- [ ] Refresh, restart, cancellation and retry.
- [ ] Structured output and interactive card.
- [ ] Edit, approve, reject, stale revision and replay.
- [ ] One durable business result, audited and read back.
- [ ] Focused tests, lint, types, build, authenticated browser journey.
- [ ] Exact deployed SHA, Railway health and logs.

## Evidence and limitations

Merged IPI-1489 PR #83 corrects the engineering rules. This plan follows the owner-directed target; implementation acceptance remains pending. Public upstream agent-framework documentation and Mastra example/template directory listings were inspected during planning. Mastra Docs retrieval confirmed native tool suspension and background task resumption. Individual links and exact example commits are not all validated. Live Linear reconciliation, local worktrees, installed versions, Supabase schema and Railway runtime remain unverified. Before marking implementation tasks Ready, map existing Linear issues to the steps above, pin exact references and identify missing acceptance evidence. Older PRDs are business references, not current runtime architecture. This documentation does not implement or deploy functionality. Proposed decisions: Planner-first, specialist roles before separate agents, defer publishing and harness until verified need.
