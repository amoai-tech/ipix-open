# iPix Mastra completion plan (what is missing, and in what order)

Status: proposal for review. Evidence date 2026-12-23. Nothing here changes code, data, credentials or deployments.
Builds on [18-mastra-master-plan.md](18-mastra-master-plan.md), [19-openbot-copilotkit-plan.md](19-openbot-copilotkit-plan.md) and
[adr/001-migrate-ipix-into-openbot.md](adr/001-migrate-ipix-into-openbot.md). Where they disagree with this file, they win until reconciled.

## 1. Answer first

The new runtime (`agent-mastra`, one Mastra server, agents `openbot` and `production-planner`) is the right base. It has the Planner
core, its schemas, an eval and a fail-closed gate. It does **not** yet have: a connected, authenticated OpenBot-to-Mastra Bot, trusted
per-user identity, business tools against Supabase, durable workflow state, the Brand Intelligence workflow, the shoot-plan review
(approval) workflow, a Brand Knowledge agent, or a Chief of Staff. Customers see none of the Planner yet: it is deliberately absent from
the server's roster (`config/ipix/README.md`).

## 2. Verified facts (this repository, `origin/main` and live read-only checks)

| Fact | Evidence |
| --- | --- |
| One Mastra runtime, Core 1.89.0, CLI 1.43.0, Bun 1.4.5; AG-UI Mastra 2.1.1 (dev only) | `agent-mastra/package.json` |
| No `@mastra/pg`, `@mastra/memory`, `@mastra/observability` dependency | same file |
| Planner business modules are byte copies of the legacy ones; gate fails closed without a server grant | PR #91, `planner.test.ts` |
| Signed image built from main and smoke-tested for both providers | image workflow run 51140518728 |
| Staging Mastra service runs that image; private-network checks pass: health 200, no or wrong token 401, agents `openbot` and `production-planner` | read-only probe 2026-12-22 |
| `/openbot/capabilities` declares only `openbot.runGuidance`; the Planner declares none | same probe |
| `config/ipix` keeps the Planner out of the active roster and says not to register it by hand until IPI-1492 and IPI-1493 prove identity, isolation and discovery | `config/ipix/README.md` |
| Image package `ghcr.io/amoai-tech/ipix-mastra` is **public** (anonymous pull works) | anonymous manifest request returned 200 |
| A production-environment Railway service `ipix-mastra` exists with no deployment, a different builder, and variables that include a database URL, Cloudinary, Composio and Firecrawl keys (names only inspected) | read-only service description |
| PR #94 (open) connects OpenBot to Mastra with the existing token | GitHub |

Not verified: PR #94's deployed behaviour, Supabase schema and RLS for these tools, any authenticated run, Linear task reconciliation.

## 3. Gap table: legacy iPix vs iPix Open

Legacy source: `ipixai` `src/mastra` (read-only reference; do not copy its runtime, database certificate or server wholesale).

| Capability | Legacy | iPix Open | Decision |
| --- | --- | --- | --- |
| Production Planner, plan schemas, composition, product refs, reference shot lists | yes | yes | Keep; extend |
| Planner tool gate (`planner-tool-gate.ts`) | yes | new gate in `ipix/planner.ts` | Keep new; port missing cases as tests |
| Brand Intelligence tools and workflow | yes | missing | Adapt (P1) |
| Shoot-plan review workflow (suspend, approve, resume) | yes | missing | Adapt (P1) |
| Workspace context, workflow identity | yes | different architecture | Adapt onto verified OpenBot identity only |
| Thread persistence, run control | yes | OpenBot owns conversations and Stop | Reuse OpenBot; do not port |
| Postgres store (`pg-store.ts`) | yes | missing | Evaluate (only if workflows must survive restart) |
| Server authentication | yes | token on every route but `/health` | Keep new; PR #94 for the Bot connection |
| Sentry | yes | missing | Evaluate after native tracing |
| Planner evals | no | yes | Expand |

## 4. Target shape

```mermaid
flowchart LR
  U[Brand user] --> OB[OpenBot: chat, models, approvals, UI]
  OB -->|signed run identity, managed token, private network| M[One Mastra runtime]
  M --> A1[openbot]
  M --> A2[production-planner]
  M -.later.-> A3[brand-knowledge]
  M -.later.-> A4[chief-of-staff]
  M --> T[Authorized business tools]
  T --> S[(Supabase: RLS and grants)]
  M --> W[Workflows: brand research, shoot-plan review]
  W -->|suspend| OB
  OB -->|human approves exact revision| W
  W -->|save once, idempotent| S
```

Rules: one runtime per environment; conversations stay in OpenBot; only the approved revision reaches Supabase; totals and permission
checks are ordinary code, never the model; crawled web text is data, not instructions.

## 5. Phases (each ends with evidence; stop conditions stop the next phase)

### Phase 1 (P0): secure foundation
1. Merge or supersede PR #94 after review; verify valid token accepted, missing or wrong token refused, from OpenBot over the private network.
2. Decide the model route: confirm what the OpenBot server needs from a Mastra Bot to route model selection (the server source is not in this
   repository; read [agent-frameworks.md](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md) and the pinned release
   notes first). Add nothing until the requirement is confirmed.
3. Trusted identity (IPI-1504): resolve user and organization on the server from the signed run identity, never from browser-sent ids.
4. Tenant isolation (IPI-1492): two real organizations, both directions, expired and removed members refused.
5. Make the image package private and give Railway a pull credential, or switch the deploy to a private source build. Owner action.
- Register in OpenBot only the `openbot` agent until step 3 and 4 pass; do not register `production-planner` by hand (`config/ipix/README.md`).
- Stop: any failure keeps Planner and business tools disabled.

### Phase 2 (P1): business tools on Supabase
Structured tools first: brand profile, products, guidelines. User-scoped credentials plus RLS; never a service-role key. Reuse the schema plan in
[supa/03-Supabase-business-schema-plan.md](supa/03-Supabase-business-schema-plan.md) and the `ipix-supabase` rules. Evidence: a user reads their
own brand; the same call for another organization is refused.

### Phase 3 (P1): Planner journey with approval
Adapt the legacy `shoot-plan-review` workflow onto native suspend and resume plus OpenBot's approval card (PR #86, PR #89). Evidence:
Maaji six-look plan at USD 5,000 (fixture total 4,590); revise to 3,500 (stays `needs_input`, over-ceiling message); approve saves the exact
revision once; reject saves nothing; a retried approval does not duplicate; refresh and restart keep state.

### Phase 4 (P1): durable workflow state (only if Phase 3 needs it)
Evaluate `@mastra/pg` `PostgresStore` on an isolated staging database and dedicated schema. Pin versions compatible with Core 1.89.0 and check the
installed types before use. Evidence: suspend, restart Mastra, resume the same authorized run. Stop on wrong database, unexpected schema changes
or excess grants. Adapt only the configuration ideas from the legacy `pg-store.ts`.

### Phase 5 (P1): Brand Intelligence, Brand Knowledge, Chief of Staff
Adapt the legacy research tools and workflow (Firecrawl, structured profile, sources kept, human review before save). Then register
`brand-knowledge` and `chief-of-staff` in the same runtime; start with an explicit workflow (brand context, then Planner), and evaluate native
delegation only afterwards.

### Phase 6 (P1/P2): quality
Evals for budget, brand facts, tool choice, security (Brand A cannot read Brand B), approval and recovery; native tracing before Sentry;
redact credentials and personal data from traces. Memory and knowledge retrieval only when OpenBot's own context is shown to be insufficient.

## 6. Do not

Add a second Mastra server or one service per agent; copy the whole legacy app; upgrade Mastra during these phases; use the managed agent token
as user authorization; let the model compute totals; run migrations or point a store at a production database without review; make the
image public to avoid registry credentials.

## 7. Open decisions and blockers

| Item | Needed from | Status |
| --- | --- | --- |
| Make image package private; Railway plan and pull credential | Owner | Open |
| Production-environment `ipix-mastra` service (undeployed, holds production-grade variable names): keep, or remove | Owner | Open; not touched |
| PR #94 review and merge | Owner | Open |
| Sign in to staging and add the Mastra Bot (`openbot` agent only) | Owner | Open |
| Identity design approval (IPI-1504) | Owner | Open |

## 8. References

- Mastra: [docs](https://mastra.ai/docs), [workflows](https://mastra.ai/docs/workflows/overview), [suspend and resume](https://mastra.ai/docs/workflows/suspend-and-resume), [storage](https://mastra.ai/docs/storage), [memory](https://mastra.ai/docs/memory/overview), [evals](https://mastra.ai/docs/evals/overview), [observability](https://mastra.ai/docs/observability/overview), [repository](https://github.com/mastra-ai/mastra)
- OpenBot: [agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md), [agent-mastra](https://github.com/CopilotKit/OpenBot/tree/main/agent-mastra), [business-intelligence example](https://github.com/CopilotKit/OpenBot/tree/main/examples/business-intelligence)
- CopilotKit: [Mastra](https://docs.copilotkit.ai/mastra), [human in the loop](https://docs.copilotkit.ai/mastra/human-in-the-loop/index); AG-UI: [docs](https://docs.ag-ui.com/)
- Supabase: [row level security](https://supabase.com/docs/guides/database/postgres/row-level-security); Railway: [private registries](https://docs.railway.com/guides/private-registries), [private networking](https://docs.railway.com/guides/private-networking)
- Repository: [agent-mastra](https://github.com/amoai-tech/ipix-open/tree/main/agent-mastra), [config/ipix](https://github.com/amoai-tech/ipix-open/tree/main/config/ipix); legacy: [ipixai src/mastra](https://github.com/amoai-tech/ipixai/tree/main/src/mastra)
