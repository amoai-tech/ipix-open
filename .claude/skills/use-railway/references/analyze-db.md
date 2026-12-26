# Database Analysis — iPix Read-Only Workflow

This is the iPix-safe database inspection path. The upstream database-analysis Python/SSH scripts are intentionally not included: they rely on raw GraphQL credentials, SSH and direct database access, which are outside the agent's least-privilege boundary. Do not recreate or invoke them.

## Resolve the exact resource

1. If the user provides a Railway URL, extract its project, service and environment IDs.
2. Otherwise use the read-only Railway MCP discovery tools to list projects and services. Resolve the environment explicitly; never assume production or linked context.
3. If multiple projects, environments or services match, ask the user to choose before continuing.
4. For every service-scoped MCP read, pass explicit `projectId`, `environmentId` and `serviceId` values.

## Collect only supported read-only evidence

Use the allowlisted Railway MCP tools where relevant:

- `describe_service` — service state, latest deployment, domains, volumes and non-secret configuration metadata.
- `describe_database` and `audit_database` — database service metadata and supported read-only checks.
- `get_database_stats` — available database statistics.
- `list_database_indexes` and `list_database_extensions` — index and extension metadata.
- `get_database_upgrade_status` — current upgrade status.
- `railql_schema` then `railql_query` — available metrics, logs, traces and bounded time-series evidence.
- `list_deployments` and `get_status` — deployment and environment health.

Never call `list_variables`, retrieve bucket credentials, print process environments, run SSH, issue raw GraphQL/HTTP requests, or execute bundled database scripts. The guard blocks these paths.

## Analysis rules

- State which data sources actually returned evidence and which are unavailable.
- Use bounded time ranges; start with the last 24 hours for log-row searches and narrow by service and error level.
- Separate observed facts from hypotheses. Do not infer query plans, connection counts, cache hit ratios, vacuum health, table sizes or top queries unless the allowed tools or the user supplied those exact values.
- Use the database-specific references as reasoning guides only when corresponding metrics are present in the returned data or supplied by the user.
- If direct SQL or SSH evidence is required, explain the gap and provide a human-operated, read-only query plan. Do not run it yourself.
- Never include credentials, raw customer data or unredacted sensitive log lines in the report.

## Output

1. **Target:** project, environment and service names plus IDs.
2. **Health:** current deployment/database state and time range inspected.
3. **Evidence:** concise tables of returned metrics, index/extension metadata and sanitized errors.
4. **Limitations:** unavailable evidence and what cannot be concluded.
5. **Recommendations:** prioritized, evidence-backed next steps. Any write, restart, extension change or database migration requires a separate human-approved workflow.

## Database-specific reasoning

- [PostgreSQL](analyze-db-postgres.md)
- [MySQL](analyze-db-mysql.md)
- [Redis](analyze-db-redis.md)
- [MongoDB](analyze-db-mongo.md)
