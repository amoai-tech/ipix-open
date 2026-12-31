---
name: copilotkit
description: "Use for OpenBot generative UI, streamed proposals, OPENBOT_UI/A2UI, editable shot-list tables, shot cards and gallery rendering. Covers CopilotKit v2 chat, AG-UI streaming, thread state, frontend tools, in-chat approvals and runtime debugging."
---

# CopilotKit — reuse existing OpenBot generative UI

Use the existing React/Vite app and OpenBot server in [iPix Open](../README-ipix.md#architecture-status-and-ownership).

## Check the workspace first

Read [app/package.json](../../../app/package.json) for the browser, [package.json](../../../package.json) for the runtime and [bun.lock](../../../bun.lock) for workspace resolutions. Run from the checkout root with dependencies installed.

```bash
(cd app && bun -e '
for (const name of ["@copilotkit/react-core", "@ag-ui/core"]) {
  const pin = require("./package.json").dependencies[name];
  const installed = require("./node_modules/" + name + "/package.json").version;
  console.log(name, pin, installed);
  if (pin !== installed) process.exitCode = 1;
}
for (const entry of ["@copilotkit/react-core/v2", "@copilotkit/react-core/v2/generative-ui", "@ag-ui/core"])
  console.log(Bun.resolveSync(entry, process.cwd()));')
```

If dependencies are missing or differ, report the mismatch before relying on installed types. Multiple AG-UI versions can coexist. Check the app resolution even when the root lock entry looks plausible. Keep the existing v2 imports together. Package major numbers alone cannot identify the API surface. Check server imports independently.

## Trace a failing turn

1. Reproduce in an authenticated test conversation. Check the request path, status and response content type. For 401/403, check session expiry and membership. Organization headers select context and never authorize an action.
2. For a stalled reply, compare the AG-UI event sequence with tool arguments, tool results and the terminal event or pending approval. Trace one run through the existing Mastra adapter, provider and renderer. Check cancellation and reconnect before retrying. Redact cookies, tokens and private payloads.
3. For missing cards, compare the tool name, schema, component grants and renderer registration. For duplicated replies, check thread replay and pending tool calls before changing persistence.
4. Search the CopilotKit docs MCP when available or use the indexes below. Verify examples against installed types before changing code.

## External references

| Source and use | Destination and scope | Avoid | Test |
| --- | --- | --- | --- |
| [CopilotKit skill 3.2.0](https://github.com/CopilotKit/CopilotKit/blob/019f143ba2b9b4e061b84427b85dd512de7318ef/skills/copilotkit/SKILL.md) · ADAPT | `app/src/lib/copilot/provider.tsx` and `a2ui.ts` — v2 provider and native renderers | Next.js setup, a second provider or v1 imports | Run the workspace check above and [copilotkit-proposal](../evals/critical-routing.json). Expect native cards and galleries before custom UI and server validation before saving. |
| [CLI guide](https://github.com/CopilotKit/CopilotKit/blob/019f143ba2b9b4e061b84427b85dd512de7318ef/skills/copilotkit-cli/SKILL.md) · REFERENCE ONLY | `CopilotProvider` in `app/src/lib/copilot/provider.tsx` — diagnose runtime wiring | Hosted login, project linking or unverified round trips | Check the configured agent and endpoint against an authenticated test turn at `/api/copilotkit`. Expect a streamed response. |
| [CopilotKit index](https://docs.copilotkit.ai/llms.txt) · REFERENCE ONLY | `app/src/lib/copilot/approval-tools.tsx` — check frontend tool signatures | Examples for incompatible SDK versions | Compare `useFrontendTool` with installed v2 types and verify a denied action writes nothing. |
| [AG-UI index](https://docs.ag-ui.com/llms.txt) · REFERENCE ONLY | `app/src/lib/copilot/bot-agent.ts` — interpret stream events | Assuming transport completion means approval | Cancel and reconnect a test turn. Check for duplicate messages and unintended writes. |

## Reuse map

| Need | Reuse first (real source path / symbol) |
| --- | --- |
| Authenticated conversation | `app/src/lib/copilot/provider.tsx` → `CopilotProvider`, `apiUrl("/api/copilotkit")`, credentials and organization header |
| Standard cards/table/text/form | `app/src/lib/copilot/a2ui.ts` → `OPENBOT_UI`, `createGenerativeUI`, `standardUI` |
| Specialized image/gallery | `app/src/lib/copilot/gallery-registry.ts` and `gallery-tools.tsx` |
| Read-only tool display | `app/src/lib/copilot/handoff-tool.tsx` |
| Computer-step review | `app/src/lib/copilot/approval-tools.tsx` → `useFrontendTool` renders [InlineApproval](../../../app/src/components/approvals/inline-approval.tsx); **not proof** of iPix business approval |
| Browser data and layout | `openbot-data-access` and `openbot-screen-layout` (configuration screens only) |

## Workflow

1. Verify the proposed result schema, current UI surface, capabilities, and component grants. Reuse `OPENBOT_UI`/native cards before designing a custom renderer or editing the global provider.
2. Preserve partial, completed, failed, retry and reconnect states. Render **proposed ≠ persisted**; user edits must survive streaming and refresh where supported.
3. Make a specialized editable shot list only if native components cannot express the required edit/review experience. Separate rendering from authorization.
4. Keep review, edits, approval and confirmation in the same signed-in chat. No external review URL or second login. After a human decision, route the **exact approved revision** to an authenticated iPix server path in this repo; verify server identity, company membership, role, revision and idempotency. Edits invalidate prior approval. Confirm only after durable read-back. Do not reuse computer-step `InlineApproval` as a substitute for domain approval without proving the contract.
5. Do not create a parallel CopilotKit provider, duplicate query cache, unsafe direct browser Supabase write, or copied Next.js components. Verify behavior against installed types and the matching official docs.

**Example:** A producer edits row 3 in a generated six-outfit shoot plan. The UI sends that exact revision for authorized review; it never declares the model's earlier text saved.

**Verify:** Existing chat still works; native gallery/cards render; streaming edits survive; reject=0 writes; approve once=1 persisted result; expired identity and cross-tenant cases refuse safely.
