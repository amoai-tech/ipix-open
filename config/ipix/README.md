# iPix application configuration

This is the main iPix web application package, adapted from the pinned OpenBot
Fintech example. Upstream examples remain unchanged for upgrades and comparison.

- The iPix checkout defaults to config/ipix. Select the original Fintech
  example explicitly with TENANT_PACKAGE_DIR=../examples/fintech. The upstream
  example files remain unchanged. Compose refuses missing or unreadable required
  YAML and mounts the iPix package read-only.
- For a local frontend build set `TENANT_PACKAGE_DIR` to the absolute
  `config/ipix` path; for the packaged Railway image use `/app/config/ipix`.
  The pinned Dockerfile builds the branded frontend and includes the fashion
  package read-only. Keep the upstream /init and backend image unchanged.
- A separate deployment ID and database are required for synthetic evaluations.
  Never select a new package against a running customer database without review:
  seeded IDs, grants, memberships, memory and channels may change. Preserve the
  existing package ID; do not reset or share volumes.
- No real brand data, management MCP access or production writes are enabled
  by this package. The Mastra Planner is intentionally absent from the server's
  active agent roster and channel grants. The Compose server receives .env via
  env_file, but Planner variables cannot activate an agent that is not declared.
  IPI-1492 and IPI-1493 must prove per-user identity, tenant isolation and exact
  agent discovery before a reviewed code change registers the Planner. Do not
  manually register it or reuse an earlier pilot roster with real brand data.
  Existing pilot installations must verify and remove any previously registered
  Planner and its grants before allowing user access; this package does not
  certify cleanup of existing database state.
- Neither default coworker is granted bot-creator or skill-creator. Their definitions
  are retained for explicit authorized operator grants; ordinary fashion conversations
  do not offer authoring tools. The native slash menu lists granted skills only;
  the skill catalog summaries explain the required operator grant. Existing
  user-edited grants must be checked separately.
  OpenBot's own user permissions and human confirmation still govern actual writes.
- Knowledge YAML is validated metadata, not a connected data source. Google Drive
  and Notion require the person's authorized Connections and applicable Bot grants.
  OneDrive is not supported by the pinned server; no ingestion is promised.
- The model and built-in skill instructions retain the upstream supported
  schema; verify the configured credential can access the model at runtime.
- The Campaign Research Desk (`agents/research-desk.yaml`, IPI-1602 / IPI-1614) is
  loaded from `agents/` with the `Campaign Research` channel and the
  `campaign-research`, `check-sources` and `campaign-whats-changed` skills. Its
  skills declare `@research/search`, `@research/fetch` and
  `ipix-brands/draft_shoot_plan`; declaring them grants nothing and adds no
  research provider, router, Planner or table. An administrator grants the
  research tools the deployment already offers and the existing iPix brands
  tools for the Planner handoff. `research-desk.yaml` replaces the optional
  catalog template; `docs/ipix/campaign-research-desk.md` holds the journey,
  brief contract and visual-evidence limits.
- Rollback: restore the previous TENANT_PACKAGE_DIR and rebuild/restart the
  frontend and server. Use the verified backup for state restoration only if
  necessary; never delete existing volumes to switch packages.

Source: https://github.com/CopilotKit/OpenBot/tree/v1.2.2/examples/fintech
(ADAPT: configuration structure, general skills, seeded IDs; not finance roles
or grants). Loader reference:
https://github.com/CopilotKit/OpenBot/blob/v1.2.2/docs/configuration.md#tenant-package

```mermaid
flowchart TD
    A["Explicit config/ipix selection"] --> B["Generate iPix web brand"]
    A --> C["Read-only packaged config"]
    C --> D["Packaged OpenBot tenant loader"]
    D --> E["Production Assistant, Brand Knowledge and Campaign Research Desk"]
    D --> F["No remote Planner in shipped roster or channel grants"]
    F -.-> G["Future reviewed registration after IPI-1492/1493"]
```
