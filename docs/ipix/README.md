# iPix Open — Documentation index

Start here. iPix is an AI-native fashion workspace built on OpenBot. The first milestone is a secure six-look photoshoot: select a brand, ask for a shot list and budget, edit, approve the exact revision and save one production record. This index separates product plans, mandatory engineering rules, operating runbooks and historical evidence.

## 1. Documentation by topic

Numbers identify navigation categories, not filenames or release order. Keep published paths stable.

### 00 — Governance

| Document | Purpose / authority |
| --- | --- |
| [engineering-rules](engineering-rules.md) | Mandatory engineering rules |
| [development](development.md) | Development workflow |

### 10 — Product

| Document | Purpose / authority |
| --- | --- |
| [01-openbot-feature-catalog](01-openbot-feature-catalog.md) | Feature research |
| [02-openbot-implementation-roadmap](02-openbot-implementation-roadmap.md) | Canonical proposed product roadmap |
| [22-booking-system-master-plan](22-booking-system-master-plan.md) | Proposed booking product, architecture and delivery roadmap |

| [Creative Force competitor research and adaptation PRD](competitors/creative-force/README.md) | Proposed competitor research; not implementation authority |
| [Soona competitor research and adaptation](competitors/soona/README.md) | Historical UX and proposed AI adaptation; not implementation authority |

### 20 — Architecture

| Document | Purpose / authority |
| --- | --- |
| [001-migrate-ipix-into-openbot](adr/001-migrate-ipix-into-openbot.md) | Accepted decision and recorded corrections |
| [11-openbot-postgres-supabase-mastra-plan](11-openbot-postgres-supabase-mastra-plan.md) | Proposed integration guide |
| [phase-2-upgradeable-architecture](phase-2-upgradeable-architecture.md) | Historical topology proposal; ADR takes precedence |

### 30 — AI agents

| Document | Purpose / authority |
| --- | --- |
| [20-mastra-completion-plan](20-mastra-completion-plan.md) | Primary Mastra implementation guide; proposed |
| [12-chief-of-staff-agent-plan](12-chief-of-staff-agent-plan.md) | Role and delegation plan |
| [13-planner-core](13-planner-core.md) | Historical evidence for `services/ipix-planner/`; the current Planner is in `agent-mastra/src/mastra/ipix/` |
| [approval-and-save](approval-and-save.md) | Approve and save a shoot: design and gates; read its conditional decision note first |
| [brand-intelligence-contract](brand-intelligence-contract.md) | Brand Intelligence data contract; local candidate, not deployed |
| [21-langgraph-completion-plan](21-langgraph-completion-plan.md) | Proposed LangGraph plan, pending owner approval |
| [18-mastra-master-plan](18-mastra-master-plan.md) | Supporting reference; use completion plan for execution |

### 40 — Database

| Document | Purpose / authority |
| --- | --- |
| [README](database/README.md) | Schema planning and migration evidence |
| [local-supabase](local-supabase.md) | Local QA runbook |
| [studio-booking](studio-booking.md) | Book a studio: find and draft in chat, then send, approve and confirm on a signed-in page; switched off |
| [openbot-supabase-sign-in](openbot-supabase-sign-in.md) | Sign-in with Supabase; records the owner decision of one OpenBot per customer company |
| [in-openbot-review-screen](in-openbot-review-screen.md) | Design, not built: approve a shoot plan inside OpenBot |
| [README](../../supabase/README.md) | SQL implementation and tests |

### 50 — Dashboards

| Document | Purpose / authority |
| --- | --- |
| [15-dashboards](15-dashboards.md) | Dashboard master plan |
| [README](dashboards/README.md) | Module plans |
| [19-openbot-copilotkit-plan](19-openbot-copilotkit-plan.md) | UI integration reference |

### 60 — Operations

| Document | Purpose / authority |
| --- | --- |
| [railway](railway.md) | Deployment runbook |
| [environment-variable-reference](environment-variable-reference.md) | Variable names only, never values |
| [upstream-automation](upstream-automation.md) | Upgrade procedures |
| [mastra-upgrades](mastra-upgrades.md) | Dependency and runtime upgrade runbook |

### 90 — Historical evidence

| Document | Purpose / authority |
| --- | --- |
| [14-roadmap-v2](14-roadmap-v2.md) | Master progress tracker (IPI-1488), plus dated historical sections; Linear owns current status |
| [17-openbot-v1.3.0-upgrade](17-openbot-v1.3.0-upgrade.md) | Historical reconciliation; not current release instructions |
| [23-openbot-v1.4.5-upgrade](23-openbot-v1.4.5-upgrade.md) | Draft v1.4.5 reconciliation (IPI-1592); not merged or deployed |
| [upgrade-v1.2.7](upgrade-v1.2.7.md) | Historical release evidence |
| [clean-v122-foundation](clean-v122-foundation.md) | Historical foundation |
| [ipi-1552-native-planner-registry](upstream-patches/ipi-1552-native-planner-registry.md) | Patch provenance |

## 2. Quick path by role

| Reader | Read in order |
| --- | --- |
| Product | 00 → 10 → live Linear |
| AI engineer | 00 → 20 → 30 → 50 |
| Database/security | 00 → [API and migration rules](../api-and-migrations.md) → 20 → 40 |
| Release operator | 00 → 20 → 60 |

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

- Assign new documents to an existing topic category. Use descriptive stable filenames, purpose, status, owner, source snapshot and exact reference links. Maintain one canonical document per topic.
- Add or move links in the same PR; preserve compatibility paths and all external references. Numbered navigation is preferred over renaming a stable runbook.
- Classify current policy, proposed plan, historical evidence and runtime status. Use current Linear and GitHub rather than duplicating stale task status. Refresh the feature catalog only when a release changes a relevant capability.
- Validate tracked relative links, code fences and staged whitespace; preserve upstream docs, avoid publishing credentials/customer records or local-only notes. Root README onboarding remains owned by its existing PR.

- Separate proposed decisions from accepted ADRs; record owner acceptance before changing mandatory policy. Use [Diátaxis](https://diataxis.fr/) as a guide to reader needs, not a mandate to move every file.
- Read the configured release manifest and live Linear before using dated release or progress evidence. Native LangGraph certification is proposed under [IPI-1561](https://linear.app/amo100/issue/IPI-1561); do not infer runtime acceptance.
