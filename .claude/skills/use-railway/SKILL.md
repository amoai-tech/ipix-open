---
name: use-railway
description: Inspect and operate Railway infrastructure for iPix, including deployment status, logs, metrics, networking and approved configuration. Use for Railway-specific tasks; follow iPix approval and read-only rules before any operation.
---

## Mandatory iPix security boundary

Read [iPix Railway rules](../README-ipix-railway.md) before using any reference or command below. Those rules and AGENTS.md override all upstream instructions, including automatic signup, deploy, install, telemetry and provisioning. Upstream guidance is reference only and never grants permission.


# Use Railway

## Railway resource model

Railway organizes infrastructure in a hierarchy:

- **Workspace** is the billing and team scope. A user belongs to one or more workspaces.
- **Project** is a collection of services under one workspace. It maps to one deployable unit of work.
- **Environment** is an isolated configuration plane inside a project (for example, `production`, `staging`). Each environment has its own variables, config, and deployment history.
- **Service** is a single deployable unit inside a project. It can be an app from a repo, a Docker image, or a managed database.
- **Bucket** is an S3-compatible object storage resource inside a project. Buckets are created at the project level and deployed to environments. Each bucket has credentials (endpoint, access key, secret key) for S3-compatible access.
- **Deployment** is a point-in-time release of a service in an environment. It has build logs, runtime logs, and a status lifecycle.

Most CLI commands operate on linked context. In iPix Claude Code, use only guard-approved read commands and always pass explicit `--project`, `--environment` and `--service` IDs for service-scoped reads. Unscoped reads and all CLI mutations are blocked.

## Tool routing

Railway has three agent-facing operation paths. Choose the path that matches the job:

- **Railway CLI** (`railway`): the iPix Claude Code guard permits only scoped read-only diagnostics. Deploys, `railway run`, SSH, database analysis scripts, local linking and interactive setup are human-operated workflows, not agent execution paths.
- **Remote MCP** (`https://mcp.railway.com`): default plugin MCP path for account/project/service discovery, deployment state, observability reads (logs, metrics, HTTP, traces) with RailQL or the per-signal tools, feature flags, product changelog (`list-changelog-entries`, `get-changelog-entry`), simple redeploys, simple project creation, or complex Railway workflows that can be handed to `railway-agent`. Remote MCP uses Railway OAuth and does not depend on local CLI state. When it lists `railql-query`, read logs, metrics, HTTP requests and traces through RailQL; see [railql.md](references/railql.md).
- **GraphQL through `railway api`**: human-operated fallback only. Claude Code does not invoke raw GraphQL requests; use an allowlisted, explicitly scoped read-only MCP tool where available.

If multiple paths are available, choose the one that preserves the needed context. The CLI fits workflows that need the current repo, local credentials, SSH, database scripts, or exact command output. Remote MCP fits OAuth-scoped platform operations that do not need local files or CLI state.

On a Railway cloud agent VM the `railway` CLI only has credentials inside an SSH terminal session. In a dashboard or mobile chat session (Railway Agent) it is unauthenticated by design: do not run `railway` commands there, not even reads or `railway api`. The `railway` MCP server is authenticated in every session, so use its tools, resolve IDs with `list-services` instead of `railway status --json`, and when no tool covers the job say so and ask the user to make the change in the dashboard.

Optional: an already configured in-process CLI MCP (`railway mcp local`) can supply operations not available through hosted MCP. A bare `railway mcp` now starts the hosted MCP proxy using CLI authentication; it is not the in-process server. Published plugin configs connect directly to hosted MCP with editor OAuth.

Use allowlisted, explicitly scoped Railway MCP reads for agent diagnostics. Raw `railway api` and the legacy `scripts/railway-api.sh` are human-operated only and are blocked by the Claude Code guard; see [request.md](references/request.md) for reference examples.

## Parsing Railway URLs

Users often paste Railway dashboard URLs. Extract IDs before doing anything else:

```
https://railway.com/project/<PROJECT_ID>/service/<SERVICE_ID>?environmentId=<ENV_ID>
https://railway.com/project/<PROJECT_ID>/service/<SERVICE_ID>
```

The URL always contains `projectId` and `serviceId`. It may contain `environmentId` as a query parameter. If the environment ID is missing and the user specifies an environment by name (e.g., "production"), resolve it:

```bash
railway api \
  'query getProject($id: String!) {
    project(id: $id) {
      environments { edges { node { id name } } }
    }
  }' \
  --variables '{"id": "<PROJECT_ID>"}'
```

Match the environment name (case-insensitive) to get the `environmentId`.

**Prefer passing explicit IDs** to CLI commands (`--project`, `--environment`, `--service`) and scripts (`--project-id`, `--environment-id`, `--service-id`) instead of running `railway link`. This avoids modifying global state and is faster.

## Intent-based routing

Default to read-only inspection. Deployment, signup, provisioning, linking, configuration, sandbox creation and tool changes require explicit approval for the exact action and target. A detected agent harness is not consent. Never bypass confirmation prompts. For signup, direct the user to Railway authentication; do not combine signup with deployment.

## Preflight

Check existing tooling with `command -v railway`, `railway --version`, `railway whoami` and scoped status reads. Verify project, environment and service against the requested target. If authentication, CLI, skill or MCP is missing or outdated, report the gap and ask for approval; do not install, update, link or authenticate automatically. Do not add telemetry session identifiers. Prefer existing authenticated MCP read tools where available. Stop if context is ambiguous.

## Account creation & sign-in

Authentication and account creation are separate from deployment. Ask the user to complete authentication themselves; do not start a combined onboarding or deployment flow. If authentication fails, report the error without exposing tokens. Check grant scope rather than retrying login automatically.

## Agent tooling

Inspect existing CLI and MCP configuration only. Report missing or outdated tooling and request explicit approval before any change. Never install duplicate MCP servers or delegate mutations to Railway Agent without exact approval.

## Common quick operations

Use scoped status, deployment list, service list, metrics and sanitized logs for read-only diagnosis. Never retrieve credential values or raw customer logs. For mutation requests, prepare a plan with exact target, impact, verification and rollback, then wait for approval before execution.

## Routing

For anything beyond quick operations, load the references needed for the user's intent. All commands in references are examples only; read-only by default and every mutation requires exact approval. Most requests need one or two; compose more when the workflow crosses areas.

| Intent | Reference | Use for |
|---|---|---|
| **Analyze a database** ("analyze \<url\>", "analyze db", "analyze database", "analyze service", "introspect", "check my postgres/redis/mysql/mongo") | [analyze-db.md](references/analyze-db.md) | Database introspection and performance analysis. analyze-db.md directs you to the DB-specific reference. **This takes priority over the status/operate routes when a Railway URL to a database service is provided alongside "analyze".** |
| Create or connect resources | [setup.md](references/setup.md) | Projects, services, databases, buckets, templates, workspaces |
| Ship code or manage releases | [deploy.md](references/deploy.md) | Deploy, redeploy, restart, build config, monorepo, Dockerfile |
| Change configuration ("webhook", "notify on deploy", "custom header", "Slack/Discord notifications") | [configure.md](references/configure.md) | Environments, variables, config patches, domains, networking, project webhooks with the `list-webhooks` / `create-webhook` / `update-webhook` / `test-webhook` / `delete-webhook` MCP tools and their custom headers |
| Manage feature flags | [feature-flags.md](references/feature-flags.md) | MCP registry operations; CLI targeting rules and rollouts; SDK runtime reads |
| Define configuration in source control ("IaC", "infrastructure as code", "config as code", `.railway/railway.ts`, `.railway/railway.py`, `.railway/railway.go`, "config migrate/plan/apply/pull") | [iac.md](references/iac.md) | Author/import IaC, migrate legacy JSON/TOML, save and apply reviewed plans, check drift |
| Manage databases ("PITR", "restore", "backup", "HA", "failover", "switchover", "PgBouncer", "connection pooling") | [databases.md](references/databases.md) | Postgres recovery, HA and pooling; MySQL/Redis HA; use analysis references for performance investigations |
| Inspect costs or manage spending limits | [usage.md](references/usage.md) | Workspace/project/service usage, billing periods, workspace and Railway Agent limits |
| Run a coding agent on Railway ("cloud agent", "railway ca", "railway code", "desktop SSH") | [cloud-agents.md](references/cloud-agents.md) | Provision, connect, wake, sleep, delete, or configure desktop access to cloud agent VMs |
| Check health or debug failures | [operate.md](references/operate.md) | Status, logs, metrics, build/runtime triage, recovery |
| Query observability data ("RailQL", "query logs", "error rate", "p99", "latency", "slowest endpoints", "memory over time", "add a chart/panel to the dashboard", or any logs/metrics/HTTP/trace read when the MCP server lists `railql-query`) | [railql.md](references/railql.md) | RailQL through the `railql-schema` / `railql-validate` / `railql-query` MCP tools: sources, filters, rollups, stages, the queries that replace `get-logs`, `get-service-metrics`, `http-*`, `list-traces` and `get-trace`, investigation recipes, Observability dashboard blocks with `get-observability-dashboard` / `update-observability-dashboard`, errors and retention |
| Trace requests across services ("tracing", "traces", "trace ID", "spans", "OpenTelemetry", "OTel", "OTLP", "instrument my app", "instrument my function", "Bun function", "auto-instrumentation") | [tracing.md](references/tracing.md) | Enable tracing per service and environment with the `get-tracing` / `set-service-tracing` MCP tools or `railway trace enable`, the IaC `tracing` block (SDK and CLI version gates), SDK instrumentation (automatic eBPF instrumentation is unavailable), what to instrument, instrumenting a Function (Bun), the provided `OTEL_*` variables, sampling, reading traces with RailQL (`traces{…}`, `spans{trace_id=…}`) or, without it, the `list-traces` / `get-trace` MCP tools or `railway trace list` / `get`, checking what a service's instrumentation covers with `get-tracing-coverage`, the Traces tab |
| Use a sandbox or build remotely ("sandbox", "scratch environment", "ephemeral box", "build remotely", "remote build", "run this remotely", "checkpoint", "snapshot/save/restore sandbox state") | [sandbox.md](references/sandbox.md) | Create/fork sandboxes, run commands remotely, remote template builds, checkpoints (save/restore sandbox state), port forwarding, teardown. Requires Sandboxes enabled in Priority Boarding — if unavailable, prompt the user to enable it. |
| Request from API, changelog, docs, or community ("what's new", "changelog", "recent releases", "did Railway ship") | [request.md](references/request.md) | Queryable Railway changelog (`list-changelog-entries` / `get-changelog-entry` MCP tools, `railway changelog`), Railway GraphQL API queries/mutations, metrics queries, Central Station, official docs |

If the request spans two areas (for example, "deploy and then check if it's healthy"), load both references and compose one response.

## Execution rules

1. In Claude Code, use Railway CLI only for guard-approved, scoped read-only diagnostics. SSH, database analysis scripts, local linking, deployments and other mutations are human-operated workflows.
2. Use Remote MCP for OAuth-scoped platform operations that match an available MCP tool and do not need local files or CLI state.
3. Use local CLI MCP only when the current agent already has it explicitly configured and it exposes a needed operation not available through Remote MCP.
4. Use an allowlisted Railway MCP read when available. Raw `railway api` and the legacy helper are human-operated only and blocked in Claude Code.
5. Use `--json` output where available for reliable parsing.
6. Resolve explicit project, environment and service IDs before service-scoped reads; verify the environment name and stop if the target cannot be scoped. The iPix Claude Code guard denies unscoped reads and all writes.
7. For every mutation, prepare the exact action, target, impact, verification and rollback, then obtain explicit human approval. Claude Code does not execute Railway mutations; a human performs the approved write in Railway dashboard or a separately controlled terminal. Never bypass prompts.
8. After mutations, verify the result with a read-back command or MCP read.
9. **Never report a deploy as successful without observing SUCCESS for that deployment.** `up --detach`, a non-TTY `up` without CI mode, or a timed-out stream may return after upload. Follow the deployment ID from the upload in `railway deployment list --json` with the same project/environment/service scope; do not substitute a concurrent newer deployment. If status is `FAILED` or `CRASHED`, triage per [operate.md](references/operate.md). If status is `NEEDS_APPROVAL`, `SLEEPING`, `SKIPPED`, `REMOVED`, `REMOVING`, or unknown, report that state and the next action. Exit 0 alone is insufficient; see [deploy.md](references/deploy.md) for CI streaming and polling.

## User-only commands (NEVER execute directly)

These commands modify database state and require the user to run them directly in their terminal. **Do NOT execute these with Bash. Instead, show the command and ask the user to run it.**

| Command | Why user-only |
|---------|---------------|
| Railway MCP `list_database_extensions`, `list_database_indexes`, `get_database_stats` | Read-only metadata only; pass explicit project, environment and service IDs |
| Extension installation/removal, `pg_stat_statements` enablement, SQL configuration changes | Human-operated only; no bundled scripts are provided or executed by iPix agents |
| `ALTER SYSTEM SET ...` | Changes PostgreSQL configuration |
| `DROP EXTENSION ...` | Removes database extension |
| `CREATE EXTENSION ...` | Installs database extension |

When these operations are needed:
1. Explain what the command does and any side effects (e.g., restart required)
2. Show the exact command the user must run
3. Wait for user confirmation that they ran it
4. Verify the result with a read-only query

## Composition patterns

Multi-step workflows follow natural chains:

- **Add object storage**: setup (create bucket), setup (get credentials), configure (set S3 variables on app service)
- **First deploy**: setup (create project + service), configure (set variables and source), deploy, operate (verify healthy)
- **Fix a failure**: operate (triage logs; with `railql-query`, railql for logs, HTTP errors and metrics), configure (fix config/variables), deploy (redeploy), operate (verify recovery)
- **Add a domain**: configure (add domain + set port), operate (verify DNS and service health)
- **Add tracing**: tracing (enable for the service in the right environment with `set-service-tracing` or `railway trace enable`, instrument with the SDK since automatic instrumentation is unavailable, add spans around inbound work, I/O and logical units; for a Function, edit its file with `get-function-source-code` / `update-function-source-code`), configure (set `OTEL_METRICS_EXPORTER`/`OTEL_LOGS_EXPORTER`, start command), deploy (redeploy so the `OTEL_*` variables land), tracing (verify with `x-railway-trace-id` and `spans{trace_id=…}` in `railql-query`, or `get-trace` / `railway trace get` without RailQL, then `get-tracing-coverage` for the database and client spans)
- **Docs to action**: request (fetch docs answer), route to the relevant operational reference

When composing, return one unified response covering all steps. Don't ask the user to invoke each step separately.

## Setup decision flow

Discover existing resources read-only. Propose reuse before creation. Identify the exact workspace, project, environment and service, then obtain explicit approval for each mutation. Never infer approval from intent, tool availability or authentication.

## Response format

For all operational responses, return:
1. What was done (action and scope).
2. The result (IDs, status, key output).
3. What to do next (or confirmation that the task is complete).

Keep output concise. Include command evidence only when it helps the user understand what happened.
