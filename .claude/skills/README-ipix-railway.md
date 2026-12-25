# iPix Railway security boundary

Source: https://github.com/railwayapp/railway-skills/tree/a4064f24f16d856f74d4183abacb876533776c82/plugins/railway/skills/use-railway

MIT license preserved in use-railway/LICENSE. Adapted upstream files: `use-railway/SKILL.md` (metadata, routing and approvals), `use-railway/references/setup.md` (onboarding), `use-railway/scripts/railway-api.sh` (remove telemetry headers), and `use-railway/scripts/railway-api.test.sh` (telemetry regression). Refresh selectively at a recorded commit; reapply all safety edits and run security tests before accepting a refresh.

- Read AGENTS.md and docs/ipix/engineering-rules.md first. Default to read-only inspection. Verify explicit project, environment and service before operations; never infer environment from a service name.
- No deployment, redeployment, provisioning, deletion, configuration writes, feature flag changes, account creation, linking, database writes, tool installation or upgrades without explicit approval for the exact action. Never bypass prompts or use automatic signup/deploy flows. Production deployment requires separate explicit approval and verified CI and immutable release identity.
- Never print credentials, environment variable values, tokens, customer logs or traces. Use 1Password for approved credential operations. No external data transfer or telemetry activation without approval.
- Prefer existing authenticated CLI or OAuth MCP with least privilege; do not install or configure duplicate MCP servers. Inspect scripts before execution; upstream scripts are not authorization. Do not run database analysis scripts against production.
- OpenBot and Mastra engineering work must use this boundary for Railway operations. Preserve native runtime architecture, Supabase data and Cloudinary media. No new runtime agent or tools are granted by this skill.
- Verify approved deployments with deployed revision, health, sanitized logs and authenticated acceptance. Stop on ambiguous target, missing approval or failed checks.
