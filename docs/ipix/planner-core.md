# IPI-1493 — Production Planner compute core

The private Mastra service registers one specialist, `production-planner`, for the existing Production Assistant. The deployed OpenBot workspace has not been changed. The default service allows health and protected discovery only. Even a valid Bot Key receives HTTP 403 for runs until a trusted actor adapter is connected.

## Source and changes

- COPY: https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/tools/planning-types.ts and https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/tools/plan-schema.ts — existing result and shoot plan schemas; adapt import paths only.
- COPY: https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/lib/shoot/shot-list-from-references.ts and https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/lib/commerce/product-ref.ts — existing shot reference ranking and commerce identity contract.
- ADAPT: https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/tools/planning.ts — four existing tools; replace Next.js request-cookie reader with mandatory server-side reader injection.
- ADAPT: https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/src/mastra/tools/compose-shoot-plan.ts — same composition engine; explicitly pass trusted reference readers, validate input, fail when required tools are unavailable. Do not copy the old Next.js authorization client or register tools with browser-supplied reference authority.

## Native service

[OpenBot v1.2.22 harness](https://github.com/CopilotKit/OpenBot/tree/73e904cee35dc2b8fe6c3a24f1500d073848ba38/agent-mastra) is reference only. The service uses Core 1.89.0, CLI 1.43.0, Zod 4.6.7 and the native AG-UI 2.1.0 guidance processor. Keep one receiver and use Mastra’s own stream. The generic harness stays unchanged.

The Bot Key authenticates the caller for discovery. A separate server adapter must verify membership and supply per-request readers, trusted guidance, gateway credentials and the authorized thread and resource. The test supplies an isolated grant and a loopback model. No conversation store or save tool is configured.

## Verification

Run from the repository root:
```bash
bun install --frozen-lockfile
bun install --cwd services/ipix-planner --frozen-lockfile
bun test services/ipix-planner/src
bunx tsc -p services/ipix-planner/tsconfig.json
docker build -f services/ipix-planner/Dockerfile -t ipix-planner:local .
```

Check the image on port 4213. GET /health returns 200. GET /api/agents and GET /production-planner/capabilities require a bearer Bot Key. Require 401 for missing or wrong keys and 403 for a service-only stream. Stop if a key grants business access.

The Maaji fixture adds Instagram Feed to Shopify. It estimates USD 4,680 for 22 assets under a USD 5,000 ceiling. Only five Shopify shots are sourced. Look six and Instagram coverage remain missing. Model suggestions stay unconfirmed. Other currencies require explicit rates.

Synthetic six-look Shopify request produces 12 proposed assets, 5 draft shots from a single synthetic reference, and a USD 4,230 estimated budget. It is intentionally incomplete: the shots do not establish complete six-look coverage, and missing production fields stay needs_input. Empty references produce no shots or complete budget. The draft explicitly reports each uncovered named look and remains needs_input; no invented shots or coverage claims. No live references or market pricing were asserted. Post-production uses all 12 proposed assets (12 × USD 45 = USD 540) instead of the earlier 15-asset heuristic. The five sourced shots cover five different named looks. Explicit shoot type clears recommender gaps; blank names fail validation before reads. The plan preserves confirmed shootName and brief as required by the existing save contract; missing values stay needs_input. This is compute evidence, not authenticated approval/save proof.

## Next product slice

IPI-1491, IPI-1492 and IPI-1504 gate tenant identity. IPI-1494 owns real authorized readers. Before activation, verify cross-actor denial, the live guidance contract, Stop, continuation and the signed-in customer journey in approved staging under IPI-1542. Roll back by reverting the service change before activation.

IPI-1508/1509: reuse app/src/lib/copilot/a2ui.ts (standard catalog and Breakdown), and app/src/routes/_authed/_app/index.tsx (existing workspace and composer). Render the plan's objective, deliverables, reference-backed shots, estimated budget and missing inputs. Reuse the same ShootPlan contract; do not create another Planner or use editable UI as authorization.

IPI-1495: use the existing approval and save migrations from IPI-1084/1083. Review the exact revision, revalidate server-side and persist once; do not wire writes before tenant identity and approval gates pass.
