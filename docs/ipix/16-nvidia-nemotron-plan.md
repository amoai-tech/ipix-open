# 16 — NVIDIA Nemotron for the iPix Production Planner

- **Goal:** one NVIDIA model and one complete fashion workflow working reliably before any advanced feature.
- **Model:** `nvidia/nemotron-3.5-lightning-30b-a3b` on NVIDIA's hosted API.
- **Workflow:** a producer asks for a swimwear shoot, the private Mastra `production-planner` calls `composeShootPlan`, streams a draft with real calculated costs, asks for anything missing, can be stopped, and saves nothing until a person approves the exact revision.
- **Status:** Proposed plan. Snapshot 2026-12-19 at `main` `b5c87f2af`. Linear stays the task authority; this document maps to existing tasks and PRs and creates no new ones.
- **Owners:** [IPI-1552](https://linear.app/amo100/issue/IPI-1552) (Planner service and gateway), [IPI-1514](https://linear.app/amo100/issue/IPI-1514) (NVIDIA certification), epic [IPI-1553](https://linear.app/amo100/issue/IPI-1553).

> **Where this file lives.** The request named `docs/ipix/mastra/`, but that folder does not exist on `main` or any open branch. This plan follows the established `docs/ipix/NN-kebab-name.md` convention (next free number 16) and is listed in the [index](README.md).

> **Runtime destination (owner correction, 2026-12-21).** The snapshot below predates the accepted [ADR 001](adr/001-migrate-ipix-into-openbot.md) correction. Production Planner code now goes into the shared private Mastra instance that extends the native `agent-mastra/` server, in an iPix module under `agent-mastra/src/mastra/ipix/` (proposed in the ADR; added by PR #91). `services/ipix-planner/` is migration source and temporary rollback only. The QA certification scripts in PR #61 and PR #62 stay where they are, because they certify the model and the existing code; new production work (T4, T6) targets `agent-mastra/`. Confirm Bun/Node, dependency, alias and Docker compatibility first, as the ADR requires.

## Current execution checkpoint — December 21

This checkpoint supersedes conflicting historical statements below. [IPI-1557](https://linear.app/amo100/issue/IPI-1557) is the first live gate: resolve historical HTTP 403/404 and verify exact catalogue identifiers before inference. Preserve the OpenAI defaults (`provider: openai`, `default_model` in `config/ipix/model.yaml`); NVIDIA is added, not swapped in. PR #48 owns optional configuration; PR #65 is the existing routing workstream, not a reason to build another gateway. Reuse native model passes in `agent-mastra/`. [IPI-1558](https://linear.app/amo100/issue/IPI-1558) requires two individually certified models, actual routing, streaming, Stop, refresh, renewal, mobile and tenant isolation. MDE SAN-1895 is reference only.

Superseded below, kept for history: the temperature fix in T2 step 1 and §11 step 1 (done in PR #62); PR #48 as fully "deferred" in §1 and §7 (it now owns optional configuration); any live run in T0/T2 that starts before IPI-1557 passes; and PR #61 as pending in T1, §8, §9 and §11 (merged to `main` on Dec 21 as `1c40ce29b`, which also added the retry processor in gap 3 and moved the `index.ts` line numbers; current lines are cited below). Also superseded: `agent-mastra/src/mastra/ipix/` as "proposed". PR #91 (IPI-1552, merged Dec 22 as `8707a161b`) added that module, and the native server now builds the Planner with its own `runModel` (`agent-mastra/src/mastra/index.ts:429`), which already carries the native gateway pass (`passFetch`/`RunPass`, :24 and :90). It registers the Planner only when `IPIX_PLANNER_ENABLED` is `true` after trimming (`:430`, PR #99); by default the server serves `openbot` alone. Before T4 adds anything, re-read that code: gateway wiring may already be done. The retry processor is **absent** from the native Planner: `createProductionPlanner` in `agent-mastra/src/mastra/ipix/planner.ts` sets only `maxRetries: 0`, with no `errorProcessors` or `maxProcessorRetries` (LOCAL, code read). Only the native `openbot` agent has them (`index.ts:384–395`). So gap 3, T4 step 4, §9 and §11 now mean: T4 adds the processor to the Planner once, reusing the native `openbot` agent's setting, rather than migrating it.

PR #62 at `4f47927d8` passed 11 focused tests (18 assertions), with three review threads resolved. Codacy failed and reviewer reapproval remains outstanding. The current inspected profile uses temperature 1 and top_p 0.95; temperature zero below is historical. No live inference was performed. Retain the shared 15-request / 300-second limit and separate authorization. The single live run certifies the code that the owner names when authorizing it. Per the flowchart, that is the private Mastra runtime unless the owner names the PR #62 QA script instead. Update the T2 recipe path to match before the run, and spend the T2 share on one Planner target only. The T0 baseline (at most 3 requests, in the PR #62 QA workstream) is part of the same owner authorization and the same 15-request budget, so the owner names both when authorizing.

```mermaid
flowchart TD
 A[Provider access] --> B[Native model pass]
 B --> C[Single private Mastra runtime]
 C --> D[Offline and authorized live QA]
 D --> E[Authenticated staging acceptance]
```


## 1. Executive summary and verified status

**In one sentence:** NVIDIA already answers, streams and calls the Planner tool in local QA; what is missing is a passing, repeatable certification (PR #62) and the production path where OpenBot, not the Planner, holds the NVIDIA key and the customer identity.

Think of it like a new kitchen supplier. We have tasted the ingredients in the test kitchen (local QA runs worked). We have not yet put them on the restaurant menu (signed-in customers on staging), because the front door (customer identity) is not finished.

**Fastest safe path:** verify the native Mastra baseline (T0) alongside PR #61 → fix and certify PR #62 with one bounded live run → wire the OpenBot model gateway into the Planner's module in the shared `agent-mastra/` instance → verify on staging with synthetic data. Customer data waits for the identity gate (IPI-1504/1492).

### What was checked for this plan

| Item | Evidence (this review) | Result |
| --- | --- | --- |
| Planner tests on `main` | `bun install --frozen-lockfile && bun --no-env-file test src` in `services/ipix-planner` | **PASS** 45/45, 228 assertions |
| Planner tests on PR #62 head `0ff4f731` (includes PR #61) | same commands | **PASS** 64/64, 280 assertions |
| TypeScript on PR #62 head | `bunx tsc -p services/ipix-planner/tsconfig.json` | **NOT VERIFIED** — this container lacks root `bun` types (`TS2688`); CI "format, lint, types" passed |
| PR #61 CI `04fc564e` | GitHub check runs | Codacy, lint/types, 5 test shards, Chromium **PASS**; WebKit and desktop setup window **pending** |
| PR #62 CI `0ff4f731` | GitHub check runs | lint/types, changed tests **PASS**; Codacy **action required**; browser jobs pending |
| PR #62 review threads | `pulls/62/ccr/review_threads` | 2 unresolved (Autosana: deadline reported as unrelated failure, line 380; request-budget assertion lost in gateway handler, line 96) |
| Railway staging | Railway deployments | `ipix-planner` and `ipix-open-staging` both **SUCCESS** at `b5c87f2af` (07:35 and 08:46 UTC) |
| Installed versions | `services/ipix-planner/package.json` + lock | Mastra Core 1.89.0, CLI 1.43.0, `@ag-ui/mastra` 2.1.0 (Dec 19 snapshot; `main` now 2.1.1 via PR #82), `@ai-sdk/openai` 4.0.109, Zod 4.6.7, Bun 1.4.3 pin (Dec 19 snapshot; `main` now pins Bun 1.4.5) |
| NVIDIA hosted API | [API reference](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference), read 2026-12-19 | See §3 |
| Production provider | Not inspected (variable values are secrets) | **NOT VERIFIED**. Project notes say the owner switched production to NVIDIA under PR #48; PR #48 itself says production chat was refused for its key. Do not change production in this plan. |

### Earlier evidence recorded in Linear (not re-run here)

- IPI-1514: two live QA runs exit 0 (6–7 real NVIDIA requests, HTTP 200): native tool call, exact tool result, tool cancellation and recovery, role/tool guidance exactly once per model call.
- IPI-1514: later runs **FAILED** — phase C (invalid optional tool fields, HTTP 502, draft mismatch) and phase D ("Provider reader cancellation failed"). The tool description fix in PR #61 targets the first; PR #62 targets the second.
- IPI-1552: staging health 200, anonymous discovery 401, service-only run 403 (fail-closed `createPlanner(() => null)`).

### Verified gaps

1. **No production model path.** `createPlanner(() => null)` (`services/ipix-planner/src/mastra/index.ts:554` on `main`) has no authorizer and no gateway URL, so every live run is 403 by design.
2. **The Planner does not declare `openbot.modelGateway`.** Only run guidance is registered (`index.ts:547`). Without it OpenBot never sends the model route.
3. **Retry ownership — done in PR #61.** As of `1c40ce29b`, `index.ts:462–464` sets `errorProcessors: [new StreamErrorRetryProcessor({ maxRetries: 0 })]`, `maxProcessorRetries: 3` and `maxRetries: 0`. The native Planner from PR #91 does not have it yet (see the checkpoint), so T4 adds it there once.
4. **QA profile broke the hosted API range (fixed).** PR #62 first sent `temperature: 0` for the non-thinking profile; the hosted reference says temperature must be **greater than 0** (max 1). PR #62 at `4f47927d8` and `agent-mastra/test/qa/qa-nvidia.ts:16` on `main` now send `temperature: 1` and `top_p: 0.95` (LOCAL, code read).
5. **Customer identity is not wired** (IPI-1504 Todo, IPI-1492 In Review). This blocks real data, not the NVIDIA work.

### Unnecessary complexity to avoid

- PR #48 (personal NVIDIA keys, provider picker) — **deferred** for provider switching; it owns optional configuration (see checkpoint). It is about chat for every Bot, not the Planner.
- No new SDK by default: retain `@ai-sdk/openai` `.chat()` where scoped routing requires it. Evaluate the official compatible provider only for a demonstrated gap; no dependency change without evidence.
- No new gateway, database, memory store or second Planner. The one private Mastra service per environment comes from ADR 001 (IPI-1542), not from this plan.
- No self-hosted NIM. Hosted API parameters are not assumed to match NIM.

## 2. Core architecture

Three paths, used in order:

- **Native baseline (T0):** installed Mastra model router, direct hosted NVIDIA, synthetic input and no business tools or persistence.

- **QA path (now):** a loopback relay inside `nvidia-live.qa.ts` calls NVIDIA directly with a 1Password key. Synthetic data only. Proves the model, tools, streaming and Stop.
- **Product path (next):** OpenBot keeps the NVIDIA key. The Planner declares `openbot.modelGateway`; OpenBot sends a short-lived token and the gateway URL in the `OpenBot model route` context entry; the Planner checks that URL against its own configured gateway root and calls `<configured root>/v1/chat/completions`. The Planner never sees the NVIDIA key.

```mermaid
sequenceDiagram
  autonumber
  participant P as Producer (browser)
  participant O as OpenBot (CopilotKit UI)
  participant M as Private Mastra Planner
  participant G as OpenBot model gateway
  participant N as NVIDIA hosted API
  participant S as Supabase (RLS)
  P->>O: "Plan a Shopify swimwear shoot"
  O->>M: AG-UI run + signed run assertion + model route (Bot Key)
  M->>S: Verify actor and current membership
  alt Denied
    M-->>O: 403 before any model call
  else Allowed
    M->>G: chat/completions (route token, stream)
    G->>N: Nemotron Lightning (OpenBot's NVIDIA key)
    N-->>G: text deltas + tool call
    G-->>M: stream
    M-->>O: TEXT_MESSAGE_* and TOOL_CALL_START/ARGS/END
    M->>S: Authorized reads (channel specs, shot references)
    M-->>O: TOOL_CALL_RESULT (validated ShootPlan)
    M->>G: continuation with the exact tool result
    G->>N: continuation
    N-->>M: final draft text
    M-->>O: RUN_FINISHED (draft only, no save)
    P->>O: Approve exact revision
    O->>S: Idempotent save (IPI-1495), never from the model
  end
  Note over P,M: Stop aborts the run, the tool readers and the upstream fetch
```

## 3. NVIDIA configuration reference

Source: hosted [API reference](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference) and [model card](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b), read 2026-12-19 (card updated 2026-08-11).

| Setting | Hosted API value | Where it goes in iPix | Status |
| --- | --- | --- | --- |
| Endpoint | `POST https://integrate.api.nvidia.com/v1/chat/completions` | QA: `ENDPOINT` in `nvidia-live.qa.ts`. Product: OpenBot shared provider, never the Planner | Verified (docs + QA runs) |
| Auth | `Authorization: Bearer $NVIDIA_API_KEY` (`nvapi-` prefix) | QA: `NVIDIA_API_KEY` from 1Password, one process only. Product: OpenBot's Railway variable | Verified |
| Model | `nvidia/nemotron-3.5-lightning-30b-a3b` | QA: `model` constant. Product: OpenBot model choice → `openbotModel.model` | Verified |
| `temperature` | default 1, range (0, 1] | Recommended 1.0 with thinking; for tool calls try 0.6 (assumption, measure in §5 T3) | Was a gap (PR #62 sent 0); fixed in PR #62 at `4f47927d8` (temperature 1, top_p 0.95) |
| `top_p` | default 0.95, range (0, 1] | Keep 0.95; NVIDIA advises not to change both | Verified docs |
| `max_tokens` | default 16384, 1–32768 | 4096 non-thinking, 16384 thinking (`qa-nvidia.ts:13`, PR #62 and `main`) | Verified docs |
| Thinking on/off | `chat_template_kwargs.enable_thinking` (true/false) | QA profile only for now | Verified docs; product path **NOT VERIFIED** (does the gateway pass it?) |
| `reasoning_budget` | default 16384, −1…32768; `chat_template_kwargs.reasoning_budget` wins if both set | 4096 when thinking | Verified docs |
| Reasoning output | `message.reasoning_content` / delta | Not shown to users yet (advanced) | NOT VERIFIED with AI SDK 4.0.109 |
| `seed` | default 42 | Leave default | Verified docs |
| `stream` | default true, SSE ending `data: [DONE]` | Always stream | Verified (QA) |
| Tools | Not listed in the 9 documented body fields; model trained for tool calling | OpenAI `tools` format via AI SDK | Works in live QA; not in hosted docs — keep certifying |
| Context | model card advertises up to 1M; installed/router and hosted effective limits must be reconciled | Planner bounds requests at 256 KB (`MAX_REQUEST_BODY_BYTES`) | **NOT VERIFIED** (256 KB cap verified) |
| Licence | OpenMDW 1.1; trial under NVIDIA API Trial Terms | Confirm paid/production terms before customers | **Open question — verify commercial entitlement and data handling before customer rollout** |

**Gateway (product path) settings** — from [OpenBot agent-frameworks.md @ `e0fd8e72`](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/agent-frameworks.md#run-on-this-openbots-models):

| Setting | Value |
| --- | --- |
| Capability | `custom["openbot.modelGateway"] = { "version": 1 }` |
| Admin switch | **Use this OpenBot's models** on the Bot's Setup (off by default; changing the Bot address turns it off) |
| Route | context entry `OpenBot model route`: `{ via, token, refresh, policy, url }`. The configured gateway root is `<OpenBot origin>/api/model-provider` (no `/v1`). The Planner calls `<configured gateway root>/v1/chat/completions` with `token`. The route `url` is only compared with the configured root (mismatch → refuse the run); it is never used as a request address |
| Renewal | only on `401` + `x-openbot-pass: expired`: `POST <configured gateway root>/pass` with `refresh`, retry once; never past 2 hours |
| Switch off | `403 openbot_connected_bot_off` — stop, do not retry |
| Retries | OpenBot owns eligible agent-run retries; gateway HTTP retries are a distinct layer. Verify both limits in the pinned runtime; Planner sets `maxRetries: 0` **and** `StreamErrorRetryProcessor({ maxRetries: 0 })` |
| Errors | emit `RUN_ERROR` with `metadata.refusalKind` and the actual observed `retryCount` (never hard-code 0) so OpenBot can decide retries |

## 4. Required versus optional

| Required now (P0) | Optional later (§7) |
| --- | --- |
| One model, hosted API, streaming | Showing reasoning to users |
| `composeShootPlan` tool call → result → continuation | Thinking vs non-thinking per request |
| Calculated budget from the tool, never from the model | Rich generative UI cards (IPI-1508) |
| Ask for missing rates / products | Memory and context tuning |
| Stop, timeout, bounded retry, recovery | Token and cost dashboards |
| Trusted identity, tenant isolation (Maaji ≠ Agua Bendita) | Benchmarks and evals |
| Exact-revision approval and one save | Provider switching / fallback (PR #48) |
| Sanitized errors, latency, health | Multi-agent workflows (IPI-1541) |

**Tools in use (no new ones):** Bun, Mastra Core + CLI, `@ag-ui/mastra`, `@ai-sdk/openai`, Zod, OpenBot/CopilotKit UI, Supabase, Railway, 1Password CLI (`op`), GitHub CI, Codacy.

## 5. Dependency-ordered tasks

Reuse key: **COPY** take as is · **ADAPT** change to fit · **REFERENCE** read only · **CUSTOM** new code (avoid).

### T0 — Official Mastra NVIDIA baseline (IPI-1514, PR #62)

- **Reference:** https://mastra.ai/models/providers/nvidia and https://github.com/mastra-ai/mastra/releases/tag/@mastra%2Fcore@1.89.0 (REFERENCE). Installed `node_modules/@mastra/core/dist/provider-registry.json`, `providers.nvidia`: verified NVIDIA endpoint, `NVIDIA_API_KEY` and exact Lightning model entry on Dec 19. Registry support is not live proof.
- **Destination:** existing `services/ipix-planner/` QA workstream (PR #62), as certification only. It is not a production destination: production code lands in `agent-mastra/` (T4). Use an ephemeral Agent with `model: "nvidia/nvidia/nemotron-3.5-lightning-30b-a3b"` and synthetic prompt. The double prefix is intended: Mastra's router string is `<provider>/<registry key>`, and the `nvidia` provider's registry key is `nvidia/nemotron-3.5-lightning-30b-a3b` (the wire model id used in §1 and §3). Confirm both in the installed `provider-registry.json` and a mocked request before any paid call. Verify installed Agent generate/stream options and model settings before execution. No customer data or persistent memory.
- **Local first:** frozen root and service installs, TypeScript and mocked transport; assert exact endpoint/model, no fallback, correct authentication and bounded retries. Inspect actual serialized options; do not assume provider-specific thinking flags pass through.
- **Live gate:** basic inference then streaming, tool execution and exact continuation. Share the single authorized T2 budget (maximum 15 HTTP requests total, 300 seconds, no automatic paid rerun) as fixed shares: T0 at most 3 requests, the T2 Planner run at most 12. Each script enforces its own request share; stop before live execution if either cannot. Run T0 and then T2 one after the other in one operator session, never at the same time. A restart, rerun or second process is not covered: it needs a new authorization, because each script counts only its own requests. Time is one deadline, not two: set `QA_DEADLINE=$(( $(date +%s) + 300 ))` once, before T0 starts, and run T0 and then T2 under `timeout` with only the seconds that remain (see the T2 recipe). If no time remains, T2 does not start. Record exact revision, request counts, latency, token usage when available and sanitized errors.
- **Decision:** adopt native routing only if it passes equivalent scoped credential, fixed endpoint, cancellation and tool tests. Otherwise retain existing controlled OpenBot transport and use native direct routing as reference only. Never replace customer authorization with a provider key.
- **PASS:** actual native response and stream, correct model and no fallback; equivalent tool tests before production adoption. **STOP:** missing model, unsupported options, unknown retry behavior or unverified credential/storage isolation. No live inference was performed in this documentation revision.

### T1 — Land the core Planner QA (PR #61, IPI-1552)

- **Purpose:** a reliable base. Example: a fictional brand asks for Shopify shots; the tool runs once and the draft reports missing looks instead of inventing them.
- **Current / gap:** done. PR #61 merged to `main` on Dec 21 as `1c40ce29b`; the pending items that follow are historical (Dec 19).
- **Files:** `services/ipix-planner/src/mastra/{index.ts,qa-guards.ts,qa-results.ts,qa-timeout.ts}` and tests. Reuse: existing.
- **Do (historical, done):** waited for browser jobs, resolved findings and merged after approval. Nothing is left to do in T1. **Don't:** add NVIDIA code here.
- **Test:**
  ```bash
  bun install --frozen-lockfile
  (cd services/ipix-planner && bun install --frozen-lockfile && bun --no-env-file test src && bun run build)
  bunx tsc -p services/ipix-planner/tsconfig.json
  bun --no-env-file test agent-mastra/src/mastra/index.test.ts
  ```
- **PASS:** all required checks green on the exact head; reviewer approval of that head; merged SHA recorded in IPI-1552.
- **Rollback:** revert the merge commit; no schema or deployment change.

### T2 — Fix and certify NVIDIA QA (PR #62, IPI-1514) — local work parallel with T1; live after T0 baseline and local gates

- **Purpose:** prove the real model, not a mock. Example: "Solara Swim" swimwear shoot, Shopify only.
- **Current / gap:** 2 open Autosana threads, Codacy action required, earlier live failures in phases C and D. The temperature gap is fixed (step 1).
- **Files:** `services/ipix-planner/src/mastra/{nvidia-live.qa.ts,qa-nvidia.ts,qa-nvidia.test.ts}` on PR #62's branch only (not on `main`); the native copies on `main` are `agent-mastra/test/qa/{nvidia-live.qa.ts,qa-nvidia.ts,qa-nvidia.test.ts}`.
- **Reference:** [NVIDIA API reference](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference) (REFERENCE); OpenBot `agent-frameworks.md#errors-and-retries` @ `e0fd8e72` (REFERENCE).
- **Do (ADAPT):**
  1. *(Done in PR #62 at `4f47927d8`; see checkpoint.)* Change the non-thinking profile to a positive temperature (for example 0.6) or omit it; add a unit test that rejects 0.
  2. Report deadline expiry as "Deadline exceeded" (thread at line 380) and surface the request-budget breach as its own label (thread at line 96).
  3. Read the actual Codacy findings and fix the valid ones.
  3a. Lower the request cap in the live QA script that the owner names to the T2 share of 12: `calls.length < 15` in `services/ipix-planner/src/mastra/nvidia-live.qa.ts` (PR #62's branch), or, for the native script `agent-mastra/test/qa/nvidia-live.qa.ts`, set `IPIX_QA_REQUEST_LIMIT=12` (it reads the cap from that variable, default 15, at most 15, `:76–81`, IPI-1550; LOCAL, code read) instead of editing code.
  4. After T1 merges, retarget PR #62 to `main` and check the diff is still the three files.
- **Don't:** use this relay in production, load a project `.env`, print the key or run it in CI.
- **Live run (only after IPI-1557 passes; once, owner-authorized, synthetic data, ≤12 requests as the T2 share of the 15-request budget, within the shared 300 s deadline):**
  ```bash
  cd <authorized-ipi-1514-checkout> || exit 1   # operator verifies the authorized revision first
  # QA_DEADLINE was set once, before T0: QA_DEADLINE=$(( $(date +%s) + 300 ))
  : "${QA_DEADLINE:?set before T0}"
  # The env file holds only a 1Password reference, never the key itself.
  umask 077
  qa_env=$(mktemp)
  trap 'rm -f "$qa_env"' EXIT
  printf 'IPIX_LIVE_QA=1\nIPIX_QA_REQUEST_LIMIT=12\nNVIDIA_API_KEY=op://<vault>/<nvidia-item>/credential\n' > "$qa_env"
  op run --env-file="$qa_env" -- sh -c '
    # Allowlist: drop every inherited variable except these five, without putting the key in argv.
    for v in $(env | cut -d= -f1); do
      case "$v" in PATH|HOME|IPIX_LIVE_QA|IPIX_QA_REQUEST_LIMIT|NVIDIA_API_KEY) ;; *) unset "$v" 2>/dev/null ;; esac
    done
    # Count the remaining seconds here, after any 1Password unlock delay.
    remaining=$(( $1 - $(date +%s) ))
    [ "$remaining" -gt 0 ] || { echo "Shared deadline already spent; stop." >&2; exit 1; }
    exec timeout --kill-after=5s "${remaining}s" bun --no-env-file <owner-named-live-qa-script>' sh "$QA_DEADLINE"
  ```
  The child keeps only `PATH`, `HOME`, `IPIX_LIVE_QA`, `IPIX_QA_REQUEST_LIMIT` (read only by the native script) and `NVIDIA_API_KEY`; unrelated provider keys, Supabase or Railway tokens in the parent shell do not reach it. The deadline is passed as an argument and the remaining seconds are counted just before the run starts, so T2 never gets more time than T0 left, even if 1Password is slow to unlock. Replace `<owner-named-live-qa-script>` with the script for the target the owner names at authorization (see checkpoint), and confirm the path and revision match that target before running. Two live QA scripts exist today: `services/ipix-planner/src/mastra/nvidia-live.qa.ts` on PR #62's branch and `agent-mastra/test/qa/nvidia-live.qa.ts` on the native Planner (PR #126, LOCAL, code read). Either is the target only if the owner names it, and both default to 15 requests, so lower the named one to 12 first (step 3a), or T0 plus T2 can exceed the 15-request budget. Any later target needs its own authorization. Request counts are still enforced by each script, not by this command. `op run` puts the key in the child's environment, not on the command line, so `ps` cannot show it. The 1Password item path is **NOT VERIFIED**; use the existing item the owner approved.
- **PASS:** native baseline passes and Planner exit 0; phases A (tool call + exact result + grounded status), B (Stop during tool), C (fresh recovery), D (Stop during active model stream), E (recovery after model Stop) all print PASS; every request HTTP 200; no invalid tool arguments; result recorded with SHA in IPI-1514.
- **Failure:** 403 → key or model access (check in NVIDIA dashboard, not by retrying). 429 → record retry-after and stop; another paid attempt requires explicit approval. Invalid arguments → fix tool description or profile, never weaken the schema. Any failed authorized attempt → stop and report. No automatic paid reruns.

### T3 — Pick the model parameters — part of T2

- **Purpose:** steady tool calls. Example: the model must send `channels: ["shopify"]` and nothing invented.
- **Do:** run the existing `qa-nvidia.test.ts` profiles; use one fixed non-thinking tool profile initially; thinking comparison is deferred unless needed for cancellation certification and within the shared budget. Record temperature, top_p, max_tokens and thinking per phase.
- **PASS:** zero schema rejections across phases A–E; report invalid arguments separately from transport failures. **Not required:** a benchmark (see §7).

### T4 — Native model gateway in the shared `agent-mastra/` Planner (IPI-1552 step 4) — depends on T1 and the ADR 001 Bun/Node, dependency, alias and Docker compatibility check; parallel with T2

- **Purpose:** the Planner uses OpenBot's NVIDIA connection with no key of its own.
- **Current / gap:** gaps 1–3 in §1. `PlannerGrant.gateway` (`services/ipix-planner/src/mastra/index.ts:35`) and `resolveGatewayEndpoint` (`:387`) already exist in the migration source — migrate and reuse them rather than rewrite.
- **Files:** the iPix module in the shared Mastra instance, `agent-mastra/src/mastra/ipix/` (added by PR #91), registered from `agent-mastra/src/mastra/index.ts` with minimal native imports, plus its tests. Not `services/ipix-planner/`, which is rollback only.
- **References (REFERENCE/ADAPT):** OpenBot [agent-frameworks.md#run-on-this-openbots-models @ `e0fd8e72`](https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/agent-frameworks.md#run-on-this-openbots-models); [OpenBot agent-mastra @ `e0fd8e72`](https://github.com/CopilotKit/OpenBot/tree/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/agent-mastra) (ADAPT model route and error processor, not its process-wide token); installed `StreamErrorRetryProcessor` from `@mastra/core/processors` 1.89.0; [AG-UI Mastra README @ `96caee88`](https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md).
- **Root form (one, shared by both paths):** the configured gateway root is `<OpenBot origin>/api/model-provider`, with no trailing `/v1`. Chat is `<root>/v1/chat/completions`; renewal is `<root>/pass`. This is the form native OpenBot uses (`agent-mastra/src/mastra/index.ts` builds `…/api/model-provider/v1`; `shared/model-pass.ts` `passUrl` derives `…/api/model-provider/pass`). The migrated `resolveGatewayEndpoint` appends only `chat/completions`, so pass it `<root>/v1/` as its base, never the bare root. Test the accepted root form and reject a root that already ends in `/v1` or lacks `/api/model-provider`.
- **Do:**
  0. Native gap first (LOCAL, code read): the native server advertises only `openbot.runGuidance` (`agent-mastra/src/mastra/index.ts:172–174`), has no `registerMastraRunGuidanceCapabilities` call (that exists only in `services/ipix-planner/src/mastra/index.ts:547`), and its `OpenBot model route` entry carries only `via`, `token` and `refresh` (`:289–330`), no model id. Steps 1–2 below therefore need, in the same server PR: a native capability registration that advertises `openbot.modelGateway` and lists `production-planner` in its routes, and a trusted way for the Planner to read the run's model (confirm whether the pinned server's `forwardedProps.openbotModel.model` reaches Mastra's request context; if not, define that transport, or change the check to a model value the Planner can read). Until both are proven, the gateway path is NOT VERIFIED.
  1. Declare `openbot.modelGateway` v1 for `production-planner` in the native capability registration (the native counterpart of `registerMastraRunGuidanceCapabilities(plannerId)` in the migration source).
  2. Read the token from the `OpenBot model route` context entry server-side. The route has no model id: read the model separately from `openbotModel.model`, require it to be non-empty and to equal the approved model (`nvidia/nemotron-3.5-lightning-30b-a3b`), and refuse the run otherwise. Only then build `grant.gateway` from both. The Planner keeps its own configured HTTPS gateway root (or explicitly approved fixed Railway private HTTP root after security review). It compares the route's `url` with that root and refuses the run if they differ. The form of the route `url` the OpenBot server sends (with or without `/v1`) is **NOT VERIFIED** in this repository; confirm it at the pinned server revision. The only normalization allowed is removing one trailing `/v1` or `/v1/` from the route `url`; then its origin and path must equal the configured root exactly, or the run is refused. The Planner never uses the route's `url` as a request address. Call exactly `<configured root>/v1/chat/completions`, no redirects.
  3. Renew once on `401` + `x-openbot-pass: expired` by posting to `<configured root>/pass`; stop on `403 openbot_connected_bot_off`. Reuse native `passFetch` and `RunPass` from `shared/model-pass.ts` (they already do renew-once, shared renewal and the `x-openbot-agent-token` engine header) rather than writing new renewal code.
  4. Give the native Planner (PR #91 has none yet) the native `openbot` agent's setting at `agent-mastra/src/mastra/index.ts:384–395`, once: `StreamErrorRetryProcessor` with `maxRetries: 0` plus the matcher `{ match: isMalformedFunctionCallError, maxRetries: 2 }`, `maxProcessorRetries: 3` and agent `maxRetries: 0`. This replaces the older `services/ipix-planner` setting (`index.ts:462–464`, no matcher). It means zero provider retries, but up to 2 retries of a malformed tool call, which count against the shared 15-request live budget; map failures to `RUN_ERROR` metadata (`refusalKind`, actual `retryCount`, documented retry hints). Assert native processor behavior on installed version; do not claim zero provider retries unless observed. Reauthorize on whole-run retry, prevent duplicate side effects and honor non-retryable errors.
  5. Keep the default-deny authorizer (today `createPlanner(() => null)`) as the default until T5 lands.
- **Don't:** accept a URL from the request, forward the route token anywhere but the gateway, or send internal tokens to NVIDIA.
- **Test:** loopback gateway fixture in the module's tests for: missing or different `openbotModel.model` → refused before any call, success, expired → one renewal, generic 401 → no renewal, 403 off → stop, 429 → one `RUN_ERROR`, Stop mid-stream cancels the fetch.
- **PASS:** focused tests and build pass; no credential in logs; CI green.
- **Rollback:** revert the PR; the default export still denies every run.

### T5 — Trusted identity and tenant isolation (IPI-1504 → IPI-1492 → IPI-1494) — blocks real data

- **Purpose:** Maaji's producer can never read Agua Bendita's shots.
- **Current / gap:** IPI-1552 STOP note: the signed run assertion's issuer, keys, audience and replay rules are not yet verified.
- **Do:** follow the existing IPI-1504/1492 plans; ADAPT `Authorize`/`PlannerGrant`; real readers through existing `list_shoot_references` RPC.
- **PASS:** two genuine QA accounts (IPI-1505); foreign brand, revoked member, forged assertion and Bot-Key-only requests denied **before** any model call.

### T6 — Staging certification (IPI-1542 / IPI-1497) — synthetic gate depends on T2, T4; authenticated acceptance depends on T5 (T7 for save)

- **Independent synthetic gate:** use isolated fixtures, memory and nonproduction storage; verify transport/health without granting customer access. Never bypass the default-deny authorizer. Authenticated customer acceptance requires T5; full save journey requires T7.
- **Do:** deploy the shared private Mastra service (from `agent-mastra/`, per ADR 001 and IPI-1542) as an image, not a Git build. Run `.github/workflows/ipix-mastra-image.yml` by hand for a full merged SHA on `main` (added by PR #92). It builds, publishes and attests `ghcr.io/amoai-tech/ipix-mastra` and prints the digest. Then deploy that immutable digest only through a reviewed pin change in `config/ipix/mastra-release.json`, following `docs/ipix/railway.md` "Certified private iPix Mastra image (IPI-1550)", and run `bash scripts/verify-ipix-mastra-release.sh --deployed-image "$RAILWAY_IMAGE"` before and after the deploy. Never put this digest in `config/openbot-runtime.json`, which keeps the signed upstream OpenBot image. Registry access and any service source change need separate approval; with approval, set `IPIX_PLANNER_ENABLED=true` on the staging Mastra service only (never production) for the synthetic gate; the default-deny authorizer keeps customer runs refused (`index.ts:426–428`), so the flag alone grants no access. Authenticated acceptance (F1–F8), the packaged Planner Bot entry and the admin switch wait until T5 and IPI-1508 (with its upstream IPI-1559 draft-component acceptance) are marked PASS, the same order `docs/ipix/approval-and-save.md:188` sets for consuming the route; connect the Planner Bot as a packaged Bot that names `production-planner` as its `remote_agent_id` and reaches the service through `MANAGED_AGENT_AG_UI_URL` with the managed header, the way `docs/ipix/railway.md` "Run the Production Assistant on Mastra" connects `production-assistant`. A Bot connected over `Bearer` (`CONNECTED_BOT_TOKEN`, "Native Mastra Bot connection", PR #94) cannot reach the Planner: since PR #161, `/api/agents` shows a `Bearer` request `openbot` alone (`index.ts:456–467`). No package entry for `production-planner` exists yet in `config/ipix/agents.yaml` (LOCAL, code read), so adding one is part of this step and needs its own review; never put `MANAGED_AGENT_TOKEN` in a Bot Key; admin turns on **Use this OpenBot's models** for the Planner Bot in staging (approval needed).
- **Before T5 (synthetic gate):** run only the health and transport checks in **Check** below. The default-deny authorizer stays on, so browser runs would return 403 by design; do not run F1–F8 yet and do not add a bypass.
- **After T5 and IPI-1508 (authenticated acceptance):** run §6 F1–F8 in the browser with the two QA accounts; F9 and F10 follow their own gates (T5 and T7).
- **Check:** discovery with the managed header lists `production-planner` next to `openbot`, and discovery with a `Bearer` key lists `openbot` alone (agent roster `index.ts:438–443`, Planner gate `:426–430`, `Bearer` filter `:456–467`; LOCAL, code read). That the packaged Planner Bot reaches `production-planner` end to end is NOT VERIFIED, so confirm it in staging before F1–F8 and record the result; the attestation verifies for the recorded source SHA, and the deployed registry digest equals the digest that the workflow printed. A Railway Git deployment SHA does not apply to an image-sourced service. If Railway does not show the digest, record that as a limitation; missing or mismatched digest evidence blocks certification; `GET /health` 200; anonymous `/api/agents` 401; sanitized logs show model id, latency and status only.
- **Rollback:** unset `IPIX_PLANNER_ENABLED` on staging and remove the packaged Planner Bot entry; a reviewed `config/ipix/mastra-release.json` pin change back to the last good digest, checked with `scripts/verify-ipix-mastra-release.sh --deployed-image` (or Railway rollback to the last good deployment); turn the admin switch off.

### T7 — Approval and save (IPI-1495 / IPI-1551) — depends on T5

- Save only the exact approved revision once; rejection writes nothing. Not NVIDIA-specific; listed so the journey is complete.

## 6. Tests and acceptance

### Feature tests (synthetic fixtures first)

| # | Feature | Real-world test | Mock (CI) | Live QA (T2) | Staging (T6) |
| --- | --- | --- | --- | --- | --- |
| F1 | Chat | "Write a swimwear campaign brief for Solara Swim" | ✓ | ✓ | ✓ |
| F2 | Streaming | Text appears word by word, no long blank wait | ✓ | ✓ | ✓ |
| F3 | Tool call | `composeShootPlan` returns a Shopify shoot plan | ✓ | ✓ | ✓ |
| F4 | Budget | Total equals tool output (fixture: derive expected USD total from deterministic `composeShootPlan` budget result; distinguish model draft from confirmed operator rates); text quotes the same numbers | ✓ | ✓ | ✓ |
| F5 | Missing info | No rates → asks for rates; status `needs_input` | ✓ | ✓ | ✓ |
| F6 | Continuation | After the result, the model refines the draft using it | ✓ | ✓ | ✓ |
| F7 | Stop | Stop mid-answer; no later reads | ✓ | ✓ | ✓ |
| F8 | Recovery | New request succeeds right after Stop | ✓ | ✓ | ✓ |
| F9 | Isolation | Maaji session cannot see Agua Bendita data | — | — | ✓ (after T5) |
| F10 | Approval | Only the approved revision is saved, once | — | — | ✓ (after T7) |

### Success checklist

- [ ] Frozen dependency installation passes (root, `agent-mastra/`, and `services/ipix-planner` while PR #61/#62 certify there).
- [ ] TypeScript, lint and build pass.
- [ ] Core Mastra regression tests pass.
- [ ] Required GitHub CI and Codacy pass.
- [ ] Native NVIDIA authentication and inference work.
- [ ] Streaming and tool-result continuation work.
- [ ] Structured results match actual tool output.
- [ ] Stop, timeout, bounded retries and recovery work.
- [ ] No unintended provider fallback.
- [ ] Trusted customer identity and tenant isolation pass.
- [ ] Human approval and exact-revision persistence pass.
- [ ] Railway staging health, deployed commit and logs verified.
- [ ] Complete authenticated customer journey works.

Order: deterministic tests → one bounded live NVIDIA run → authenticated staging. Never use real customer data or expose credentials before T5 passes.

## 7. Advanced features — deferred

| Feature | Business value | Depends on | Effort | Needed now? |
| --- | --- | --- | --- | --- |
| Show reasoning events | Producers see "why" | T6; AI SDK support for `reasoning_content` | Medium | No |
| Thinking vs non-thinking profiles | Faster tool steps, better final text | T3 data | Low | Only if T3 shows a need |
| Generative UI cards | Editable shot cards | IPI-1508, T6 | High | No |
| Context / memory tuning | Lower cost on long chats | Real usage data | Medium | No (effective context unverified; 256 KB request cap is bytes, not tokens) |
| Token and cost monitoring | Budget control | Gateway usage data | Low–Medium | Basic request/token/latency/error counts now; dashboards after pilot |
| Benchmarks and evals | Pick best model | Fixtures from §6 | Medium | No |
| Provider switching / fallback | Resilience | PR #48 (deferred) | High | No — fallback hides failures |
| Multi-agent (Chief of Staff) | One front door | IPI-1541 | High | No |

## 8. PR and Linear mapping

| Task | Linear | PR | Notes |
| --- | --- | --- | --- |
| T1 core QA | IPI-1552 | [#61](https://github.com/amoai-tech/ipix-open/pull/61) | Merged `1c40ce29b` (Dec 21); #62 can now retarget to `main` (T2 step 4) |
| T2/T3 NVIDIA certification | IPI-1514 | [#62](https://github.com/amoai-tech/ipix-open/pull/62) | Stacked on #61 |
| T4 model gateway | IPI-1552 step 4 | none yet | One PR from the IPI-1552 worktree |
| T5 identity and isolation | IPI-1504, IPI-1492, IPI-1494, IPI-1505 | [#15](https://github.com/amoai-tech/ipix-open/pull/15), [#16](https://github.com/amoai-tech/ipix-open/pull/16) | Existing plans |
| T6 staging | IPI-1542, IPI-1497 | — | The private Mastra service planned in ADR 001 (IPI-1542) |
| T7 approval/save | IPI-1495, IPI-1551 | — | Existing migrations |
| Deferred | IPI-1535 | [#48](https://github.com/amoai-tech/ipix-open/pull/48) | Has conflicts; leave |

**Missing tasks:** none required. T0 belongs to existing IPI-1514 / PR #62. Gaps 2–4 belong to IPI-1552 step 4 and IPI-1514. Add "sanitized model latency and usage logging" to IPI-1552 acceptance rather than opening a new issue.

## 9. Progress tracker (2026-12-19)

| Item | State | Evidence |
| --- | --- | --- |
| Planner tests on main | **PASS** | 45/45 this review |
| Planner tests with #61 + #62 | **PASS** | 64/64 this review |
| PR #61 required CI | **PASS** | merged to `main` as `1c40ce29b` on Dec 21 |
| PR #62 Codacy and review | **FAIL** | Codacy action required; 2 open threads |
| QA profile parameters | **DONE in PR #62 (LOCAL, code read); PR #62 not merged** | was FAIL on Dec 19 (temperature 0 outside (0, 1]); `4f47927d8` uses temperature 1 and top_p 0.95 |
| NVIDIA hosted inference + streaming | **PASS** (earlier) | IPI-1514 live runs |
| Live tool call + continuation | **PASS** (earlier), latest **FAIL** | IPI-1514 phases A–C; later phase C/D failures |
| Stop during active model stream | **FAIL** (latest) | IPI-1514 phase D |
| Model gateway in Planner | **NOT STARTED** | gap 2 |
| Retry processor | **DONE (code present, LOCAL code read); behaviour NOT VERIFIED** | present in `services/ipix-planner` since PR #61; **absent** from the native Planner in `agent-mastra/` (PR #91); T4 adds the native setting once; T6 observes zero provider retries (malformed tool calls may retry up to 2 times) |
| Trusted identity | **BLOCKED** | IPI-1504 Todo; IPI-1552 STOP |
| Tenant isolation | **BLOCKED** | depends on identity |
| Staging deploy at main | **PASS** | Railway SUCCESS `b5c87f2af` |
| Staging authenticated journey | **BLOCKED** | T4, T5 |
| Approval and save | **BLOCKED** | IPI-1495 Backlog |
| Production provider state | **NOT VERIFIED** | not inspected |

## 10. Official references

- Official Mastra NVIDIA provider: https://mastra.ai/models/providers/nvidia (T0; verify against installed 1.89.0 registry).
- NVIDIA model card and API reference: https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b · https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference
- NVIDIA NIM LLM docs (self-hosted; do not assume same parameters): https://docs.nvidia.com/nim/large-language-models/
- Model weights: https://huggingface.co/nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16
- OpenBot agent frameworks, pinned: https://github.com/CopilotKit/OpenBot/blob/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/docs/agent-frameworks.md (sections: Run on this OpenBot's models; Errors and retries; Turn off your model client's own retries; Mastra)
- OpenBot Mastra harness, pinned: https://github.com/CopilotKit/OpenBot/tree/e0fd8e72519c9cd28cda3f15e1651a509e409dc2/agent-mastra
- AG-UI Mastra integration, pinned: https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md
- Mastra Core 1.89.0 release: https://github.com/mastra-ai/mastra/releases/tag/@mastra%2Fcore@1.89.0 · docs https://mastra.ai/docs
- CopilotKit Mastra: https://docs.copilotkit.ai/mastra · human-in-the-loop https://docs.copilotkit.ai/mastra/human-in-the-loop/index
- AI SDK OpenAI-compatible providers (reference only; evaluate if a demonstrated gap remains): https://ai-sdk.dev/providers/openai-compatible-providers
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Railway Wait for CI: https://docs.railway.com/deployments/github-autodeploys#wait-for-ci · private networking https://docs.railway.com/guides/private-networking

## 11. Recommended next action

1. **Today:** T0 native registry/transport baseline and fix PR #62 — the temperature fix is done (see checkpoint); remaining: the two Autosana threads, valid Codacy findings (T2). Small, local, no live cost.
2. **In parallel:** let PR #61 finish browser CI and ask for approval of its exact head (T1).
3. **Then:** one separately authorized shared-budget native/Planner NVIDIA certification on the fixed #62 head and record the result in IPI-1514.
4. **Next PR:** model gateway, plus the retry processor added once to the native Planner (it has none yet), in the Planner's module in the shared `agent-mastra/` Mastra instance (T4, per the 2026-12-21 ADR correction), while identity (T5) continues in its own tasks.

No merge, deployment, production variable change, migration or paid inference is authorized by this documentation revision.
