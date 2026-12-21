# 16 — Optional NVIDIA models for the iPix Production Planner

**Current plan — 2026-12-21.** Linear is authoritative. NVIDIA access remains blocked (historical HTTP 403/404); no current live certification. Preserve the existing OpenAI default. Use one native `agent-mastra/` runtime; `services/ipix-planner/` is migration and temporary rollback source only.

## Execution order

| Step | Existing task / PR | Acceptance |
| --- | --- | --- |
| 1 | [IPI-1557](https://linear.app/amo100/issue/IPI-1557) | Verify authorized credential source and exact catalogue IDs; stop on 403/404 |
| 2 | [IPI-1550](https://linear.app/amo100/issue/IPI-1550), [IPI-1552](https://linear.app/amo100/issue/IPI-1552) | Verify installed versions and native Planner registry; reuse model passes |
| 3 | [PR 48](https://github.com/amoai-tech/ipix-open/pull/48), [PR 65](https://github.com/amoai-tech/ipix-open/pull/65) | Adapt only missing optional provider configuration and native routing; no duplicate gateway |
| 4 | [IPI-1514 / PR 62](https://github.com/amoai-tech/ipix-open/pull/62) | Adapt audited QA to native runtime; offline tests first; bounded authorized live certification |
| 5 | [IPI-1558](https://linear.app/amo100/issue/IPI-1558) | Two individually certified models, actual routing, streaming, Stop, refresh, renewal, mobile and tenant isolation |

```mermaid
flowchart TD
 A[Native model picker] --> B[Native model pass]
 B --> C[Single private Mastra runtime]
 C --> D[Optional NVIDIA]
 C --> E[Existing OpenAI default]
 C --> F[Planner tools]
 F --> G[Human approval]
 G --> H[Supabase]
```

## Implementation and verification

- Inspect `agent-mastra/src/mastra/index.ts`, `shared/model-pass.ts` and the native settings gateway card before adapting PR 65. MDE [SAN-1895](https://linear.app/amo100/issue/SAN-1895) is a reference, not proof of certification. Preserve trusted identity and per-Bot permissions.
- Verify raw NVIDIA IDs against the authorized catalogue; Mastra router IDs prepend the provider namespace to the raw ID. Do not guess model names. Test Super VL and Lightning candidates independently after access is confirmed.
- PR 62 current inspected profile uses temperature 1 and top_p 0.95; the old temperature-zero finding is historical. Do not change parameters without evidence. Separate missing tool call, invalid arguments, missing tool result and invalid draft. Record exact revision, model, request count, timings and outcome; never log credentials.
- Reuse offline guards and tests, including cancellation of an active stream rather than an already completed response. No paid inference without explicit approval. Synthetic data and isolated memory only until identity/RLS gates pass. No autonomous durable writes; exact revision approval and idempotent save required.
- Current evidence: PR 62 commit `4f47927d8` focused tests 11 passed, 0 failed, 18 assertions; three review threads resolved. Human reapproval and CI pending. Public staging health 200 is not model certification.

## References

- [OpenBot agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md) — reference native routing; pin to installed release before implementation.
- [Mastra NVIDIA](https://mastra.ai/models/providers/nvidia) — router identifiers.
- [NVIDIA Lightning API](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference) — hosted request parameters.
- [Streams standard](https://streams.spec.whatwg.org/) — cancellation semantics.
- [CopilotKit Mastra](https://docs.copilotkit.ai/mastra) — interactive tool and streaming integration.
- [Railway health checks](https://docs.railway.com/deployments/healthchecks) — verify exact deployed revision separately.

## Historical snapshot

The previous December 19 plan is preserved in Git history at `6941a2c6c`. Its test counts, architecture assumptions, temperature finding and deployment status are historical, not current acceptance evidence.
