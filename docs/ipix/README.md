# iPix Open — Documentation index

Start here to develop, upgrade and operate iPix Open: an AI-native fashion workspace built on OpenBot. The first milestone is a secure six-look photoshoot: choose a brand, ask the Planner for a shot list and budget, review the exact revision, approve it and save one production record.

## 1. Start here

| Read | Purpose |
| --- | --- |
| [Engineering rules](engineering-rules.md) | Required repository, worktree, security, reuse and release rules. |
| [ADR 001 — OpenBot-first architecture](adr/001-migrate-ipix-into-openbot.md) | Architecture decisions, ownership boundaries and migration gates. |
| [Phase 2 — Upgradeable architecture](phase-2-upgradeable-architecture.md) | Proposed service isolation, upgrade strategy and implementation sequence ([PR #30](https://github.com/amoai-tech/ipix-open/pull/30)). |
| [Task queue](tasks-queue.md) | Linear ownership, task claims, review handoffs and rollout safety. |

The Phase 2 document is merged, but its proposed Planner service destination still requires owner approval and reconciliation with the existing ADR, engineering rules and Mastra skill before implementation. Keep `config/ipix/` canonical and upstream examples unchanged.

## 2. Database and security

| Read | Purpose |
| --- | --- |
| [Supabase business schema plan](supa/03-Supabase-business-schema-plan.md) | Select the first 10 candidate business tables, expand toward 27 only after dependency closure, and verify RLS, grants, identity and approved saves ([PR #31](https://github.com/amoai-tech/ipix-open/pull/31)). |
| [API and migration rules](../api-and-migrations.md) | Compatibility, reviewed migrations and recovery requirements. |
| [Native approvals](../approvals.md) | OpenBot approval behavior; business saves still require verified identity and exact-revision validation. |

OpenBot owns its operational database; Supabase owns fashion business records and business membership. Do not point OpenBot's native database connection at business Supabase. No approved schema, customer-data transfer or hosted migration is implied by a merged plan.

## 3. Upgrades and deployment

| Read | Purpose |
| --- | --- |
| [Clean v1.2.2 foundation](clean-v122-foundation.md) | Historical foundation candidate and local verification approach; not a current release instruction. |
| [OpenBot v1.2.7 upgrade](upgrade-v1.2.7.md) | Recorded source upgrade and verification gates; recheck current pins and deployed revision. |
| [Upstream upgrade automation](upstream-automation.md) | Protected paths, trusted upgrade proposals, review, publication and recovery. |
| [Managed Mastra upgrades](mastra-upgrades.md) | Renovate, exact dependencies, CI and generic harness smoke tests; not Planner registration. |
| [Native deployment guide](../deployment.md) | OpenBot runtime and hosting requirements. |

Keep one canonical iPix distribution; reuse upstream fixes and native features. Never treat CI success or a merged document as proof of deployment, tenant security or recovery.

## 4. Developer references

| Read | Purpose |
| --- | --- |
| [AGENTS.md](../../AGENTS.md) | Required instructions for engineering agents. |
| [OpenBot architecture](../architecture.md) | Native services and platform boundaries. |
| [Configuration](../configuration.md) | Supported tenant packages and runtime configuration. |
| [Development](../development.md) | Native development setup and quality checks. |
| [Agent frameworks](../agent-frameworks.md) | Supported remote agent integrations. |
| [Mastra migration skill](../../.claude/skills/mastra/SKILL.md) | Planner migration, isolation and native transport checks. |
| [App guidelines](../app-guidelines.md) and [design system](../design-system.md) | Native UI rules and reusable components. |
| [OpenBot documentation index](../README.md) | All upstream guides. |

## 5. Implementation order

| Workstream | Existing tracker |
| --- | --- |
| Architecture approval and reconciliation | [IPI-1489](https://linear.app/amo100/issue/IPI-1489) |
| Foundation and tenant deployment | [IPI-1490](https://linear.app/amo100/issue/IPI-1490), [IPI-1491](https://linear.app/amo100/issue/IPI-1491) |
| Read-only database inventory and governance | [IPI-1512](https://linear.app/amo100/issue/IPI-1512), [IPI-1506](https://linear.app/amo100/issue/IPI-1506) |
| Business schema after reviewed dependency and ownership handoff | [IPI-1513](https://linear.app/amo100/issue/IPI-1513) |
| Isolated QA and verified identity | [IPI-1505](https://linear.app/amo100/issue/IPI-1505), [IPI-1504](https://linear.app/amo100/issue/IPI-1504), [IPI-1492](https://linear.app/amo100/issue/IPI-1492) |
| Planner, authorized data and human-approved save | [IPI-1493](https://linear.app/amo100/issue/IPI-1493), [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1495](https://linear.app/amo100/issue/IPI-1495) |
| Recovery, upgrade and hosted certification | [IPI-1496](https://linear.app/amo100/issue/IPI-1496), [IPI-1497](https://linear.app/amo100/issue/IPI-1497) |

Use the [live Linear view](https://linear.app/amo100/view/ipix-open-e511a4531c9d) for current status, dependencies and ownership. This navigation order does not change task dependencies or authorize blocked work.

## 6. Maintain this index

When adding, moving or retiring an iPix document, update this index in the same PR. Link to tracked files using relative paths, distinguish proposals and historical evidence from current rules, and keep exact implementation evidence in the owning task/PR. Do not publish credentials, customer records or local-only notes. Preserve upstream documentation and use the existing root README onboarding PR for any future root-level navigation change.
