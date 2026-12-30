# IPI-1493 — Production Planner compute core

> **Historical (PR #17, 16 Dec 2026).** This describes `services/ipix-planner/`, now migration source and temporary rollback only. The current Planner is in `agent-mastra/src/mastra/ipix/`; follow [ADR 001](adr/001-migrate-ipix-into-openbot.md) and the [engineering rules](engineering-rules.md). The validation and budget rules below remain useful as requirements; check them against the current code and tests.

- **Purpose:** One private Mastra specialist, `production-planner`, for the existing Production Assistant. It turns a verified request and trusted references into a structured, reviewable shoot draft and never saves or approves it.
- **Status:** Draft implementation for PR #17. Deterministic compute and isolated native streaming are verified with synthetic fixtures only. Real customer identity and authorized Supabase readers, durable approval/save, Chief of Staff handoff and staging deployment remain unverified dependent work.
- **Owner:** IPI-1493. Dependencies: IPI-1492 and IPI-1494 (authorization and readers), IPI-1495 (exact-revision approval and save), IPI-1541 (native Chief of Staff handoff), IPI-1542 (private staging deployment).
- **Source snapshot:** 2026-12-16, `docs/ipix/13-planner-core.md` on `feat/ipi-1493-planner-core` (PR #17). See the PR for the exact head commit and CI evidence.
- **References:** [PR #17](https://github.com/amoai-tech/ipix-open/pull/17) · [IPI-1493](https://linear.app/amo100/issue/IPI-1493) · [ADR 001](adr/001-migrate-ipix-into-openbot.md) · [OpenBot v1.2.22 Mastra harness](https://github.com/CopilotKit/OpenBot/tree/v1.2.22/agent-mastra) · [AG-UI Mastra integration](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md) · [Mastra tools (moving documentation reference; verify against the installed Mastra Core 1.89.0)](https://mastra.ai/docs/agents/tools)

## Implemented in this PR

- Deterministic planning tools in `services/ipix-planner/src/planning.ts`: `recommendShootType`, `planDeliverables`, `generateShotListDraft` and `estimateShootBudget`.
- Composition in `compose-shoot-plan.ts`: bounded input validation, explicit `rates` pass-through for non-USD currencies, nested tool-result validation, model-origin suggestions never promoted to operator confirmations, trusted-reference validation before shot construction, and cancellation checks between readers.
- Canonical validation in `plan-schema.ts` and `product-ref.ts`: one shared completion rule, trimmed non-empty confirmed fields, required confirmed `shootName`, optional `brief` (a confirmed brief is preserved; omitting it does not block completion), UUID and deliverable-link checks, bounded collections and text lengths.
- Shared limits and the assets-per-shot constant in `planning-types.ts`; trusted references require UUID IDs and bounded tags.
- Native service in `src/mastra/index.ts`: one native Mastra agent, one native AG-UI guidance receiver, bounded request body and native message/request-context envelopes, protected discovery, request-scoped readers, bound thread/resource targets, fail-closed default grant and Stop cancellation into readers.
- Service-local `Dockerfile`, manifest, lockfile and CI checks already exist; this PR adapts and verifies them instead of adding another harness.

## Native service contract

Pinned runtime versions in `services/ipix-planner/package.json`: Mastra Core 1.89.0, Mastra CLI 1.43.0, `@ag-ui/mastra` 2.1.0, `@mastra/client-js` 1.65.0, `@ai-sdk/openai` 4.0.109 and Zod 4.6.7. The build and local verification both use Bun 1.4.5.

The Bot Key authenticates protected discovery (`/api/agents` and capabilities); `GET /health` is intentionally public. A separate trusted server adapter must verify membership and supply per-request readers, trusted guidance, gateway credentials and the authorized thread and resource. The default exported service (`createPlanner(() => null)`) rejects every live run with HTTP 403 until that adapter exists. No conversation store, customer read or save tool is configured.

The `composeShootPlan` tool returns the validated `ShootPlan` shape (draft status, deliverables, shot list, source references, budget estimate, missing inputs, assumptions and warnings) for the Chief of Staff to consume through the existing Production Assistant. Native handoff wiring remains IPI-1541.

## Verification

Run from the repository root:

```bash
bun install --frozen-lockfile
bun install --cwd services/ipix-planner --frozen-lockfile
bun test services/ipix-planner/src
bunx tsc -p services/ipix-planner/tsconfig.json
docker build -f services/ipix-planner/Dockerfile -t ipix-planner:local .
```

Check the container on port 4213. `GET /health` returns 200. `GET /api/agents` and `GET /production-planner/capabilities` require a bearer Bot Key. Missing or wrong keys return 401; a service-only stream returns 403. The service does not grant business access from the Bot Key alone.

The isolated native test uses a loopback model gateway, validates guidance exactly once on both model calls (including the tool-result continuation), checks the native tool result and final event, and verifies Stop cancels the upstream gateway request and prevents later reference reads. The real native client envelope is checked before the bounded schema is applied, including the Mastra continuation message parts (`tool-call` and `tool-result`).

### Deterministic Maaji fixtures

- **Model-origin request** (`shopify` + `instagram_feed`, six named looks, `shootName: "Maaji"`, budget ceiling USD 5,000, model-supplied `shootType: "ecommerce_pdp"`): the independent recommender ties across `ecommerce_pdp`, `editorial`, `lookbook`, `campaign` and `packshot`, so the shoot type stays `needs_input`; the model suggestion is reported as a warning and not confirmed. Actual deterministic result: **20 proposed assets**, **4 sourced Shopify shots**, missing looks 5 and 6, missing `instagram_feed` coverage, and **USD 4,590** (12 assets × USD 45 post = USD 900; under the USD 5,000 ceiling). Status stays `needs_input`.
- **Operator-confirmed shoot type** (`shootType: "ecommerce_pdp"` from the operator path): the explicit choice overrides the recommender with a warning; result: **22 proposed assets**, **5 sourced shots**, missing look 6 and `instagram_feed` coverage, **USD 4,680** estimated budget. Status stays `needs_input` until the remaining details are confirmed.

A missing optional brief does not block an otherwise complete plan; a confirmed brief is preserved. Empty trusted references produce no shots and no complete budget. One synthetic Shopify reference covers five of six named looks; the draft explicitly reports the missing look instead of inventing coverage. Foreign currencies require all four explicit rates; USD defaults are never relabelled. A fractional equipment rate such as USD 1.49 is preserved exactly. Historical shot counts and estimates are not acceptance criteria; the values above are the current deterministic fixture output.

This is compute, native-transport and isolated-fixture evidence, not authenticated approval/save proof or production readiness.

## Next product slice

IPI-1491, IPI-1492 and IPI-1504 gate tenant identity. IPI-1494 owns real authorized readers. Before activation, verify cross-actor denial, the live guidance contract, Stop, continuation and the signed-in customer journey in approved staging under IPI-1542. Roll back by reverting the service change before activation.

IPI-1508/1509: reuse `app/src/lib/copilot/a2ui.ts` (standard catalog and Breakdown) and `app/src/routes/_authed/_app/index.tsx` (existing workspace and composer). Render the plan's objective, deliverables, reference-backed shots, estimated budget and missing inputs. Reuse the same ShootPlan contract; do not create another Planner or use editable UI as authorization.

IPI-1495: use the existing approval and save migrations from IPI-1084/1083. Review the exact revision, revalidate server-side and persist once; do not wire writes before tenant identity and approval gates pass.
