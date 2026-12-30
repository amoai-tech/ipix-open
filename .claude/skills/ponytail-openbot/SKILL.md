---
name: ponytail-openbot
description: "Use when deciding whether a proposed OpenBot implementation, abstraction, or dependency is needed versus reusing existing code; or when explicitly asked for YAGNI, the smallest safe fix, or less boilerplate."
---

# Ponytail (OpenBot) — smallest safe working change

**Source — ADAPT:** https://github.com/amoai-tech/ipixai/tree/main/.agents/skills/ponytail

Understand the task, existing implementation, callers, and failure first. Lazy means **efficient, not careless**.

## Stop at the first rung that works

1. Does the change need to exist? Skip speculative work (YAGNI).
2. Does an existing OpenBot function, component, API, test or pattern solve it? Reuse it.
3. Does standard JavaScript, React, Bun, browser, CSS or a database constraint solve it natively?
4. Does an installed dependency solve it without adding another?
5. Can a small local edit solve it correctly?
6. Only then add the minimum custom implementation.

For bugs, trace callers and fix the **root cause** at the shared layer rather than patching each symptom. Deletion is preferable to addition when it preserves behavior.

## OpenBot guardrails

- OpenBot is a Bun/React/Vite application, not iPix Next.js. Respect `openbot-data-access`, `openbot-screen-layout` and `openbot-copy`.
- Reuse native Mastra/AG-UI. Keep iPix tenant tools, secrets and permissions out of the generic Bot; register dedicated iPix specialists in `agent-mastra/`, with one private runtime per environment and per-user authorization. Follow `docs/ipix/engineering-rules.md` and ADR 001, including the conditional Supabase MCP shoot-drafting gates. The legacy Planner service is migration/temporary rollback only; do not duplicate runtimes, API clients, run registries, gateways, memory, approvals or business storage.
- Never cut tenant authorization, exact human review, idempotent writes, data-loss safeguards, error recovery, accessibility or mandatory evidence.
- `tasks` owns workflow and proof; domain skills own domain correctness.

## Real-world example

An admin needs a new settings screen: reuse OpenBot's `PageShell`, existing form patterns and entity mutation factory instead of introducing a new UI library or direct browser `fetch`.

## Verify

For non-trivial logic, leave at least one decisive regression test. For risky actions, prove server authorization and durable readback. Report what was reused or skipped and why. A tiny wrong fix is not efficient.

## Official OpenBot reference index (version-aware)

For version-sensitive investigations read `.openbot-upstream.json` (upstreamRepository and upstreamCommit). The recorded commit is the upstream source baseline, not proof of the installed or deployed release. Compare local package metadata, lockfile, release policy and relevant iPix changes. Verify deployed image digest and release metadata when runtime matters. Never hardcode the current commit here; re-read the pin after every upgrade. If evidence is missing, report NOT VERIFIED.

Official repository: https://github.com/CopilotKit/OpenBot
Release discovery: https://github.com/CopilotKit/OpenBot/releases
For implementation evidence construct https://github.com/CopilotKit/OpenBot/blob/<upstreamCommit>/<path> using the current recorded commit. Retrieve pinned source using authorized tools when unavailable locally.

| Investigation | Upstream paths |
| --- | --- |
| Platform and configuration | docs/architecture.md, docs/configuration.md |
| Bot registration and model selection | docs/coworkers.md, docs/agent-frameworks.md |
| Human approval | docs/approvals.md |
| Connected tools | docs/plugins/mcp-by-url.md |
| Release and compatibility | docs/upstream-upgrades.md |

Start locally with config/ipix/README.md, config/ipix/agents.yaml, config/ipix/model.yaml, config/ipix/channels.yaml and docs/ipix/engineering-rules.md. Inspect actual callers, generated API contracts and native implementation before proposing changes. Use native registration, gateway, approval, thread and memory capabilities first; do not assume remote Mastra supports model selection. Never enable a Bot or grant access based on documentation alone. Preserve exact-revision human approval and tenant checks even if upstream permits automatic approval. Return pinned URL, local file/symbol, observed differences, reuse decision and test proposal. Latest upstream main is discovery only, not compatibility evidence.
