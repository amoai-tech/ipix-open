# iPix Open — Roadmap V2 and progress tracker

Snapshot: 2026-12-15. Master delivery epic: [IPI-1488](https://linear.app/amo100/issue/IPI-1488). Linear remains the task authority. No new issues.

## Summary
OpenBot and standalone Mastra upgrades merged (#53/#54); private Planner and secure customer workflow not certified. Prioritize signed-source security, deployable Planner and staging integration in parallel. Do not launch public multi-tenant SaaS on a shared execution computer.

## Progress tracker
🟢 Done in Linear (not independent production certification); 🟡 work/review; 🔴 known failure or technical/dependency/merge blocker (separate from workflow status); 🔵 not started in tracker. Percentages marked * are **status-based proxies**, not measured acceptance: Done=100, In Review=60, In Progress=40, Todo with a linked task-specific planning PR=20, Todo without such a link or Backlog=0. A blocked task retains its proxy. The PR column is the evidence for the 20% planning proxy; an unrelated reference does not qualify. Do not average parent epics or treat proxies as production readiness. Replace each proxy with passed applicable acceptance criteria / total applicable criteria ×100 when evidence is collected. Unverified criteria earn no credit. PR links include related evidence, not necessarily ownership. Not mapped means no matching PR established.

| Order | Linear task | Outcome | Status | Progress | PR |
|---:|---|---|---|---:|---|
| 1 | [IPI-1489](https://linear.app/amo100/issue/IPI-1489) | Approve the OpenBot-first architecture | 🟡 In Review | 60%* | [#50](https://github.com/amoai-tech/ipix-open/pull/50), [#30](https://github.com/amoai-tech/ipix-open/pull/30), [#32](https://github.com/amoai-tech/ipix-open/pull/32), [#3](https://github.com/amoai-tech/ipix-open/pull/3) |
| 2 | [IPI-1490](https://linear.app/amo100/issue/IPI-1490) | Verify the current signed native runtime | 🟡 In Review | 60%* | [#53](https://github.com/amoai-tech/ipix-open/pull/53), [#26](https://github.com/amoai-tech/ipix-open/pull/26), [#24](https://github.com/amoai-tech/ipix-open/pull/24) |
| 3 | [IPI-1537](https://linear.app/amo100/issue/IPI-1537) | Reconcile the completed v1.2.14 predecessor release | 🟡 In Progress | 40%* | [#49](https://github.com/amoai-tech/ipix-open/pull/49) |
| 4 | [IPI-1540](https://linear.app/amo100/issue/IPI-1540) | Verify the deployed OpenBot v1.2.22 release | 🟡 In Review | 60%* | [#53](https://github.com/amoai-tech/ipix-open/pull/53) |
| 5 | [IPI-1491](https://linear.app/amo100/issue/IPI-1491) | Load an iPix fashion tenant package into the running OpenBot server | 🟡 In Review; 🔴 dependency blocker | 60%* | [#5](https://github.com/amoai-tech/ipix-open/pull/5), [#14](https://github.com/amoai-tech/ipix-open/pull/14) |
| 6 | [IPI-1514](https://linear.app/amo100/issue/IPI-1514) | Safely update and certify standalone Mastra | 🟡 In Review | 60%* | [#54](https://github.com/amoai-tech/ipix-open/pull/54), [#27](https://github.com/amoai-tech/ipix-open/pull/27) |
| 7 | [IPI-1506](https://linear.app/amo100/issue/IPI-1506) | Preserve Supabase migration history and establish one database deployment owner | 🟢 Done | 100%* | [#34](https://github.com/amoai-tech/ipix-open/pull/34) |
| 8 | [IPI-1512](https://linear.app/amo100/issue/IPI-1512) | Identify which legacy tables and database features iPix Open needs | 🟢 Done | 100%* | [#33](https://github.com/amoai-tech/ipix-open/pull/33) |
| 9 | [IPI-1516](https://linear.app/amo100/issue/IPI-1516) | CORE: Create profiles, organizations, memberships and brands | 🟢 Done | 100%* | [#40](https://github.com/amoai-tech/ipix-open/pull/40) |
| 10 | [IPI-1513](https://linear.app/amo100/issue/IPI-1513) | Build the core Supabase database for brands and shoots | 🟡 In Review | 60%* | [#42](https://github.com/amoai-tech/ipix-open/pull/42) |
| 11 | [IPI-1532](https://linear.app/amo100/issue/IPI-1532) | Create and deploy the first ten Core Supabase tables | 🟡 In Review | 60%* | [#40](https://github.com/amoai-tech/ipix-open/pull/40), [#41](https://github.com/amoai-tech/ipix-open/pull/41), [#42](https://github.com/amoai-tech/ipix-open/pull/42) |
| 12 | [IPI-1517](https://linear.app/amo100/issue/IPI-1517) | CORE: Create the six-table approved photoshoot database | 🟡 In Review | 60%* | [#41](https://github.com/amoai-tech/ipix-open/pull/41) |
| 13 | [IPI-1534](https://linear.app/amo100/issue/IPI-1534) | Import approved legacy references and prepare safe brand and shoot sample data | 🟡 In Review | 60%* | [#44](https://github.com/amoai-tech/ipix-open/pull/44) |
| 14 | [IPI-1520](https://linear.app/amo100/issue/IPI-1520) | CORE: Persist authorized photo and Cloudinary asset references | 🟡 In Review | 60%* | [#45](https://github.com/amoai-tech/ipix-open/pull/45) |
| 15 | [IPI-1505](https://linear.app/amo100/issue/IPI-1505) | Reuse two genuine isolated customer test accounts | 🟡 In Review | 60%* | [#16](https://github.com/amoai-tech/ipix-open/pull/16) |
| 16 | [IPI-1504](https://linear.app/amo100/issue/IPI-1504) | Sign in once with Supabase and securely enter OpenBot | 🔵 Todo | 0%* | Not mapped |
| 17 | [IPI-1492](https://linear.app/amo100/issue/IPI-1492) | Restrict administrator MCP and enforce per-customer data access | 🟡 In Review; 🔴 security/provenance blocker | 60%* | [#15](https://github.com/amoai-tech/ipix-open/pull/15) |
| 18 | [IPI-1493](https://linear.app/amo100/issue/IPI-1493) | Connect the real fashion Production Planner through Mastra | 🟡 In Progress | 40%* | [#17](https://github.com/amoai-tech/ipix-open/pull/17) |
| 19 | [IPI-1542](https://linear.app/amo100/issue/IPI-1542) | Connect OpenBot, private Mastra Planner and Supabase securely on Railway | 🟡 In Review | 60%* | [#56](https://github.com/amoai-tech/ipix-open/pull/56) |
| 20 | [IPI-1529](https://linear.app/amo100/issue/IPI-1529) | Set up the first Supabase tables and connect OpenBot securely | 🔵 Todo | 0%* | Not mapped |
| 21 | [IPI-1538](https://linear.app/amo100/issue/IPI-1538) | Certify native AI chat, cards and streaming on OpenBot | 🔵 Todo | 0%* | Not mapped |
| 22 | [IPI-1541](https://linear.app/amo100/issue/IPI-1541) | Make Chief of Staff the main iPix agent with secure specialist delegation | 🟡 Todo | 20%* | [#55](https://github.com/amoai-tech/ipix-open/pull/55) |
| 23 | [IPI-1494](https://linear.app/amo100/issue/IPI-1494) | Retrieve real authorized brands and shot references | 🔵 Backlog | 0%* | Not mapped |
| 24 | [IPI-1509](https://linear.app/amo100/issue/IPI-1509) | Give fashion customers one dashboard, wizard and contextual AI chat | 🟡 Todo | 20%* | [#57](https://github.com/amoai-tech/ipix-open/pull/57) |
| 25 | [IPI-1451](https://linear.app/amo100/issue/IPI-1451) | Turn the A2UI Playground Design into the iPix Fashion Studio Dashboard | 🟡 In Progress | 40%* | Not mapped |
| 26 | [IPI-1508](https://linear.app/amo100/issue/IPI-1508) | Certify one native interactive fashion component catalog | 🟡 Todo | 20%* | [#57](https://github.com/amoai-tech/ipix-open/pull/57) |
| 27 | [IPI-1172](https://linear.app/amo100/issue/IPI-1172) | Turn Shoots Into an Operational Dashboard | 🔵 Backlog | 0%* | Not mapped |
| 28 | [IPI-1454](https://linear.app/amo100/issue/IPI-1454) | Build the New Image-First iPix AI Production Planner from the V2 Design | 🔵 Todo | 0%* | Not mapped |
| 29 | [IPI-1495](https://linear.app/amo100/issue/IPI-1495) | Review the exact photoshoot revision and save it once | 🔵 Backlog | 0%* | Not mapped |
| 30 | [IPI-1496](https://linear.app/amo100/issue/IPI-1496) | Keep conversations, Stop and approvals reliable after interruptions | 🔵 Todo | 0%* | Not mapped |
| 31 | [IPI-1497](https://linear.app/amo100/issue/IPI-1497) | Certify one secure fashion workspace and recovery | 🔵 Backlog | 0%* | Not mapped |
| 32 | [IPI-1518](https://linear.app/amo100/issue/IPI-1518) | CORE: Persist approved Brand DNA, drafts and intelligence scores | 🟡 In Review | 60%* | [#47](https://github.com/amoai-tech/ipix-open/pull/47) |
| 33 | [IPI-1354](https://linear.app/amo100/issue/IPI-1354) | Turn Approved Brand DNA Into a Visual Brand Dashboard | 🔵 Todo | 0%* | Not mapped |
| 34 | [IPI-1519](https://linear.app/amo100/issue/IPI-1519) | Persist only real production schedules and approved tasks | 🔵 Backlog | 0%* | Not mapped |
| 35 | [IPI-1510](https://linear.app/amo100/issue/IPI-1510) | Configure governed research, document and media tool access | 🔵 Todo | 0%* | Not mapped |
| 36 | [IPI-1507](https://linear.app/amo100/issue/IPI-1507) | Verify Gemini with the existing shared provider test matrix | 🔵 Todo | 0%* | Not mapped |
| 37 | [IPI-1535](https://linear.app/amo100/issue/IPI-1535) | Verify optional NVIDIA inference without changing production defaults | 🟡 In Review | 60%* | [#48](https://github.com/amoai-tech/ipix-open/pull/48) |
| 38 | [IPI-1069](https://linear.app/amo100/issue/IPI-1069) | Let Operators Browse Assets and Manage Asset Records | 🔵 Backlog | 0%* | Not mapped |
| 39 | [IPI-1392](https://linear.app/amo100/issue/IPI-1392) | Let Production Copilot Compare and Shortlist Trusted Assets Visually | 🔵 Backlog | 0%* | Not mapped |
| 40 | [IPI-1120](https://linear.app/amo100/issue/IPI-1120) | Deliver Only Approved Named-Transform Asset Versions | 🟡 In Progress | 40%* | Not mapped |
| 41 | [IPI-1360](https://linear.app/amo100/issue/IPI-1360) | SHOOT-COMPLETE-DASH-001 — Turn Asset Review Into a Completed Shoot Dashboard | 🔵 Todo | 0%* | Not mapped |
| 42 | [IPI-1521](https://linear.app/amo100/issue/IPI-1521) | MVP: Add campaign, brief and moodboard business records | 🔵 Backlog | 0%* | Not mapped |
| 43 | [IPI-42](https://linear.app/amo100/issue/IPI-42) | Turn an Approved Opportunity Into an Interactive Campaign Strategy | 🔵 Backlog | 0%* | Not mapped |
| 44 | [IPI-158](https://linear.app/amo100/issue/IPI-158) | Review Campaign Moodboards in Safe Generative UI | 🔵 Backlog | 0%* | Not mapped |
| 45 | [IPI-1522](https://linear.app/amo100/issue/IPI-1522) | MVP: Add tenant-safe casting, availability and booking records | 🔵 Backlog | 0%* | Not mapped |
| 46 | [IPI-1071](https://linear.app/amo100/issue/IPI-1071) | Let Operators Find Talent and Manage Bookings | 🔵 Backlog | 0%* | Not mapped |
| 47 | [IPI-1523](https://linear.app/amo100/issue/IPI-1523) | MVP: Add fashion client, contact, deal and activity records | 🔵 Backlog | 0%* | Not mapped |
| 48 | [IPI-1070](https://linear.app/amo100/issue/IPI-1070) | Bring the Proven iPix CRM Workspace Into the New App | 🔵 Backlog | 0%* | Not mapped |
| 49 | [IPI-1524](https://linear.app/amo100/issue/IPI-1524) | ADVANCED: Link approved media to real commerce products | 🔵 Backlog | 0%* | Not mapped |
| 50 | [IPI-1525](https://linear.app/amo100/issue/IPI-1525) | ADVANCED: Persist approved publication requests and provider receipts | 🔵 Backlog | 0%* | Not mapped |
| 51 | [IPI-338](https://linear.app/amo100/issue/IPI-338) | Preview Approved Campaign Content Before Publishing | 🔵 Backlog | 0%* | Not mapped |
| 52 | [IPI-195](https://linear.app/amo100/issue/IPI-195) | Publish Only Approved Campaign Content Through Postiz | 🔵 Backlog | 0%* | Not mapped |
| 53 | [IPI-1526](https://linear.app/amo100/issue/IPI-1526) | ADVANCED: Store provider-confirmed asset and campaign performance | 🔵 Backlog | 0%* | Not mapped |
| 54 | [IPI-1073](https://linear.app/amo100/issue/IPI-1073) | Bring the Existing Analytics Workspace Into the New App Without Fake Metrics | 🔵 Backlog | 0%* | Not mapped |
| 55 | [IPI-1527](https://linear.app/amo100/issue/IPI-1527) | ADVANCED: Retain only required brand research and semantic evidence | 🔵 Backlog | 0%* | Not mapped |
| 56 | [IPI-1528](https://linear.app/amo100/issue/IPI-1528) | ADVANCED: Reuse channel-specific image requirements when needed | 🔵 Backlog | 0%* | Not mapped |
| 57 | [IPI-882](https://linear.app/amo100/issue/IPI-882) | STRIPE-NATIVE-001 — Decide iPix Payment Scope and Use Checkout/Connect Prebuilt Components Before Custom Payment UI | 🟢 Done | 100%* | Not mapped |
| 58 | [IPI-1096](https://linear.app/amo100/issue/IPI-1096) | Collect and Confirm a Shoot Booking Deposit Safely | 🔵 Backlog | 0%* | Not mapped |
| 59 | [IPI-1533](https://linear.app/amo100/issue/IPI-1533) | Run Only Relevant CI Tests for Supabase Database Changes | 🔵 Todo | 0%* | Not mapped |
| 60 | [IPI-1536](https://linear.app/amo100/issue/IPI-1536) | Verified progress tracker: what is done, missing and blocking iPix Open Supabase | 🟡 In Progress | 40%* | Not mapped |
| 61 | [IPI-1511](https://linear.app/amo100/issue/IPI-1511) | Build the new secure iPix Open database | 🟡 In Review | 60%* | [#31](https://github.com/amoai-tech/ipix-open/pull/31) |
| 62 | [IPI-1539](https://linear.app/amo100/issue/IPI-1539) | GRAPHIFY-001 — Make local code graphs reliable for iPix development | 🟢 Done | 100%* | [#52](https://github.com/amoai-tech/ipix-open/pull/52) |
| Epic | [IPI-1488](https://linear.app/amo100/issue/IPI-1488) | Pilot One Secure iPix Fashion AI Workspace | 🔵 Backlog | 0%* | Not mapped |

## PR triage (historical Dec 15 snapshot; refreshed rows below dated Dec 16)
| PR | GitHub state | Next action |
|---|---|---|
| #15 | Blocked; release image provenance and verify failed | Separate QA consent UI from signed vendor source; preserve OAuth actor binding. |
| #17 | Open, non-draft; merge blocked (Dec 16) | Verify exact head checks; finish native registration and frozen service build. |
| #14 | Draft, merge conflict | Reconcile with already deployed signed runtime; salvage only missing acceptance. |
| #50 | Clean, open | Approve architecture; reconcile doc numbering with #55. |
| #56 | Merged Dec 16 | Public staging and production smoke passed; private Planner deployment and authenticated acceptance remain separate. |
| #55 | Draft, clean | Approve three core roles; do not count plan as implementation. |
| #57 | Draft, blocked | Resolve nine previously reported findings; shared shell, catalog, approval, index. |
| #47, #48 | Behind main | Update safely; brand migration requires approval; NVIDIA optional. |
| #38 | Blocked | Review dependency CI independently. |
| #2, #13 | Merge conflicts | Reconcile useful documentation only. |
| #10, #11, #12 | Behind main | Reconcile skills against existing rules; no pilot blocker unless evidence. |

GitHub open PR inventory: https://github.com/amoai-tech/ipix-open/pulls . Main observed: 716a7bb0e099e9e40d417ea6f553ed3879a85f4f. PR #17 head 6cff1eb053cc7c3536568889ca0fa3959b3fd914 (Dec 16); #15 f210d3d1e320b64d6dfb31d18b14710e7799f82b. Dec 16 check rollup returned no failed or unfinished checks for #17; required approval/merge gate remains blocked. Merge status is not runtime proof.

**Dec 16 evidence:** [PR #56](https://github.com/amoai-tech/ipix-open/pull/56) merged at 933ed439; [staging smoke](https://github.com/amoai-tech/ipix-open/actions/runs/49739671977) and [production smoke](https://github.com/amoai-tech/ipix-open/actions/runs/49739676046) passed. These are anonymous checks only. IPI-1542 retains its historical In Review proxy; private Planner deployment and authenticated acceptance remain open. The 62 task rows remain a historical Linear snapshot, not a live tracker; use Linear for current status and dependencies. Architecture authority: [ADR 001 on main](https://github.com/amoai-tech/ipix-open/blob/933ed439264f60f30a17d8462dcd0183094fcd9a/docs/ipix/adr/001-migrate-ipix-into-openbot.md).

## Execution gates (parallel where independent)
| Gate | Existing owners | PASS evidence / stop condition |
|---|---|---|
| A Architecture and release | 1489,1490,1540,1549,1491,1514,1550 | Approved ADR, signed image, exact deployed SHA, actual Bun/Mastra/AG-UI versions; stop on provenance or incompatible adapter. |
| B Identity and data | 1504,1492,1505,1532,1517,1529 | Actual migration history, grants/RLS, two genuine accounts; mismatched OpenBot A / business credential B denied even same brand; stop on any leakage. |
| C Private Planner | 1493,1542 | Existing compute reused; native agent entry point, Docker frozen build, private authenticated Railway endpoint, health and no public route. Verify managed Mastra before provisioning. |
| D Native AI and UI | 1538,1541,1494,1509,1508 | One Chief of Staff, Brand Knowledge, Production Assistant backed by one Planner; streaming, tools, guidance exactly once including continuation, Stop, missing data, responsive UI. |
| E Approval and recovery | 1551,1495,1496 | Actor/request-bound save replay (IPI-1551) before integrated save; exact approved revision, reject/stale/denied zero writes, retry once, revoked actor denied, refresh/restart readback, backup restore. |
| F Pilot | 1497 | Genuine staging customer journey, independent security review, approved production rollout, deployed SHA/health/logs and authenticated readback. |
| G Expansion | existing MVP/advanced tasks | Only after pilot; no autonomous publish/pay/delete. |

Execution sequence (not new Linear dependencies): reconcile architecture; parallelize PR #17 compute, PR #15 secure tools and IPI-1504 identity; integrate IPI-1494 authorized readers, IPI-1542 private staging, IPI-1541 native delegation, IPI-1508 native proposal UI, IPI-1551 actor/request-bound save replay proof before IPI-1495 exact approval/save, IPI-1509 Core dashboard slice and IPI-1496 recovery; IPI-1497 certifies the pilot. Independent fixture work may proceed earlier. Do not wait for documentation merges.

Example: Maaji six-look swimwear shoot under USD 5,000. Retrieve authorized references, flag missing coverage, draft shot list/budget, edit, approve exact revision, save once, refresh and read back. Fixture output is not customer proof. Use Shopify and Instagram requirements; test a second genuine QA actor, foreign-brand denial, reject/stale approval, lost-response retry and restart readback. Record each criterion separately; do not invent a measured success percentage.

## Reuse and implementation references
- IPI-1493: ADAPT native server structure from https://github.com/CopilotKit/OpenBot/tree/v1.2.22/agent-mastra (reference only; preserve upstream files). Destination services/ipix-planner/src/mastra/index.ts and service-local Dockerfile/lockfile, subject to actual PR inspection. Reuse compute, no duplicate Planner.
- IPI-1542: ADAPT MDE [SAN-1720](https://linear.app/amo100/issue/SAN-1720), [SAN-1820](https://linear.app/amo100/issue/SAN-1820) and https://github.com/amoai-tech/Open-mde ; https://docs.railway.com/guides/private-networking . Reuse private service, watch paths, CI, rollback; not MDE profile/ingress or rental agents.
- IPI-1514: ADAPT [SAN-1803](https://linear.app/amo100/issue/SAN-1803) and https://docs.renovatebot.com/ ; verify installed pins rather than force managed image upgrades.
- IPI-1496: ADAPT [SAN-1807](https://linear.app/amo100/issue/SAN-1807) only if durable runtime storage required; native platform state stays separate from Supabase business records.
- IPI-1538: REFERENCE https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md ; verify native receiver, never duplicate guidance.
- IPI-1492/1495: REFERENCE https://supabase.com/docs/guides/database/postgres/row-level-security and https://docs.copilotkit.ai/mastra/human-in-the-loop/index ; use trusted actor and exact revision; no browser orgId authority.
- IPI-1509/1508: MODEL https://github.com/CopilotKit/OpenBot/tree/73e904cee35dc2b8fe6c3a24f1500d073848ba38/examples/business-intelligence ; verify signed runtime customization and installed catalog before building. No demo SQLite or second runtime.

## Public SaaS boundary
Private single-customer pilot first. Separate customer execution environments, credentials, platform databases and browser/files for private beta; shared Supabase only with verified tenant authorization. Public signup, provisioning, licensing, billing, quotas, offboarding and independent isolation certification remain future scope; reconcile existing tasks before proposing new ones. Kubernetes only after measured need.

## Evidence and limitations
Auditable sources: [Linear delivery epic](https://linear.app/amo100/issue/IPI-1488), [GitHub PR inventory](https://github.com/amoai-tech/ipix-open/pulls), [OpenBot release PR #53](https://github.com/amoai-tech/ipix-open/pull/53), [Mastra upgrade PR #54](https://github.com/amoai-tech/ipix-open/pull/54) and the PR #56 workflow evidence above. IPI-1529 owns Core Supabase setup; IPI-1497 owns pilot acceptance. No new live Railway/Supabase audit, Docker build or authenticated browser E2E is claimed by this document. Historical Linear statuses are not refreshed by documentation edits.

## 2026-12-18 native-first addendum

Historical tracker rows above remain a dated snapshot. Live Linear confirms IPI-1491 and IPI-1492 are In Review; yellow denotes workflow status, not clearance of their technical blockers. IPI-1491 still lists IPI-1490 as a formal blocker; IPI-1492 still requires actual OAuth issuance and grant read-back evidence.

| Existing task | Current status | Outcome |
| --- | --- | --- |
| [IPI-1544](https://linear.app/amo100/issue/IPI-1544) | Todo | Inventory and configure shared native capabilities |
| [IPI-1545](https://linear.app/amo100/issue/IPI-1545) | Backlog | Native routines for fashion briefings |
| [IPI-1546](https://linear.app/amo100/issue/IPI-1546) | Backlog | Existing Bots as fashion coworkers |
| [IPI-1547](https://linear.app/amo100/issue/IPI-1547) | Backlog | Native computers for secure research |

Configure before extending; retired standalone apps are reference only, skins optional. These follow-ups do not introduce a new Core pilot gate. No new issues created by this PR.

## 2026-12-19 evidence and dependency update

The 62 historical rows and status proxies above are retained for audit, not current progress. Use live Linear for status and dependencies; do not average proxies or report them as acceptance.

| Existing task | Status checked Dec 19 | Required outcome |
| --- | --- | --- |
| [IPI-1549](https://linear.app/amo100/issue/IPI-1549) | In Review | Certify signed OpenBot v1.2.25; main pin is not deployment proof. Migration target 0319; rollback incompatible, require backup and isolated restore proof. |
| [IPI-1550](https://linear.app/amo100/issue/IPI-1550) | Todo | Standalone Mastra 1.91.0 compatibility after IPI-1549 and IPI-1514; preserve managed image pins. |
| [IPI-1551](https://linear.app/amo100/issue/IPI-1551) | Todo | Prove original saving actor and request key/hash binding, unauthorized replay denial and lost-response recovery before IPI-1495 integrated save. |
| [IPI-1509](https://linear.app/amo100/issue/IPI-1509) | In Review | Core dashboard slice; no full fourteen-dashboard rollout before pilot. |

PR #50 merged at [f9f332b2](https://github.com/amoai-tech/ipix-open/commit/f9f332b2bb3e2115f2f14cd6799250a3397734ba); documentation only. IPI-1489 runtime acceptance remains separate. PR #57 merged at [3aa9acf7](https://github.com/amoai-tech/ipix-open/commit/3aa9acf7cd1bf1c1e0c5193a56f73d266fa77cb0); dashboard plans only, IPI-1509/1508 implementation acceptance remains separate. Current runtime authority: [configuration](../../config/openbot-runtime.json). Do not treat the historical PR triage as current merge eligibility.

## Maintenance
For each task record acceptance criterion, PASS/FAIL/BLOCKED/NOT VERIFIED, exact commit, CI URL, environment, test command/result and next action in Linear. Recalculate percentages only from explicit criteria; never close based on docs or CI alone. Use existing scripts and worktrees; verify commands from package scripts. Merge and production changes require approval.
