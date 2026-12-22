# Native OpenBot–Mastra integration

Scope: [IPI-1552](https://linear.app/amo100/issue/IPI-1552). Documentation only; no runtime activation or production authorization. Recheck current main, installed packages and deployed image before implementing.

## Official OpenBot reference

The following upstream section is reproduced from [OpenBot v1.3.1 agent frameworks](https://github.com/CopilotKit/OpenBot/blob/78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5/docs/agent-frameworks.md#mastra). Its relative trusted-path link is expanded to the pinned source. This describes the example, not proof of iPix implementation.

### With `@ag-ui/mastra` 2.1.0 or later

Install [`@ag-ui/mastra` 2.1.0](https://www.npmjs.com/package/@ag-ui/mastra/v/2.1.0) or later. It
reads the two context entries itself and declares that it does
([@ag-ui/mastra: per-run guidance](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md#per-run-guidance)).
Then [give OpenBot a trusted path](https://github.com/CopilotKit/OpenBot/blob/78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5/docs/agent-frameworks.md#give-openbot-a-trusted-path).

**A Mastra server, connected as Mastra.** Add `mastraRunGuidanceProcessor` to the agent's
`inputProcessors`, run each request through `withMastraRunGuidanceAuthority` once your server has
authenticated it, and mount `registerMastraRunGuidanceCapabilities(agentId)` behind the same
authentication as its run routes, all from `@ag-ui/mastra/run-guidance`. OpenBot reads that
declaration through `@ag-ui/mastra` with the Bot's key, and then sends the role and the tool
guidance as the two context entries, with no system message for either. The native example reads
the same two settings as LangGraph's:

- `AG_UI_GUIDANCE_TOKEN`: the token it checks. Put `Bearer <token>` in the Bot's **Key**.
- `AG_UI_TRUSTED_INGRESS=true`: on an instance only OpenBot can reach. Leave the Key empty.

For a public instance beside OpenBot's restricted one, run it twice, each from its own folder so
each keeps its own memory. `$mastra_entry` is the built example's `.mastra/output/index.mjs`:

```sh
# Public, behind your public reverse proxy.
MASTRA_HOST=127.0.0.1 PORT=4111 AG_UI_GUIDANCE_TOKEN= \
  AG_UI_TRUSTED_INGRESS=false AG_UI_RUN_GUIDANCE=true node "$mastra_entry"
```

```sh
# For OpenBot only. Restrict who can reach port 4112 before you start it.
MASTRA_HOST=127.0.0.1 PORT=4112 AG_UI_GUIDANCE_TOKEN= \
  AG_UI_TRUSTED_INGRESS=true AG_UI_RUN_GUIDANCE=true node "$mastra_entry"
```

Choose **Mastra** in New Bot and give the restricted instance's base address, here
`http://127.0.0.1:4112`
([public and keyless private instances](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md#public-and-keyless-private-instances)).

**Your own server, serving a `MastraAgent` over AG-UI.** Pass `runGuidance: { trusted }` to the
`MastraAgent`, with `trusted` true only when your server checked the caller's key or the request
came in on the restricted listener. Serve the bridge's `getCapabilities()` JSON at
`GET <endpoint>/capabilities` behind the same authentication as the run. Choose
**An agent you already run** in New Bot.

## iPix baseline and reuse decisions

Inspected main `e91c1e7dd70218f4fd39b1c3ef1676994ebf92d8`: `agent-mastra/package.json` and `bun.lock` declare AG-UI Mastra 2.1.1, Mastra Core 1.89.0, CLI 1.43.0 and deployer 1.91.0. These are source pins, not deployed-version evidence. Inspect the actual bundled adapter and its exports before changing dependencies.

- **ADAPT** [native harness at v1.3.1](https://github.com/CopilotKit/OpenBot/tree/78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5/agent-mastra): retain the plain Mastra server and native discovery in `agent-mastra/src/mastra/index.ts`. The current iPix registry includes `openbot` and Production Planner (merged [PR 91](https://github.com/amoai-tech/ipix-open/pull/91)). No second server or CopilotKit Runtime endpoint.
- **ADAPT** [AG-UI per-run guidance](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md#per-run-guidance): current `buildOpenBotInstructions` consumes role and tool entries and rejects duplicates; current capability route is for the generic agent. Verify Planner discovery and actual authority handling. The upstream example's processor is an alternative to the existing receiver, not an additional receiver. Replace only after compatibility and regression proof.
- **ADAPT** existing `carriesTheServerToken` middleware: current main checks `MANAGED_AGENT_TOKEN` via `x-openbot-agent-token`. [PR 94](https://github.com/amoai-tech/ipix-open/pull/94) owns Bearer support; verify its current state. Preserve managed authentication and fail-closed behavior. Authenticate discovery and run routes consistently. Reject missing, wrong or conflicting credentials; do not log them. Do not enable keyless ingress merely because a hostname is private.
- **REFERENCE** [Mastra docs](https://mastra.ai/docs), [CopilotKit integration examples](https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra), [native approvals](https://docs.copilotkit.ai/mastra/human-in-the-loop/index): reuse existing streaming, tools, memory and approval mechanisms. Do not copy example credentials or create parallel infrastructure.

## Security and Railway

Service authentication proves the caller is trusted to reach Mastra, not that a customer may access a brand. Verify signed run identity and current server-side membership, scope tools and resources to that actor, enforce Supabase RLS and reject before inference or data access when authorization is missing. Planner currently defaults to denial until its trusted authorizer is supplied. Never grant access from browser orgId, thread ID, model text or a shared service token. Keep credentials out of model context. See [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

Use one private native Mastra service per environment, separate QA and production memory, and the existing Railway deployment pipeline. Follow [private networking](https://docs.railway.com/guides/private-networking) and [Wait for CI](https://docs.railway.com/deployments/github-autodeploys#wait-for-ci). Verify actual private DNS and configured port from OpenBot, health, authenticated discovery, signed image digest and deployed source SHA. A loopback example is not a cross-service Railway address. Health alone is not authenticated inference proof. No public Mastra endpoint or production change without approval. Reuse [PR 65](https://github.com/amoai-tech/ipix-open/pull/65) for model gateway work; verify selected NVIDIA model and no unintended fallback.

## Regression and authenticated acceptance

Reuse `agent-mastra/src/mastra/index.test.ts`, `agent-mastra/src/mastra/ipix/planner.test.ts`, `agent-mastra/src/mastra/ipix/planner-eval.test.ts` and existing CI. Inspect actual test commands and installed types; run focused tests before build. Record exact SHA, commands, outcomes and sanitized evidence. These are required future runtime checks, not results of this documentation change.

- [ ] Valid managed and supported Bearer credentials pass; missing, invalid and conflicting credentials fail; capabilities and run routes share the boundary.
- [ ] Role and granted-tool guidance appear exactly once in initial model input and after tool-result continuation; forged or duplicate guidance cannot widen grants. Generic Bot and Planner both work without duplicate processors.
- [ ] Authenticated QA operator discovers Planner, streams a shoot draft, receives tool results, stops and resumes where supported; verify actual selected model and budget regression.
- [ ] Two real QA identities prove own-brand access and cross-tenant denial, including swapped resources, revoked membership and concurrent requests. No production data or memory writes.
- [ ] Human edits, rejects or approves the exact revision; rejection writes nothing, retry saves once, refresh/restart reads the same durable result. No autonomous publish/pay/delete.
- [ ] Exact signed staging image, health, private connectivity, logs and required CI verified; rollback documented. STOP on missing identity, storage isolation, guidance authority or approval proof. Do not mark runtime complete from docs or fixtures.

Example: a fashion producer requests six outfits for a shoot. The Planner streams a budgeted draft using authorized references; the producer edits and approves it. Only the exact approved revision is saved once after server validation.
