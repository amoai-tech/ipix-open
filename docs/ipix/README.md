# iPix Open — Documentation index

Start here. iPix is an AI-native fashion workspace built on OpenBot. The first milestone is a secure six-look photoshoot: select a brand, ask for a shot list and budget, edit, approve the exact revision and save one production record. This index separates product plans, mandatory engineering rules, operating runbooks and historical evidence.

## 1. Numbered reading order

New iPix planning documents use a stable two-digit prefix and a descriptive kebab-case filename. Existing rule/runbook/ADR filenames are deliberately kept at their original paths (including the already-numbered 03 database plan) because scripts, agent skills, open PRs, bookmarks and Linear refer to them. Their navigation numbers below establish reading order without breaking those consumers. Do not renumber published links just for sorting.

| No. | Document | Purpose / status |
| --- | --- | --- |
| 00 | [Engineering rules](engineering-rules.md) | Mandatory — worktrees, security, reuse, release rules. Read first. |
| 01 | [OpenBot feature catalog](01-openbot-feature-catalog.md) | Research — current and candidate native capabilities, core/MVP/advanced use cases, scores, sources and proof. |
| 02 | [iPix implementation roadmap](02-openbot-implementation-roadmap.md) | Proposed — first secure journey, task impact, reuse, gates and roadmap. |
| 03 | [Supabase business schema plan](supa/03-Supabase-business-schema-plan.md) | Proposed — first 10 candidate business tables, expand toward 27 after dependency closure; RLS, grants and saves ([PR #31](https://github.com/amoai-tech/ipix-open/pull/31)). |
| 04 | [ADR 001 — OpenBot-first architecture](adr/001-migrate-ipix-into-openbot.md) | Decision record — service and data ownership; downstream certification pending. |
| 05 | [Phase 2 — Upgradeable architecture](phase-2-upgradeable-architecture.md) | Proposed — service isolation, upgrade strategy and implementation sequence ([PR #30](https://github.com/amoai-tech/ipix-open/pull/30)). |
| 06 | [Upstream upgrade automation](upstream-automation.md) | Operating runbook — protected paths, review, publication and recovery. |
| 07 | [Managed Mastra upgrades](mastra-upgrades.md) | Operating runbook — Renovate, pins, CI and generic harness smoke; not Planner registration. |
| 08 | [Development workflow](development.md) | Operating rules — Linear, shared PRs, independent workstreams and safe integration. |
| 09 | [OpenBot v1.2.7 upgrade](upgrade-v1.2.7.md) | Release evidence — recheck current pins and deployed revision. |
| 10 | [Clean v1.2.2 foundation](clean-v122-foundation.md) | Historical foundation; not a current release instruction. |
| 11 | [Native OpenBot, PostgreSQL, Supabase and Mastra plan](11-openbot-postgres-supabase-mastra-plan.md) | Proposed integration guide — current release baseline, Chief of Staff, native UI and tools, fashion journeys, isolated SaaS rollout and release gates. |
| 12 | [Chief of Staff and fashion AI team](12-chief-of-staff-agent-plan.md) | Proposed — agent roles, shot/content planning, stakeholder journeys, native features, approvals and phased verification ([IPI-1541](https://linear.app/amo100/issue/IPI-1541)). |
| 13 | [Production Planner compute core](13-planner-core.md) | Implemented draft service — private Mastra `production-planner`, deterministic compute and synthetic native-stream evidence; real readers, identity, approval/save, Chief of Staff handoff and staging remain unverified dependencies. |
| 14 | [Roadmap V2 and progress tracker](14-roadmap-v2.md) | Historical delivery snapshot — IPI-1488; Dec 15, 2026, with Dec 16 evidence, Dec 18 addendum and Dec 19 update; Linear authoritative. |
| 15 | [AI-native dashboards](15-dashboards.md) | Proposed — shared dashboard foundation and fourteen module plans; IPI-1509/1508; [PR #57](https://github.com/amoai-tech/ipix-open/pull/57), source snapshot 2026-12-16. |
| 16 | [NVIDIA Nemotron for the Planner](16-nvidia-nemotron-plan.md) | Proposed — one NVIDIA model and one fashion workflow first: hosted API settings, model gateway, QA certification, tests and tracker; IPI-1552/1514, PRs #61/#62. Snapshot 2026-12-19. |
| 17 | [OpenBot v1.3.0 upgrade](17-openbot-v1.3.0-upgrade.md) | Release candidate — folder-by-folder reconciliation, held upstream workflows, evidence, blockers and rollback ([IPI-1548](https://linear.app/amo100/issue/IPI-1548)). |
| 18 | [Mastra master plan](18-mastra-master-plan.md) | Proposed — IPI-1548/1553, native shared runtime target governed by merged PR #83; implementation acceptance gates remain; supplements docs 02 (pilot execution) and 12 (role roster), phased gates, source snapshot 2026-12-21 ([PR #76](https://github.com/amoai-tech/ipix-open/pull/76)). |
| 19 | [OpenBot and CopilotKit plan](19-openbot-copilotkit-plan.md) | Proposed — IPI-1425, Core/MVP/Advanced, source snapshot 2026-12-21 ([PR #77](https://github.com/amoai-tech/ipix-open/pull/77)). |
| 20 | [Mastra completion plan](20-mastra-completion-plan.md) | Proposed — secure connection, identity, discovery, business tools and release evidence ([PR #97](https://github.com/amoai-tech/ipix-open/pull/97)). |

The 2026-12-21 owner correction supersedes the 2026-12-07 dedicated Planner destination: follow [ADR 001](adr/001-migrate-ipix-into-openbot.md) and [engineering rules](engineering-rules.md) for the gated native shared Mastra target. The old service is migration and rollback source only. Keep config/ipix/ canonical and upstream examples unchanged. OpenBot owns operational data; Supabase owns business records and membership. No implementation, customer-data transfer, runtime pin change or hosted migration is authorized by this plan.

## 2. Quick path by role

| Reader | Read in order |
| --- | --- |
| Product / coordinator | 00 → 01 → 02 → 03 → 04 → 14 → live Linear |
| AI/UI engineer | 00 → 01 → 02 → 04 → 05 → CopilotKit and Mastra skills |
| Database/security engineer | 00 → [API/migration rules](../api-and-migrations.md) → 03 → 04 → 02 |
| Release operator | 00 → 06 → 07 → 09 → native deployment guide |
| Agent executing a task | 00 → 08 → owning task/PR → relevant plan |

## 3. Native and engineering references

| Read | Purpose |
| --- | --- |
| [AGENTS.md](../../AGENTS.md) | Required agent instructions. |
| [API and migration rules](../api-and-migrations.md) | Compatibility, reviewed migrations and recovery. |
| [Native approvals](../approvals.md) | Native approval behavior; never substitutes for the distinct iPix business approval contract, verified identity and atomic exact-revision save. |
| [Native architecture](../architecture.md) and [configuration](../configuration.md) | Services, tenant packages and runtime configuration. |
| [Development](../development.md) and [deployment](../deployment.md) | Local setup, native quality checks and hosting requirements. |
| [Agent frameworks](../agent-frameworks.md) | Native external agent patterns, verify installed version. |
| [Mastra skill](../../.claude/skills/mastra/SKILL.md) and [CopilotKit skill](../../.claude/skills/copilotkit/SKILL.md) | Planner migration, isolation, native transport and UI reuse. |
| [App guidelines](../app-guidelines.md) and [design system](../design-system.md) | Required UI rules and reusable components. |
| [Local upstream documentation index](../README.md) | Docs in this checkout; do not assume they match hosted binary. |
| [Official upstream docs](https://github.com/CopilotKit/OpenBot/tree/main/docs) and [releases](https://github.com/CopilotKit/OpenBot/releases) | Moving research references; use version-pinned docs/manifest for implementation. |

## 4. Implementation order and source of truth

| Workstream | Existing tracker |
| --- | --- |
| Architecture reconciliation | [IPI-1489](https://linear.app/amo100/issue/IPI-1489) |
| Foundation and tenant deployment | [IPI-1490](https://linear.app/amo100/issue/IPI-1490), [IPI-1491](https://linear.app/amo100/issue/IPI-1491) |
| Database inventory and governance | [IPI-1512](https://linear.app/amo100/issue/IPI-1512), [IPI-1506](https://linear.app/amo100/issue/IPI-1506) |
| Business schema after accepted manifest, identity contract and single-writer handoff | [IPI-1513](https://linear.app/amo100/issue/IPI-1513), [IPI-1529](https://linear.app/amo100/issue/IPI-1529) |
| Identity contract in parallel with inventory/tooling; isolated business-data QA after schema | [IPI-1505](https://linear.app/amo100/issue/IPI-1505), [IPI-1504](https://linear.app/amo100/issue/IPI-1504), [IPI-1492](https://linear.app/amo100/issue/IPI-1492) |
| Planner, authorized data and approved save | [IPI-1493](https://linear.app/amo100/issue/IPI-1493), [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1495](https://linear.app/amo100/issue/IPI-1495) |
| Recovery and hosted certification | [IPI-1496](https://linear.app/amo100/issue/IPI-1496), [IPI-1497](https://linear.app/amo100/issue/IPI-1497) |

Use [live Linear](https://linear.app/amo100/view/ipix-open-e511a4531c9d) for requirements/status/dependencies, current origin/main and installed types for source, actual database for grants/RLS, and Railway for deployed identity. A merged document or green CI is not runtime proof. This order does not alter existing task dependencies or authorize blocked work.

## 5. Maintain this index

- Add new numbered planning docs using the next unused navigation number that no merged document or open PR claims (11–13 are merged; 14 is reserved by PR #58 and 15 by PR #57; next candidate 16, recheck live inventory), with purpose, status, owner, source snapshot and exact reference links. Maintain one canonical document per topic.
- Add or move links in the same PR; preserve compatibility paths and all external references. Numbered navigation is preferred over renaming a stable runbook.
- Classify current policy, proposed plan, historical evidence and runtime status. Use current Linear and GitHub rather than duplicating stale task status. Refresh the feature catalog only when a release changes a relevant capability.
- Validate tracked relative links, code fences and staged whitespace; preserve upstream docs, avoid publishing credentials/customer records or local-only notes. Root README onboarding remains owned by its existing PR.
