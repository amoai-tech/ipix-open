# Approve and save a photoshoot (IPI-1495)

**Purpose:** A producer reviews the exact AI-generated shoot revision, explicitly approves it, and saves one canonical shoot. AI can propose and explain; it cannot approve or execute the save.

**Example:** A producer reviews a six-look, 24-image Maaji shoot with a USD 5,000 ceiling. The producer may edit or reject it. Only the exact approved revision may be saved, once.

**Scope:** Design and implementation gate. This document does not authorize merge, migration, staging writes, production changes or deployment.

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
- `app/src/lib/copilot/approval-tools.tsx` uses installed `@copilotkit/react-core/v2` `useFrontendTool` and `InlineApproval`, but its current purpose is computer-step approval (`runComputerStep` / `ComputerStepOutcome`), not photoshoot business approval. `server-owned-interrupts.ts` handles server-held computer/sign-in/takeover interrupts. Reuse the installed API patterns only after proving their domain fit; do not repurpose the computer approval component as shoot review or drop in generic `useHumanInTheLoop` / `useInterrupt` examples. A shoot-specific native review surface is still unverified.
- Installed versions read from current package manifests: OpenBot v1.3.1, `@copilotkit/react-core` 1.92.0, `@ag-ui/mastra` 2.1.1, `@mastra/core` 1.89.0 and Zod 4.6.7.

**Correct prototype scope:** prove OpenBot's native remote-Mastra route reaches `production-planner`, that its trusted authorizer binds the real actor/org/thread and provides only authorized readers, and that structured `composeShootPlan` output reaches an approved native UI surface. No shoot-specific review component has been verified on current main. If none exists, add one reusable shoot-review component within the existing native UI/catalog boundary; do not repurpose computer-step approval UI or create a second approval engine. Do not build a separate MCP handoff unless the installed native transport demonstrably requires it. Proposal persistence remains a separate least-privilege database design gate; the current shared MCP process must not receive a secret key.

## Correct user journey

```mermaid
flowchart TD
  A[Producer requests a shoot] --> B[Mastra creates draft]
  B --> C[Server validates and stages exact revision]
  C --> D[OpenBot native review UI]
  D --> E{Human decision}
  E -->|Reject| F[Record rejection; no shoot write]
  E -->|Edit| G[Create a new revision]
  G --> D
  E -->|Approve| H[Server verifies first-party actor and current membership]
  H --> I[Validate exact approval ID, revision and plan hash]
  I --> J[Existing save-once RPC]
  J --> K[Read saved shoot back]
  K --> L[Show canonical saved result]
```

The diagram is the target flow, not evidence that the journey currently works.

## Proposal staging — resolve the secret-key finding

**Do not add the Supabase secret/service-role key to the shared `supabase/functions/mcp` process.** That process serves multiple tools; a shared privileged client would expand the blast radius.

Preferred design to validate with the database owner:

1. Add a narrowly scoped proposal-only RPC in the non-exposed `ipix_private` schema, exposed only through a small `public` invoker wrapper if the Data API requires it.
2. The privileged function derives the actor from `auth.uid()`; it must not accept `p_staged_by` from the caller.
3. Permit authenticated OpenBot app tokens to submit proposals only. Require a permanent user and current owner/editor membership for the selected brand.
4. Enforce a server-generated workflow/run ID bound to actor and brand; never accept an AI-selected ID as the identity boundary.
5. Deduplicate identical retries; do not silently supersede a still-pending revision. Enforce expiry, payload size and per-user/per-brand rate limits.
6. Revoke execution from `public` and `anon`; grant only the intended authenticated role. Pin `search_path = ''`, fully qualify object names and test the effective grants.
7. Keep decide/save unavailable to app tokens. Any migration or grant change requires database-owner review and a separate approved migration.

If this proposal-only RPC is not approved, do not work around the restriction with a secret key in the shared MCP service. Stop and return the exact blocker.

## Approval and save contract

Reuse, do not duplicate:

- `stage_shoot_plan_revision`
- `get_shoot_plan_approval`
- `decide_shoot_plan_revision`
- `save_approved_shoot`
- `get_saved_shoot`
- IPI-1551 actor-bound replay protection and PR #106

The server must bind the staged plan to the trusted actor, brand, workflow run, approval ID, revision and canonical plan hash. An edit creates a new revision and invalidates the old approval. Rejection, expiry, stale revision, foreign brand, revoked membership or invalid session must result in no shoot write.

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

## Files and ownership

| Existing destination | Responsibility | Action |
|---|---|---|
| `agent-mastra/src/mastra/ipix/planner.ts` and existing Planner modules | Produce validated draft | REUSE; no persistence authority |
| `supabase/functions/mcp/index.ts`, `tool.ts` | Existing MCP registration and caller context | ADAPT only after verifying current policy and tool contract |
| `supabase/schemas/05_shoot_functions.sql` | Existing stage/decide/save/read RPCs | REUSE; additive security change only through approved migration |
| `supabase/schemas/06_shoot_security.sql` | Function grants and RLS boundary | REUSE; least privilege |
| `app/src/lib/copilot/approval-tools.tsx` | Existing native human interaction | Verify installed API and actual UI path before editing |
| `services/ipix-consent/server.ts` | Existing sign-in/consent service | Reuse only as identity bridge if native context cannot prove first-party operator session |
| `supabase/tests/shoot.sql` and existing smoke tests | SQL authorization and save-once regression | Extend existing fixtures; no parallel test harness |

Do not assume a candidate file or hook exists on current main until confirmed. Read `AGENTS.md`, `docs/ipix/engineering-rules.md`, `docs/api-and-migrations.md`, `docs/app-guidelines.md` and `docs/design-system.md` where applicable. Verify origin/main, worktrees, installed package types and lockfile first.

## Ordered implementation and verification

1. **Design and review:** resolve PR #122 findings below; update IPI-1495 with the approved security boundary. Keep this PR documentation-only.
2. **Dependencies:** verify IPI-1551/PR #106 merged code and tests; verify PR #108 and its migration/test findings. Keep IPI-1495 blocked on unresolved P0 security/budget defects.
3. **Native handoff prototype:** use installed OpenBot/Mastra versions to prove the full structured Planner result reaches the native proposal/review component. Record exact API, type and correlated trace. The UI response alone must not authorize writes.
4. **Identity proof:** demonstrate the native user's real first-party identity at the decision endpoint. Test signed-out, app-token, anonymous, viewer, revoked and foreign-tenant denial. STOP if no secure proof exists.
5. **Smallest implementation:** create one isolated worktree from verified `origin/main`; reuse the existing components and RPCs. Add only the approved missing proposal/identity bridge. No new approval engine or duplicate save.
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
| Human edits plan after review | New revision; fresh approval required |
| Human rejects | Rejection recorded; zero shoot rows |
| AI or app token attempts decide/save | Denied |
| Native approve click without verifiable first-party session | Denied |
| Foreign brand, viewer, anonymous, revoked or banned user | Denied |
| Same authorized actor retries same approved request | Same canonical shoot ID |
| Different actor or changed request retries | Denied |
| Lost response, refresh or restart | Recover same pending/approved revision; no duplicate shoot |
| Two organizations use the workflow | No cross-tenant read or write |

## Official references

- OpenBot v1.3.1 configuration: https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/configuration.md
- OpenBot v1.3.1 agent frameworks: https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/agent-frameworks.md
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
- [ ] Native Planner-to-MCP structured handoff proven.
- [ ] Human review UI is native; decision endpoint independently verifies first-party actor and current membership.
- [ ] Rejection/stale/foreign/app-token paths produce zero shoot writes.
- [ ] Concurrent retries and lost responses produce one canonical shoot.
- [ ] Authenticated staging journey, refresh/restart and Org A/B isolation pass.
- [ ] Exact SHA, test commands/results, CI, deployed digest and read-back evidence recorded in Linear.

**Status rule:** documentation, merged code, applied migration, staging deployment and production verification are separate states. Mark only the state supported by evidence.