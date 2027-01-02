# Native in-chat approval and booking — authoritative implementation plan

**Status: documentation only (checked 1 Jan 2027, ~02:45 UTC).** This document is the single authoritative implementation plan for moving the six external iPix business pages into the authenticated OpenBot experience. It does not authorize a merge, deployment, migration or authentication-boundary change. The older [approval-and-save.md](approval-and-save.md) is a historical decision log; where it differs on runtime versions, PR status, auth approach or upgrade order, this plan wins. Rejected approaches are kept only in the appendix.

**Goal:** one authenticated OpenBot application — one login, native editable forms, native approval cards, in-chat confirmation, no external business URLs/tabs/iframes or second sign-ins. Keep initial Google/Microsoft/OAuth and vendor connections; keep the consent backend's validation, RLS, grants and RPCs.

## 1. Verified baseline — one source of truth

| Item | Verified value | Status / caveat |
| --- | --- | --- |
| `origin/main` | `770c16ed72ca5a22c565c52a9b78fef9922ffb5c` (#184 merged 02:05 UTC) | Main CI is **failing** at last check |
| Main CI | [53073420424](https://github.com/amoai-tech/ipix-open/actions/runs/53073420424) | `tests (shard 3)` failed: recorded Mastra patch no longer applies after #184; `tests/compose.test.ts` stop-signal flake (exit 143). Browser jobs still running. **Not green.** |
| Release publish | [53073420629](https://github.com/amoai-tech/ipix-open/actions/runs/53073420629) | Success **no-op**: `classify` = “Not a release commit”; all release jobs skipped; **no artifact/version/digest**. Releases only come from `release/X.Y` PRs, never `main`. |
| OpenBot package / runtime pin | `package.json` 1.4.5; `config/openbot-runtime.json`: v1.4.5, source `59e0cf7…`, image `ghcr.io/copilotkit/openbot@sha256:8dcf055c…`; managed Mastra core 1.82.0 / CLI 1.38.0 | Pin verified. Staging deployment is **not** proven equal; last read-only staging: `0b5af51bf` (9 commits behind #184). |
| iPix Mastra binary | `config/ipix/mastra-release.json`: image `ghcr.io/amoai-tech/ipix-mastra@sha256:9771e8aa…`, source `80a1fe087`, core 1.91.0, CLI 1.44.1, bun 1.4.5 | Last read-only staging digest matches this pin. Source manifest still declares `@mastra/core` 1.89.0 / `mastra` 1.43.0 — **pin vs source mismatch is unresolved**; do not claim an upgrade completed. |
| App / agent libraries | App: `@copilotkit/react-core`/`@copilotkit/core` 1.93.1, `@ag-ui` 1.0.5. Agent-Mastra: `@ag-ui/mastra` 2.1.1, `@mastra/client-js` 1.65.0, `@mastra/deployer` 1.91.0, Zod 4.6.7 | Verified from manifests. **No CopilotKit or Mastra upgrade is required by this plan**; upgrade only if a required capability is proven missing and separately approved. |
| Existing upgrade PRs | PR #90 **merged** 31 Dec 05:11 UTC; PR #179 **merged** 31 Dec 08:19 UTC | Obsolete as “open” dependencies; do not schedule them again. |
| Staging read-only state | `ipix-open-staging` at `0b5af51bf`; `ipix-mastra-staging` at digest `9771e8aa…`; legacy `ipix-planner` has a WAITING deployment at `770c16e`; staging DB volume present, restored copy not running | #184 is **not deployed**. Backup schedule, last backup timestamp and key custody are **NOT VERIFIED**; deployment approval still required. |
| Current PRs | #181 open, head `bc1f6de21` (patch refresh), CI queued/stale CodeRabbit; #175 open, CI green, stale CodeRabbit; #177 docs draft; #185 open, 13 threads; #186 draft, 0 threads; #173 open/behind, opens external review; #157 draft/test-only; #176 draft/blocked | Source/CI checked 1 Jan; exact heads may advance. No merge by this plan. |
| Linear tasks | Identity IPI-1504; shoots IPI-1611/IPI-1495/IPI-1508; booking IPI-1612/IPI-1613/IPI-1593; studios **IPI-1621**; brand IPI-1620/IPI-1581/IPI-1587; cutover **IPI-1622**; master IPI-1488 | Task map approved; update existing tasks, no duplicates. |

**Not verified:** authenticated staging journeys, live sign-in behavior for the six routes, actual deployment of #184, backup/restore readiness, or any production behavior. Source tests and read-only checks are not staging proof.

## 2. Scope — six external business pages → native owners

| External route | Current source (`origin/main`) | Native replacement | Task | Phase |
| --- | --- | --- | --- | --- |
| `/oauth/plan` | `services/ipix-consent/person.ts` `PLAN_PATH`; `plan-form.ts`; links from `supabase/functions/mcp/draft.ts` (`MCP_SHOOT_FORM_URL`), `agent-mastra/src/mastra/verified-costs.ts` (`IPIX_PLAN_FORM_URL`), `draft-form-view.ts` sendLink | Native `render_ui` editable shoot plan; reuse Planner/schema | IPI-1611, IPI-1508 | P0 |
| `/oauth/review` | `person.ts` `REVIEW_PATH`; `review.ts`; plan-form/MCP links | Native exact-revision review + approve/reject; reuse existing RPCs | IPI-1495, IPI-1611 | P0 |
| `/oauth/booking` | `booking.ts` `BOOKING_PATH`; MCP `booking.ts` (`MCP_BOOKING_FORM_URL`) | Native editable booking form; existing availability/validation | IPI-1612, IPI-1596 | P0 |
| `/oauth/booking/review` | `booking.ts` `BOOKING_REVIEW_PATH` | Native booking approval/confirmation; existing reservation RPCs | IPI-1613 | P0 |
| `/oauth/studios` | `studios.ts` `STUDIOS_PATH`; links in `booking.ts`/`studios.ts` | Native studio management, opening hours, closed days, availability | **IPI-1621** | P1 |
| `/oauth/register-brand` | `brand-form.ts` `BRAND_FORM_PATH`; `brand-intake-handler.ts` `/oauth/brand-intake` | Native brand creation/intake; reuse brand intake API | **IPI-1620**, IPI-1581/1585 | P1 |

**External link sources to cut over progressively:** MCP draft/booking sendLinks (`MCP_SHOOT_FORM_URL`, `MCP_BOOKING_FORM_URL`), `IPIX_PLAN_FORM_URL` evidence links, `draft-form-view.ts` sendLink, consent links to `/oauth/review`, `/oauth/booking`, `/oauth/booking/review`, `/oauth/studios`, `/oauth/register-brand`, and `brand-form.ts` links. Remove each only after its native journey passes authenticated staging and the owner approves.

**Keep external/unchanged:** initial OAuth/Google/Microsoft sign-in, third-party vendor authorization, and consent backend APIs, validation, RLS/grants/RPCs. Preserve fallback pages until approved decommission. Do not delete the consent backend.

**Related native work:** PR #173 exposes the booking request form but “Review booking” still opens the external signed-in page; PR #157 is test-only onboarding with an opt-in external registration link; #186 is draft native Brand DNA review with a blocked first-party bridge; #176 is a security rollback and stays blocked.

## 3. Two different approvals — do not conflate them

| Layer | What it proves | What it does **not** prove |
| --- | --- | --- |
| **OpenBot native tool approval** (`Always ask` / Allow once / Deny) | Whether an AI-requested governed tool call may execute; policy can require the person | Supabase user identity, company membership, exact business revision/hash, or durable business authorization |
| **Business approval inside OpenBot** (native authenticated review card + direct human action) | A real signed-in person reviewed an immutable business record and explicitly approved/rejected it | That a generic OpenBot tool call was the exact approved action unless separately bound |

A CopilotKit/native business review card can provide the in-chat experience without waiting for an upstream receipt **if it uses genuine first-party identity and direct human authorization**. The exact OpenBot Allow once/Deny card is an additional acceptance gate **only if the product requires that specific control**. Native `respond()`/HITL output, `openbotRun`, an OpenBot session and an MCP OAuth token are not business authorization. Never equate “Always allow” or an AI decision with approval.

**Tool-approval best practice (verified 1 Jan 2027):** OpenBot's approvals are tool governance: Always ask/admin-closed actions offer Allow once/Deny only, while Always allow/Auto/Skip can bypass; none of them are Supabase identity or business-record authorization. Mastra's current HITL docs explicitly warn that `requireApproval`/`requireToolApproval` is **not access control** — direct `execute()`, HTTP tool routes, Studio and Mastra's built-in MCP server can bypass it. Neither layer may authorize the business save; only the trusted human-action backend + Supabase RPC guards may.

## 4. Identity architecture and PoC proposal (P0 blocker)

**Current facts:** the OpenBot session and the consent service's first-party Supabase session are separate credential surfaces. Existing approval/save RPCs reject `client_id` app tokens and require a current `auth.sessions` session. OpenBot v1.4.5 documents embedded sign-in (`OPENBOT_EMBED_*`) and host-token MCP-as-person (`OPENBOT_EMBED_HOST_TOKEN_KEY`), but no signed approval receipt/hook; host-token assertions are per-person/org, cached, and not approval-bound. Entra exchange yields an OpenBot session, not a Supabase first-party session. **No auth boundary, token custody or MCP policy changed.**

| Option | What it needs | Limit / correction |
| --- | --- | --- |
| **A — upstream signed approval receipt** | OpenBot signs exact action/approval evidence; iPix verifies it and executes through existing first-party RPCs | Receipts alone do not create Supabase identity/membership; still prove identity mapping and authorized execution. Not in v1.4.5; long-term/upstream. |
| **B — iPix-hosted embedded OpenBot + trusted human-action backend** | Host app owns the Supabase login; OpenBot is embedded in that host (`OPENBOT_EMBED_*`) for one login. **MCP stays read/proposal-only** (existing OAuth app token or non-first-party credential). First-party credentials stay in the host's trusted human-action backend; the native review card calls that backend after an explicit human decision, and the backend verifies first-party session/membership/revision/hash/idempotency. No first-party write-capable token is returned to MCP, the agent or the model. | **Security correction (1 Jan 2027):** the earlier host-token→MCP first-party-token design is rejected. Host-token exchange does not prove exact human approval and would hand broad write authority to an AI-accessible connector. The host shell/config must also be proven: `OPENBOT_EMBED_*` is refused with `OPENBOT_SINGLE_USER`, `OPENBOT_ORGANIZATION_AUTH_URL` or `OPENBOT_ORGANIZATION_AUTHORITY=ops` and requires Better Auth settings; the host page is a separate customer entry surface and must not become another business app. One-login requires this auth-boundary change and owner approval/PoC. |
| **C — existing first-party review path** | Keep the consent first-party review/save gateway or a native card that uses a verified first-party session | Safe fallback; may require a second first-party sign-in and does not meet the no-extra-login target. Temporary only. |

**Recommendation:** investigate the corrected **Option B** (first-party credentials stay in the trusted human-action backend; MCP read/proposal only) as the practical one-login candidate; pursue **Option A upstream in parallel** for target-verifiable approval. Do not assume either alone proves both human identity and exact approval. Keep **C** as fallback. **#176 stays draft/blocked**; no client-id stripping, private DB read, service-role bypass, MCP write token or AI authorization.

### Smallest identity PoC proposal — approval required, no code yet

- **Scope:** one isolated spike, not staging/production: a host shell with Supabase first-party login and embedded OpenBot for that host; host assertion/JWKS; **MCP remains read/proposal-only with no write/decide tools and no first-party token**; a native shoot-review card that reads the stored revision and calls a trusted host human-action endpoint; the host backend holds first-party credentials (or a host-issued, action-scoped, single-use credential bound to approval ID + revision + hash) and executes existing decide/save RPCs. Stage the plan immutably before approval.
- **Out of scope:** first-party token handed to MCP/agent/model; client_id stripping; direct OpenBot DB/OTLP read; service-role browser access; new approval engine/Planner; automatic agent resumption of a business write; auth changes in staging/production; deleting fallback pages.
- **Acceptance:** one login; host shell shows OpenBot (no second customer-facing business app or external approval page); MCP has read/proposal tools only; no first-party write credential in MCP/agent/model/logs; native card calls host human-action endpoint; first-party session verified by Supabase Auth; company A/B isolation; current membership/role; exact revision/hash; stale/foreign/revoked/expired denied; one save per approval; duplicate/concurrent retries return same canonical shoot; approve-then-save failure is recoverable without duplicate save; reject writes nothing; **two different users requesting overlapping studio reservations → exactly one succeeds**; availability is atomically rechecked at confirmation; embedded sign-in configuration combination is proven compatible; audit/readback.
- **Approval gate:** owner approved proceeding with the corrected Option B PoC on **2 Jan 2027** (PoC only — not full implementation or production deployment). Production host-shell/config choice and any auth-boundary change remain explicitly approval-gated; Option A upstream work can proceed in parallel without touching iPix auth.

**Security criteria (all options):** exact approved revision/hash; authenticated first-party user; current company membership/role; replay/single-use/idempotency; rejection writes nothing; approve/save failure recovery; concurrent retries; two-user overlapping reservation denial; availability recheck; revoked/expired sessions; stale tabs/revisions; cross-company denial; one-login UX (or explicit fallback sign-in); **first-party business credentials never leave the trusted human-action backend or reach MCP/agent/model/logs**; host-shell/embedded config compatibility; no auto-resume write; no service-role/private DB/client_id bypass; complete audit/readback. No live claim from local/mock tests.

## 5. Parallel workstreams and order

Identity does **not** block independent native forms and **read-only** management work; it blocks first-party business writes and any auth change.

| Worker | Tasks | Outcome |
| --- | --- | --- |
| Release | #181, #175, main CI, #184 post-merge evidence | Green main CI; stable planning/approval UI; #184 staging evidence only after approval |
| Identity | #177, IPI-1504 | Option B PoC proposal (and A upstream assessment); no auth change without approval |
| Native forms/read-only | IPI-1508, IPI-1612, IPI-1621, IPI-1620 | Native forms and read-only studio/brand management that do not require new auth |
| Native shoot | IPI-1495, IPI-1611 | One secure native shoot plan/review/approve/save journey after identity gate |
| Native booking | IPI-1613 | Reuse the proven shoot approval foundation for bookings |
| Cutover | IPI-1622 | Progressive external-link removal only after each staged journey passes |

**Sequence:** 1) main CI/release PRs; 2) identity PoC approval and proof; 3) native forms/read-only management in parallel; 4) native shoot approval/save; 5) reuse for booking approval; 6) progressive cutover IPI-1622; 7) P1 studio management/brand registration/Brand DNA; 8) P2 expansion (talent, campaigns, assets, publishing). No fallback page is deleted before its native equivalent passes authenticated staging and owner approval.

## 6. Implementation mapping — reference, symbol, destination, task, reuse, tests

| Step | Official reference | Existing source symbol | Destination / change | Task | Class | Focused acceptance |
| --- | --- | --- | --- | --- | --- | --- |
| Identity bridge / PoC | OpenBot v1.4.5 [configuration L1179–1218](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/configuration.md#L1179-L1218) (embedded sign-in constraints); Supabase [sessions](https://supabase.com/docs/guides/auth/sessions) | `app/src/lib/auth/client.ts`; consent session/client; MCP policy | Approved host-shell + human-action-backend PoC only; MCP read/proposal only; no first-party write token to MCP/agent/model; no production auth change | IPI-1504 / #177 | REFERENCE ONLY until approved | One login; host shell/config compatible; first-party credential stays in trusted backend; MCP has no write/decide tools; foreign/revoked/expired/cross-company denied; token custody/audience/expiry |
| Native forms/catalog | CopilotKit [tool rendering](https://docs.copilotkit.ai/mastra/generative-ui/tool-rendering), [HITL](https://docs.copilotkit.ai/mastra/human-in-the-loop/index); OpenBot `render_ui` | `draft-form.ts`, `draft-form-view.ts`, `app/src/lib/copilot/` A2UI | Native form components/routes; no second frontend | IPI-1508 / 1611 / 1612 / 1621 / 1620 | ADAPT | Form shows/edit/round-trips schema; validation/server errors visible |
| Native shoot review | CopilotKit HITL; OpenBot [approvals](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/approvals.md) | `app/src/lib/copilot/skill-tools.tsx` (`useHumanInTheLoop`), `bot-tools.tsx`; existing approval UI | Purpose-built full-plan card showing stored revision/hash/current vs proposed values | IPI-1495 / 1611 | REFERENCE + ADAPT | Exact revision; stale card blocked; reject writes nothing; screenshot/accessibility |
| Shoot proposal staging | Supabase OAuth [token security](https://supabase.com/docs/guides/auth/oauth-server/token-security); existing API | `services/ipix-consent/shoot-plans.ts`; `submit_shoot_plan_proposal`; MCP `draft.ts` | Reuse endpoint/RPC; plan staged immutably before approval | IPI-1495 | COPY/REUSE | Exact hash readback; wrong origin/app token/overbudget/foreign denied |
| Shoot approval/save | Supabase [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security); existing RPCs | `services/ipix-consent/review.ts` (`decide`, `save`); `decide_shoot_plan_revision`, `save_approved_shoot`, `get_saved_shoot` | Direct human first-party action; no `/oauth/review` page; recover approve-then-save failure | IPI-1495 / 1611 | ADAPT | Save once; readback; reject/foreign/viewer/revoked/stale/direct AI call zero; concurrent/retry same record |
| Booking form + review | Existing booking API; CopilotKit HITL | `services/ipix-consent/booking.ts`; MCP `booking.ts`; PR #173 | Native request form and native exact-revision review/approval; stop opening external review | IPI-1612 / 1613 | ADAPT | Availability/price/studio/date bound; exact revision; one hold/save; cross-company denial; no external URL |
| Studios management | Existing studio API; native forms | `services/ipix-consent/studios.ts` | Native studio/hours/closed-days/availability management | IPI-1621 | ADAPT | Company A edits, B denied; viewer read-only; persistence/readback |
| Brand registration / Brand DNA | Existing brand intake API; OpenBot onboarding | `services/ipix-consent/brand-form.ts`, `brand-intake-handler.ts`; #186 gateway/screen | Native brand intake; native exact-hash Brand DNA review; bridge/generation gated | IPI-1620 / 1581 / 1587 | ADAPT | One login; brand created/resumed; isolation; exact-hash approve/reject; no external link |
| Progressive cutover | Source audit; screen guide | MCP sendLinks, `verified-costs.ts`, `draft-form-view.ts`, booking/studios/brand links | Remove each external business link after native parity; keep backend/fallback until approved | IPI-1622 | ADAPT | Source guard/test finds no external business URL/sign-in for migrated journey; staging screenshot/log; owner approval |

**Recovery/concurrency tests required before native write activation:** approval succeeds but save fails → user can retry save without re-approving a different revision or double-saving; concurrent approval/save retries → one canonical record; **two different users requesting overlapping studio reservations → exactly one succeeds**; **availability changed after review → atomically rechecked before confirmation**; revoked/expired session mid-flow; stale tab/revision; cross-company actor; replay; page refresh/restart; direct model/MCP invocation; **automatic agent resumption must never execute a business write**. Logs/evidence must not expose tokens.

## 7. Delivery gates and approvals

1. **Main CI green** ([#184 post-merge](https://github.com/amoai-tech/ipix-open/pull/184) fix + compose flake rerun); release evidence accurately recorded as **no artifact** unless a `release/X.Y` PR publishes one.
2. **Identity decision + PoC approval** before any auth boundary/token-custody/MCP-policy change; Option A/B/C chosen and recorded. The corrected Option B must prove first-party credentials stay in the trusted human-action backend and MCP never receives a write-capable first-party token, host-shell/config compatibility, and no automatic agent-resumed business write.
3. **Native forms/read-only** can proceed independently; no business writes until identity and approval proof.
4. **Shoot E2E** after identity: one login, native form, exact stored revision, explicit decision, first-party save once, readback, recovery/concurrency/revocation/company isolation.
5. **Booking E2E** reuses that foundation; then P1 studios/brand/Brand DNA.
6. **Cutover IPI-1622** only per journey, with authenticated staging evidence and owner approval; keep fallback/consent backend until then.
7. **Deployment:** main CI green, staging backup/rollback and deploys approved separately; **production unchanged** until separately approved.

Local/mock tests, a healthy Railway service, a green release workflow, or a publisher job do not substitute for authenticated staging evidence. Screenshots/logs and deployed SHA/digest are required for a migration claim. No merge/deploy/auth change is authorized by this document.

## 8. Reference map and reading order

Use the **pinned v1.4.5 source** for compatibility and `main` only for researching future improvements. These are the references an implementation worker must inspect before changing behavior; a link alone is not proof that a capability exists in the deployed build.

### OpenBot — read in this order

| Order | Official source | What to verify before implementation |
| --- | --- | --- |
| 1 | [Architecture](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/architecture.md) | React UI, Hono API, PostgreSQL, AG-UI, MCP and security boundaries; where each iPix component belongs |
| 2 | [Approvals](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/approvals.md) | Manual/Auto, Skip, Always ask, Allow once/Deny, connector rules and audit. “Always ask”/admin-closed actions offer only Allow once/Deny; “Always allow”/Auto/Skip can bypass. This is tool governance, **not** Supabase identity/business authorization. |
| 3 | [Configuration / authentication L1179–1218](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/configuration.md#L1179-L1218) | Embedded sign-in constraints (host page, Better Auth requirements, refused combinations with `OPENBOT_SINGLE_USER`/`OPENBOT_ORGANIZATION_AUTH_URL`/`OPENBOT_ORGANIZATION_AUTHORITY=ops`), host-token exchange, OAuth/session handling; how the actual customer is authenticated |
| 4 | [Agent frameworks](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/agent-frameworks.md) | Connected Mastra agents, AG-UI streaming and governed tool execution; Mastra cannot bypass approval policy |
| 5 | [Native agent-mastra source (v1.4.5)](https://github.com/CopilotKit/OpenBot/tree/v1.4.5/agent-mastra) | Existing registration/streaming architecture; compare with pinned version before copying |
| 6 | [Development](https://github.com/CopilotKit/OpenBot/blob/main/docs/development.md) | Existing scripts, tests and conventions; no duplicate frameworks (research/main reference) |
| 7 | [Deployment](https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md) | Image signatures, migrations, environment, deployment and rollback (research/main reference) |
| 8 | [Upstream upgrades](https://github.com/CopilotKit/OpenBot/blob/main/docs/upstream-upgrades.md) | Keep vendor integration separate from deployment; no unnecessary version changes (research/main reference) |

Additional official sources: [OpenBot repository](https://github.com/CopilotKit/OpenBot), [releases](https://github.com/CopilotKit/OpenBot/releases), [Mastra agents in OpenBot](https://open.bot/guides/mastra-agents-openbot). The v1.4.5 approvals doc is the primary reference for native approval behavior; the v1.4.5 source wins over `main` when they differ.

**Link verification (1 Jan 2027):** every OpenBot v1.4.5 doc and official CopilotKit/Mastra/Supabase page in this section returned HTTP 200 except `https://mastra.ai/docs/agents/agent-approvals` (404); it is replaced by the current [Mastra agent human-in-the-loop](https://mastra.ai/docs/agents/human-in-the-loop) page. Best-practice findings that changed this plan:

- **Mastra approval is not access control.** The current Mastra HITL page warns that `requireApproval`/`requireToolApproval` gates agent tool calls only; direct `execute()`, HTTP tool routes, Studio and Mastra’s built-in MCP server can run tools without it. It must never be the business authorization for a Supabase write.
- **CopilotKit hook choice:** `useHumanInTheLoop` pauses the agent on a client-side tool call for approve/edit/input; `useInterrupt` is for an agent-initiated pause resumed with user input; `useFrontendTool` exposes a browser-side tool; `useRenderTool` renders a tool call. Use the narrowest hook; `respond()` is UI intent, not authorization.
- **Supabase scopes do not restrict database access.** The official token-security page states that OAuth scopes control OIDC data only; RLS policies must enforce database/table/API access. Existing RPC guards using `client_id`/current session remain required.
- **Supabase sessions:** access JWTs are short-lived (typically 5–60 min); refresh tokens are single-use; a session carries `session_id`; configure expiry/revocation. A valid token is not proof of a current human decision.
- **OpenBot approvals:** Always ask/admin-closed actions offer Allow once/Deny only; Always allow/Auto/Skip can bypass; approvals govern tools, not business records. `openbotRun` is run-scoped and membership-limited, not approval evidence.
- **OpenBot embedded sign-in:** host page/config constraints in L1179–1218 (see §11); host-token requires host-app sign-in. This is a real host-shell/config gate.

### iPix — mandatory project references

| Reference | Instruction |
| --- | --- |
| [iPix documentation index](https://github.com/amoai-tech/ipix-open/blob/main/docs/ipix/README.md) | Start here; discover existing behavior and project architecture |
| [AGENTS.md](https://github.com/amoai-tech/ipix-open/blob/main/AGENTS.md) and [docs/README.md](https://github.com/amoai-tech/ipix-open/blob/main/docs/README.md) | Read before changes; API-first compatibility and testing rules |
| [iPix engineering rules](https://github.com/amoai-tech/ipix-open/blob/main/docs/ipix/engineering-rules.md) | Isolated worktrees; preserve tenant security and approval gates |
| [api-and-migrations](https://github.com/amoai-tech/ipix-open/blob/main/docs/api-and-migrations.md), [app-guidelines](https://github.com/amoai-tech/ipix-open/blob/main/docs/app-guidelines.md), [design-system](https://github.com/amoai-tech/ipix-open/blob/main/docs/design-system.md) | Read before API/DB, screen or design changes |
| [openbot-data-access SKILL.md](https://github.com/amoai-tech/ipix-open/blob/main/.claude/skills/openbot-data-access/SKILL.md) | Read before screen reads/writes; reuse generated API clients/server contracts |
| [openbot-screen-layout SKILL.md](https://github.com/amoai-tech/ipix-open/blob/main/.claude/skills/openbot-screen-layout/SKILL.md) | Read before native booking/management screens |
| [openbot-copy SKILL.md](https://github.com/amoai-tech/ipix-open/blob/main/.claude/skills/openbot-copy/SKILL.md) | Form labels, buttons, errors, approval messages and confirmations |
| [Runtime pin](https://github.com/amoai-tech/ipix-open/blob/main/config/openbot-runtime.json), [PR #177](https://github.com/amoai-tech/ipix-open/pull/177) | Compare pinned/installed/deployed versions separately; this is the current architecture plan |

### CopilotKit, Mastra and Supabase

| Official reference | What to inspect / use |
| --- | --- |
| [CopilotKit repository](https://github.com/CopilotKit/CopilotKit) | Inspect installed components and existing OpenBot integrations before creating UI; reuse native React patterns |
| [Which hook?](https://docs.copilotkit.ai/mastra/concepts/which-hook) | Compare `useRenderTool`, `useFrontendTool`, `useHumanInTheLoop`, `useInterrupt` before choosing |
| [Tool-based human review](https://docs.copilotkit.ai/mastra/human-in-the-loop/tool-based) | `useHumanInTheLoop` + `respond()` pattern; response is UI intent, **not** business authorization |
| [CopilotKit Mastra integration](https://docs.copilotkit.ai/mastra) and [examples](https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra) | Reuse existing AG-UI connection/streaming; no new runtime |
| [Mastra suspend/resume](https://mastra.ai/docs/workflows/suspend-and-resume) | Only when durable workflow checkpoints are needed; snapshots require storage and are resume artifacts, not approval records; avoid duplicate approval gates |
| [Mastra agent human-in-the-loop](https://mastra.ai/docs/agents/human-in-the-loop) | `requireApproval`/`requireToolApproval` + `approveToolCall`/`declineToolCall`; **not access control** — direct execution/HTTP/Studio/MCP can bypass; never use as business authorization; no second approval engine |
| [Supabase OAuth token security](https://supabase.com/docs/guides/auth/oauth-server/token-security) | Preserve `client_id` distinctions and verified identity |
| [Supabase sessions](https://supabase.com/docs/guides/auth/sessions) | Prove valid first-party sessions, expiry and revocation |
| [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and [functions](https://supabase.com/docs/guides/database/functions) | Company membership/permissions on every write; reuse existing RPCs |

## 9. Exact source map — native vertical slice (`origin/main` `770c16ed7`)

These links are the source to inspect/adapt before writing new code. They are `REUSE`/`ADAPT`/`REFERENCE ONLY` as marked; none authorizes a new approval engine or auth bypass.

### Native forms and surfaces

| Exact source | Use |
| --- | --- |
| [`draft-form.ts` L186–231](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/agent-mastra/src/mastra/ipix/draft-form.ts#L186-L231) | **REUSE:** existing shoot form generation and `render_ui` calls; `draftFormCall` L200–231 is the form builder (`render_ui` at L216), `replacedFormReply` L186–198 guards replaced forms. The earlier review's L189–216 starts mid-function; use the full range. Extend rather than create another planner. |
| [`native-ui-guidance.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/shared/native-ui-guidance.ts) | **REUSE:** native A2UI component guidance; supported catalog and `target: "chat"` |
| [`a2ui-guidance.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/lib/copilot/a2ui-guidance.ts) | **REFERENCE:** how OpenBot supplies UI instructions to connected agents |
| [`chat-messages.ts` L138](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/components/channels/chat-messages.ts#L138) | **REFERENCE:** how native UI tool messages enter the conversation |
| [`drawn-answers.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/components/channels/drawn-answers.ts) | **REFERENCE:** how native generated surfaces are recognized |
| [`canvas.tsx` L43–45](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/components/channels/canvas.tsx#L43-L45) | **REUSE:** native side canvas for larger plans, schedules and budgets |

Chat for short forms and explicit decisions; native canvas for detailed plan/budget/schedule editing. No separate customer-facing app.

### Native approval / HITL components

| Exact source | Use |
| --- | --- |
| [`inline-approval.tsx`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/components/approvals/inline-approval.tsx) | **REUSE:** native approval-card interaction pattern |
| [`action-details.tsx`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/components/approvals/action-details.tsx) | **ADAPT:** current vs proposed values; reconcile with PR #181 |
| [`approvals.yaml`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/api/openapi/approvals.yaml) | **REFERENCE:** approval API contracts; trace decisions to server |
| [`generated approvals.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/lib/api/generated/approvals/approvals.ts) | **REUSE:** generated client; no duplicate fetch calls |
| [`skill-tools.tsx`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/lib/copilot/skill-tools.tsx) / [`bot-tools.tsx`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/lib/copilot/bot-tools.tsx) | **ADAPT:** existing `useHumanInTheLoop` proposal-card patterns; a dedicated business review renderer still needs genuine first-party identity |
| [`approval-tools.tsx`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/app/src/lib/copilot/approval-tools.tsx) | **REFERENCE ONLY:** computer-step approval; do not repurpose as business authorization |

### Supabase security boundary (must remain)

| Exact source | Requirement |
| --- | --- |
| [`20261224224545_block_app_token_writes.sql` L3–41](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/supabase/migrations/20261224224545_block_app_token_writes.sql#L3-L41) | `decide_shoot_plan_revision` requires first-party session (L22), rejects `client_id` (L26), approval/revision/hash/idempotency (L29–36) and a valid human decision (L38–40). **Do not remove this protection.** |
| [`20261230125233_booking_api.sql` L89–131](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/supabase/migrations/20261230125233_booking_api.sql#L89-L131) | `begin_booking_command` enforces session (L102), app-token rejection (L105), org membership/owner-editor role (L112–119), request hash/idempotency/replay (L122–130). Reuse; do not build another booking backend. |

### External routes and link configuration

| Route / config | Source | Native owner |
| --- | --- | --- |
| `/oauth/plan` | [`plan-form.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/services/ipix-consent/plan-form.ts) | IPI-1611 / IPI-1508 |
| `/oauth/review` | [`review.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/services/ipix-consent/review.ts) | IPI-1495 / IPI-1611 |
| `/oauth/booking` + `/oauth/booking/review` | [`booking.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/services/ipix-consent/booking.ts) | IPI-1612 / IPI-1613 |
| `/oauth/studios` | [`studios.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/services/ipix-consent/studios.ts) | IPI-1621 |
| `/oauth/register-brand` | [`brand-form.ts`](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/services/ipix-consent/brand-form.ts) | IPI-1620 / IPI-1622 |
| External form URLs | [`mcp/index.ts` L89–93](https://github.com/amoai-tech/ipix-open/blob/770c16ed7/supabase/functions/mcp/index.ts#L89-L93): `MCP_SHOOT_FORM_URL`, `MCP_BOOKING_FORM_URL`; `IPIX_PLAN_FORM_URL` in `verified-costs.ts` | Remove business-facing usage progressively after native parity |
| MCP tool surface (must stay read/proposal) | `supabase/functions/mcp/tool.ts` (`show_brand_profile`), `draft.ts` (`draft_shoot_plan`), `booking.ts` (`find_studios`, `draft_studio_booking`) | **No decide/save/write tool**; do not add first-party write tokens to this surface |
| OpenBot embedded config constraints | [`configuration.md` L1179–1218](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/configuration.md#L1179-L1218) | Host page is a separate entry surface; `OPENBOT_EMBED_*` refused with `OPENBOT_SINGLE_USER`, `OPENBOT_ORGANIZATION_AUTH_URL`, `OPENBOT_ORGANIZATION_AUTHORITY=ops`; verify staging config compatibility before PoC |

## 10. Source-audit technical assessment

| Capability | Source-audit result |
| --- | --- |
| Native generative UI infrastructure | **PASS** — chat/canvas exist and are used by iPix |
| Existing shoot form generation | **PASS** — native draft form + round-trip tests |
| Native approval components | **PASS** — approval cards and generated API exist |
| Existing human-in-the-loop patterns | **PASS** — `useHumanInTheLoop` proposal patterns exist |
| Database approval protections | **PASS (source)** — first-party, `client_id`, revision/hash, idempotency guards present |
| Booking idempotency/availability infrastructure | **PASS (source)** — `begin_booking_command` protections present |
| Secure single-login business execution | **BLOCKED** — identity bridge/verifiable approval boundary not proven |
| Complete native booking journey | **NOT VERIFIED** — PR #173 still opens external review |
| All six external pages migrated | **NOT COMPLETE** — source audit only; no cutover |
| Authenticated staging acceptance | **NOT VERIFIED** — no deployed/authenticated test evidence |

**Smallest safe next action:** approve the **corrected** bounded identity PoC investigation (Option B: embedded host shell + trusted human-action backend, MCP read/proposal only; Option A upstream in parallel), keep native forms/read-only management moving independently, and do not enable first-party business writes until the shoot approval/save path passes the gates in §4–§7. Source inspection and local tests are not a substitute for authenticated staging evidence.

## 11. Verification of the 1 Jan 2027 security review

**Reviewer's Option B finding is correct and was applied.** The earlier proposal to return a first-party Supabase access token to the iPix MCP connector was unsafe: the token would be broad, not approval-bound, and accessible to an AI-facing connector. Current MCP code exposes only read/proposal tools (`show_brand_profile`, `draft_shoot_plan`, `find_studios`, `draft_studio_booking`), so there is no direct model write tool today — but that does not make a first-party write token safe; any future/compromised tool could use it. The corrected design keeps first-party credentials in the trusted human-action backend, restricts MCP to reads/proposals, and requires a direct human decision on the exact revision.

**Other findings verified:**

- **Embedded sign-in/host shell:** OpenBot v1.4.5 configuration L1179–1218 confirms the host page is an embedding app, requires Better Auth settings, and refuses embedded sign-in with `OPENBOT_SINGLE_USER`, `OPENBOT_ORGANIZATION_AUTH_URL` or `OPENBOT_ORGANIZATION_AUTHORITY=ops`. Host-token requirements also say anyone signed in another way is refused. This is a real configuration/host-shell gate, not a drop-in.
- **Existing protections:** `20261224224545_block_app_token_writes.sql` L3–36 and `20261230125233_booking_api.sql` L89–125 enforce first-party session, `client_id` rejection, membership/role, revision/hash, idempotency and lock; they must remain unchanged.
- **Approval/save failure and auto-resume:** now explicit gates; an agent run resuming after a tool approval must not authorize a business write. The native human action must be direct and the backend must verify it.
- **Two-user bookings and availability:** added to acceptance and required tests — overlapping reservations by different users yield exactly one success; availability is atomically rechecked at confirmation.
- **Mastra manifest/image mismatch and old external links:** already recorded in §1/§10; source guards and browser tests remain required.
- **Focused local tests:** the reviewer reports **52/52 PASS** at PR #181 `bc1f6de21` (patch reconstruction 1/1, shoot plan 51/51). Our earlier focused runs on the same files were green; we did not rerun them unnecessarily. These prove planning logic/patch repair locally, not identity, CI or staging.

**Decision:** direction remains approved (reviewer score 92/100); **corrected Option B PoC was approved on 2 Jan 2027** (PoC only), native forms/read-only work proceeds, native business writes remain **BLOCKED**, staging **NOT VERIFIED**, production not approved. No auth, DB, merge or deploy change was made.

**Web/link verification (1 Jan 2027):** official pages were fetched from the pinned v1.4.5 GitHub docs and live CopilotKit/Mastra/Supabase sites. Results: OpenBot v1.4.5 architecture/approvals/configuration/agent-frameworks, native agent-mastra, development/deployment/upstream-upgrades, `open.bot` Mastra guide, CopilotKit which-hook/HITL/tool-rendering, Mastra suspend-resume/HITL, and Supabase token-security/sessions/RLS/functions all returned HTTP 200. `mastra.ai/docs/agents/agent-approvals` returned **404** and was replaced with `mastra.ai/docs/agents/human-in-the-loop`. Verified best practices: CopilotKit `useHumanInTheLoop` for an agent-initiated tool pause, `useInterrupt` for agent interrupts, `useFrontendTool` for browser-side tools, `useRenderTool` for rendering; Mastra HITL has `requireApproval`/`requireToolApproval` + `approveToolCall`/`declineToolCall` but is not access control; Supabase OAuth scopes do not restrict DB access — RLS/`client_id` policies must; sessions use short-lived JWTs and single-use refresh tokens; OpenBot approvals are tool governance, not business authorization. No implementation or deployment effect.

**Exact line-reference corrections from this verification:** the deep review's `draft-form.ts` L189–216 starts inside `replacedFormReply`; the form builder is `draftFormCall` L200–231 (`render_ui` at L216), with `replacedFormReply` L186–198. The shoot migration's human-decision check ends at L40 (use L3–41, not L3–36). The booking migration's idempotency/replay block ends at L130 (use L89–131, not L89–125). These corrections are reflected in §9.

## 12. PoC approval and acceptance tracker (2 Jan 2027)

**Owner decision:** proceed with the **corrected Option B PoC** only — not full implementation, staging or production deployment. Work is isolated; no auth-boundary change outside the approved PoC, no hosted migration, merge or deployment. Production host-shell design remains explicitly approval-gated.

**Current status: 0/10 acceptance criteria verified.** No criterion is marked until actual test evidence is obtained and labelled with its evidence level (LOCAL / INTEGRATION / LIVE). Local/mock tests alone do not satisfy the LIVE/authenticated staging criteria.

| # | PoC acceptance criterion | Status | Evidence required |
| --- | --- | --- | --- |
| 1 | One OpenBot login only | **NOT VERIFIED** | Host Supabase login → OpenBot embedded session; no second sign-in prompt; browser evidence |
| 2 | No external approval or review page | **NOT VERIFIED** | Native review/decision inside OpenBot; no `/oauth/review` or external business URL |
| 3 | No second authentication prompt | **NOT VERIFIED** | End-to-end browser run from host login through approval/save; no second Supabase/OpenBot prompt |
| 4 | Native editable form works | **NOT VERIFIED** | Native form edits/round-trips in the authenticated OpenBot session |
| 5 | Approval uses verified human identity | **NOT VERIFIED** | Trusted backend verifies first-party session, current membership/role and exact revision before accepting the decision |
| 6 | Approved revision saves exactly once | **NOT VERIFIED** | Existing RPC save once; duplicate/retry returns same canonical record; readback in chat |
| 7 | Rejection creates no business record | **NOT VERIFIED** | Reject decision persists no shoot/booking |
| 8 | AI and MCP cannot bypass approval | **NOT VERIFIED** | MCP read/proposal only; no first-party write token to MCP/agent/model; direct AI/MCP write attempt denied |
| 9 | Company A cannot access Company B | **NOT VERIFIED** | Cross-company user/record denial for reads and decisions |
| 10 | Refresh and retry preserve correct state | **NOT VERIFIED** | Refresh/restart after approval; approve-then-save failure recovery; no duplicate/different revision save |

**PoC guardrails:** host shell must not become another customer-facing business app; MCP stays read/proposal-only; first-party credentials stay in the trusted human-action backend; no auto agent-resumed business write; existing RPCs/RLS/idempotency guards remain; fail closed (disable business writes if trusted identity is unavailable, while research/drafting stay operational); one approval contract (resource, action, revision, verified actor, decision, execution result); no new authentication platform.

**First slice (in progress, 0/10):** determine the smallest supported host integration for embedded OpenBot; prove host assertion/OpenBot session and the trusted human-action path in an isolated PoC. No criteria are claimed until evidence exists. Local environment: local Supabase stack available; OpenBot v1.4.5 image available; no OpenBot server running.

### Feasibility findings (read-only design spike, 2 Jan 2027)

- **Embedded mode is in-page at the host origin, not a cross-origin iframe widget.** `window.__OPENBOT_EMBED__`/`configureEmbed` are read from the host page's own window; `apiUrl()` rewrites API/auth/socket addresses to `apiBaseUrl`; relative `/api` paths assume the page origin is the host origin. v1.4.5 has no iframe/postMessage config bridge. A host shell must therefore **serve the OpenBot web-app build at its own origin** (or proxy static app HTML/assets and inject the bootstrap), while API calls go to `apiBaseUrl`. A cross-origin OpenBot-origin iframe cannot receive the host config.
- **Do not use `services/ipix-consent` as the host shell:** it does not serve the OpenBot app build, keeps its first-party token in browser localStorage, and its pages are the external business pages being retired (`frame-ancestors 'none'`/`X-Frame-Options: DENY`). It remains the fallback and reusable reference for Origin allowlists, RPC sequencing and refusal codes.
- **Trusted human-action boundary for the PoC:** host-origin same-origin endpoints using an opaque `HttpOnly` host session cookie + exact `Origin` + CSRF header (`credentials: same-origin`); backend verifies the current Supabase session/membership/role, exact revision/hash, then calls existing RPCs with the user's first-party token. No Supabase token in page JS; no first-party token to MCP/agent/model; leave `OPENBOT_EMBED_HOST_TOKEN_KEY` unset. An approval-scoped single-use action nonce is deferred hardening; cookie+Origin/CSRF+DB exact-revision/idempotency bind the action for the PoC.
- **Configuration constraints:** host origin as `OPENBOT_EMBED_ISSUER`, host JWKS at `/.well-known/jwks.json`, `OPENBOT_EMBED_AUDIENCE` = OpenBot API origin, exact host origin in `OPENBOT_EMBED_ORIGINS`; ES256+`kid`, `typ: openbot-embed-session+jwt`, stable `sub`, verified `email`, `jti`, `iat`, `exp` ≤ 300s; embedded sign-in refused with `OPENBOT_SINGLE_USER`/`OPENBOT_ORGANIZATION_AUTH_URL`/`OPENBOT_ORGANIZATION_AUTHORITY=ops`; host pages in `OPENBOT_EMBED_ORIGINS` are trusted for all OpenBot sign-in routes.
- **Existing-account conflict is real:** current iPix OpenBot uses Supabase OIDC (`OKTA_OAUTH_*`) with account id = Supabase user id; a different embedded issuer + email will hit `EMBED_EMAIL_TAKEN`. Do not auto-link by email; for the PoC use a fresh QA identity; production migration/linking needs explicit audited design and owner approval.
- **PoC-only choices (no production surface approval):** new isolated dev-only host service serving the app build; local password QA login; fresh QA identity; loopback same-site `lax` cookie; isolated local OpenBot instance with `OPENBOT_SINGLE_USER` off and Better Auth/org authority `local`; local QA admin role; no production host choice, no production login methods, no production cookie topology. Production host-shell choice (host origin, shared vs per-company host, app build serving) remains approval-gated.

### PoC progress (2 Jan 2027) — branch `ipi-1504/identity-poc`, head `5319b1968`

- **PASS (LOCAL):** dev-only host service under `scripts/embed-host-poc/` serves the real pinned OpenBot v1.4.5 app build at the host origin with injected `window.__OPENBOT_EMBED__`; Supabase password auth/session behind an opaque `HttpOnly; SameSite=Lax` host cookie; per-session CSRF; exact-Origin checks; `/.well-known/jwks.json`; ES256 `openbot-embed-session+jwt` assertion with stable `sub`, verified `email`, `jti`, `iat`, `exp<=300s`; no first-party Supabase token in browser/OpenBot/MCP/agent/model.
- **PASS (LOCAL):** `bun test scripts/embed-host-poc` → 14 pass, 1 skip (opt-in integration); real local Supabase Auth run (`IPIX_EMBED_IT=1`) → 1 pass; existing `shared/embed-token.test.ts` + `scripts/check-embed-token.test.ts` → 91 pass; Biome and targeted tsc clean. A real Chrome/Playwright visit logged in at the host page, loaded the injected OpenBot app HTML, and `getAssertion()` produced a JWT that `scripts/check-embed-token.ts` accepted ("OpenBot would accept this token to start a session").
- **BLOCKED (INTEGRATION):** the real local OpenBot v1.4.5 image starts only with a CopilotKit license or an Intelligence project key (`docs/configuration.md` L59–69). No entitlement is in the agent's environment; repo `.env`/other worktrees/container secrets were not read. The isolated compose/env templates are ready; a temp local entitlement env is needed outside the repo.
- **NOT VERIFIED:** one-login embedded session (`POST /api/auth/embed/session`, OpenBot session cookie, app loading without its own sign-in screen) was not run; trusted human-action endpoint skeleton was not added (conditional on Slice 1). **Acceptance remains 0/10**; none of the 10 criteria is marked.
- **Environment:** local Supabase `ipixcore` Auth gained 3 throwaway QA users (`embed-poc-*`, `embed-host-it-*`, `embed-host-run-*`); no schema/hosted change. Host server stopped; branch pushed for review; no main/worktree `.env` edit, no staging/production contact, no MCP/DB/RPC/auth-config change, no deployment/merge.
- **Next smallest safe action:** owner supplies a temp local entitlement env (license or local Intelligence key) or approves using an existing local entitlement in an isolated local OpenBot process (no secret values in chat/repo). Then run the prepared isolated compose, repeat login → `/api/auth/embed/session` → browser check, and only then mark criteria 1/3 and build the human-action skeleton.

## Appendix A — Historical and rejected approaches (do not execute)

- **Rejected #176 direct-read/OTLP path.** The December 30 approach that read OpenBot's internal PostgreSQL approval tables (or trusted OTLP/`openbotRun` as approval evidence) and rewrote JWT `client_id` was rejected. It was reproduced locally with an unapproved different plan saved (SECURITY REGRESSION), and the migration is not applied. **#176 is now a security rollback draft and stays blocked**; do not merge it as a native approval feature, do not apply `20261230183000_openbot_approvals.sql`, do not enable `MCP_OPENBOT_*`, and do not strip `client_id`. The old “Decision (2026-12-31)” and “correction order” text is preserved in [approval-and-save.md](approval-and-save.md) and git history only; it is not an instruction.
- **Rejected assumption that OpenBot approvals alone authorize writes.** Native Allow once/Deny is tool governance; it is not first-party Supabase identity, membership, exact revision or durable business approval. Native `respond()` is UI intent.
- **Superseded runtime/PR statements.** Earlier text listed OpenBot v1.3.1, PR #90/#179 as open, Mastra PR #90 as pending, and old staging digests. Those are historical; the table in §1 is the current verified baseline. PR #90 and #179 are merged; no upgrade is required by this plan.
- **Historical evidence:** the old 2026-12-25/30/31 investigations, PR #173 external-review observation, PR #176 regression and older staging metadata are evidence records only. Re-verify current source/CI/Railway before acting. See `approval-and-save.md` for the full historic decision log.

## Appendix B — Official references checked for this plan

- OpenBot v1.4.5 [approvals](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/approvals.md), [configuration](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/configuration.md) (embedded sign-in, host-token MCP-as-person), [agent frameworks](https://github.com/CopilotKit/OpenBot/blob/v1.4.5/docs/agent-frameworks.md) (governed tool handoff, `openbotRun`).
- CopilotKit [human-in-the-loop](https://docs.copilotkit.ai/mastra/human-in-the-loop/index), [tool rendering](https://docs.copilotkit.ai/mastra/generative-ui/tool-rendering), [AG-UI](https://docs.ag-ui.com/).
- Mastra [workflows](https://mastra.ai/docs/workflows/overview), [workflows human-in-the-loop](https://mastra.ai/docs/workflows/human-in-the-loop), [agents human-in-the-loop](https://mastra.ai/docs/agents/human-in-the-loop), [memory](https://mastra.ai/docs/memory/overview).
- Supabase [sessions](https://supabase.com/docs/guides/auth/sessions), [OAuth token security](https://supabase.com/docs/guides/auth/oauth-server/token-security), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
- Source symbols in §6 and the six-page matrix in §2 were checked against `origin/main` `770c16ed7`; staging/live behavior remains **NOT VERIFIED**.
