# iPix Railway security boundary

Source: https://github.com/railwayapp/railway-skills/tree/a4064f24f16d856f74d4183abacb876533776c82/plugins/railway/skills/use-railway

MIT license preserved in `use-railway/LICENSE`. Adapted the upstream skill metadata, routing, references and approval rules. Retained the legacy `railway-api.sh` helper and its offline token-handling test only; raw API execution is blocked in Claude Code. Dropped upstream database SSH/SQL scripts (`analyze-*.py`, `dal.py`, `enable-pg-stats.py`, `pg-extensions.py`): they are not used by iPix agents and conflict with the read-only boundary. Database inspection uses the allowlisted Railway MCP read tools. Refresh selectively at a recorded commit; reapply all safety edits and run security tests before accepting a refresh.

- Read AGENTS.md and docs/ipix/engineering-rules.md first. Default to read-only inspection. Verify explicit project, environment and service before operations; never infer environment from a service name.
- No deployment, redeployment, provisioning, deletion, configuration writes, feature flag changes, account creation, linking, database writes, tool installation or upgrades without explicit approval for the exact action. Never bypass prompts or use automatic signup/deploy flows. Production deployment requires separate explicit approval and verified CI and immutable release identity.
- Never print credentials, environment variable values, tokens, customer logs or traces. Use 1Password for approved credential operations. No external data transfer or telemetry activation without approval.
- Prefer existing authenticated CLI or OAuth MCP with least privilege; do not install or configure duplicate MCP servers. Inspect scripts before execution; upstream scripts are not authorization. Do not run database analysis scripts against production.
- OpenBot and Mastra engineering work must use this boundary for Railway operations. Preserve native runtime architecture, Supabase data and Cloudinary media. No new runtime agent or tools are granted by this skill.
- Verify approved deployments with deployed revision, health, sanitized logs and authenticated acceptance. Stop on ambiguous target, missing approval or failed checks.

## Operational gates

- Resolve the project, environment and service IDs independently; compare the environment name returned by Railway. For service-scoped CLI operations pass explicit IDs, not linked defaults. For MCP pass the corresponding explicit fields; if the tool cannot scope the operation, stop.
- Before stopping or removing a volume-backed service, compare aggregate record counts and latest activity using authorized read-only access, check public and private dependencies, verify fresh backup completion and retention, and document recovery steps. A backup request is not a completed backup. Restore testing requires separate approval and an isolated target; Railway restores volumes within the same project and environment. Never wipe a volume to remove a service. See https://docs.railway.com/volumes/backups.
- Use native Railway CLI and existing MCP. The legacy API helper is retained solely because bundled analysis scripts depend on it; do not invoke it directly. MongoDB/MySQL/Redis references are upstream reference only, not iPix execution paths.
- Claude Code permission prompts are defense in depth, not a substitute for Railway least-privilege credentials. Do not use bypassPermissions or unattended approval. Use an independently restricted read-only identity for unattended diagnostics. See https://code.claude.com/docs/en/permissions and https://code.claude.com/docs/en/hooks.
- After PR #117 lands, add this skill to the existing OpenBot and Mastra subagent routing; do not create another agent. Until then AGENTS.md remains the shared entry point.
- For upstream refresh: compare the pinned upstream tree with the proposed commit, review every changed executable and reference, reapply iPix restrictions, update the recorded pin and license attribution, run offline security regressions and native skill activation checks before merging.

## Claude Code permission profile

The checked-in `.claude/settings.json` runs a PreToolUse guard for Bash and Railway MCP calls. It permits a narrow allowlist of read-only operations; service-scoped reads require explicit project, environment and service IDs. It denies mutations, unscoped CLI reads, raw Railway HTTP/API calls, sensitive variable/credential reads, unknown MCP operations and Railway analysis scripts. The agent prepares mutation plans, but a human executes approved writes through Railway dashboard or a separately controlled terminal. Do not bypass the guard with another shell, executable path, script or connector. This is defense in depth, not a sandbox: enforce least privilege on the Railway identity and never expose write-capable credentials to unattended agents.

- CLI log reads require one explicit line limit (1–200); time-only selectors and Railway invocations through xargs are denied. A line limit does not sanitize customer data. Use approved sanitized diagnostics only. Railway MCP server names containing railway are checked against the read allowlist, including plugin names. The hook is defense in depth, not a substitute for read-only credentials.
