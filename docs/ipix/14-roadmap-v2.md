# iPix Open: roadmap and progress tracker

This page matches the Linear tracker, [IPI-1488](https://linear.app/amo100/issue/IPI-1488), as of 31 Dec 2026. Linear is the authority and may be newer. Product direction is in the [implementation roadmap](02-openbot-implementation-roadmap.md). Trackers from before 31 Dec are in [roadmap history](14-roadmap-v2-history.md).

**Updated 31 Dec 2026.** 🔴 failing or blocked · 🟡 in progress or proof missing · 🔵 not started · ⚪ closed, replaced. **%** = built 30, tested 25, merged 15, deployed 15, proven live 15; open PRs score 0.

**Current steps:** finish rows 1 to 8 → sign off 9 to 23 → upgrade OpenBot 24 to 28 → certify the pilot 29 to 40 → onboarding 41 to 46 → booking 47 to 53.

## 1. Finish work in flight

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 1 | [IPI-1611](https://linear.app/amo100/issue/IPI-1611) | Approve and save a shoot in chat | 🔴 In Review | 0% | [#175](https://github.com/amoai-tech/ipix-open/pull/175), [#176](https://github.com/amoai-tech/ipix-open/pull/176), [#177](https://github.com/amoai-tech/ipix-open/pull/177) | Blocked: card could save the wrong plan. Decide: row 8 or wait |
| 2 | [IPI-1556](https://linear.app/amo100/issue/IPI-1556) | Approval card shows exact values | 🟡 In Review | 0% | [#181](https://github.com/amoai-tech/ipix-open/pull/181), replaces [#86](https://github.com/amoai-tech/ipix-open/pull/86) | Fix tested on v1.4.5; CI, merge, then staging |
| 3 | [IPI-1596](https://linear.app/amo100/issue/IPI-1596) | Find and draft a studio booking | 🟡 In Review | 30% | [#170](https://github.com/amoai-tech/ipix-open/pull/170), [#172](https://github.com/amoai-tech/ipix-open/pull/172), [#173](https://github.com/amoai-tech/ipix-open/pull/173), [#174](https://github.com/amoai-tech/ipix-open/pull/174) | Draft works live; confirm one booking |
| 4 | [IPI-1582](https://linear.app/amo100/issue/IPI-1582) | Reuse native onboarding | 🟡 In Progress | 70% | [#140](https://github.com/amoai-tech/ipix-open/pull/140) | Check on iPhone Safari |
| 5 | [IPI-1585](https://linear.app/amo100/issue/IPI-1585) | Register a fashion brand securely | 🟡 In Review | 70% | [#158](https://github.com/amoai-tech/ipix-open/pull/158) | #158 merged, CI passed; check on staging |
| 6 | [IPI-1583](https://linear.app/amo100/issue/IPI-1583) | Start brand setup from first task | 🔵 Backlog | 0% | [#157](https://github.com/amoai-tech/ipix-open/pull/157) | Merge after row 5 |
| 7 | [IPI-1354](https://linear.app/amo100/issue/IPI-1354) | Brands screen | 🟡 In Review | 30% | [#147](https://github.com/amoai-tech/ipix-open/pull/147) | Design approved; two-company check |
| 8 | [IPI-1388](https://linear.app/amo100/issue/IPI-1388) | Shoot review page (fallback) | 🔵 Backlog | 0% | [#171](https://github.com/amoai-tech/ipix-open/pull/171) | Your decision on row 1 |

## 2. Foundation

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 9 | [IPI-1489](https://linear.app/amo100/issue/IPI-1489) | OpenBot-first architecture | 🟡 In Review | 15% | [#3](https://github.com/amoai-tech/ipix-open/pull/3), [#30](https://github.com/amoai-tech/ipix-open/pull/30), [#50](https://github.com/amoai-tech/ipix-open/pull/50), [#83](https://github.com/amoai-tech/ipix-open/pull/83) | Your sign-off |
| 10 | [IPI-1490](https://linear.app/amo100/issue/IPI-1490) | Signed OpenBot runtime | 🟡 In Review | 15% | [#68](https://github.com/amoai-tech/ipix-open/pull/68) | Match deployed version to release |
| 11 | [IPI-1491](https://linear.app/amo100/issue/IPI-1491) | iPix fashion package | 🟡 In Review | 70% | [#5](https://github.com/amoai-tech/ipix-open/pull/5), [#14](https://github.com/amoai-tech/ipix-open/pull/14), [#84](https://github.com/amoai-tech/ipix-open/pull/84) | Confirm on running server |
| 12 | [IPI-1542](https://linear.app/amo100/issue/IPI-1542) | Railway connections | 🟡 In Review | 15% | [#56](https://github.com/amoai-tech/ipix-open/pull/56) | Confirm staging database target |
| 13 | [IPI-1504](https://linear.app/amo100/issue/IPI-1504) | Sign in once with Supabase | 🟡 In Review | 30% | [#107](https://github.com/amoai-tech/ipix-open/pull/107), [#110](https://github.com/amoai-tech/ipix-open/pull/110), [#123](https://github.com/amoai-tech/ipix-open/pull/123), [#124](https://github.com/amoai-tech/ipix-open/pull/124), [#129](https://github.com/amoai-tech/ipix-open/pull/129) | Live on staging; accept |
| 14 | [IPI-1492](https://linear.app/amo100/issue/IPI-1492) | Customers see only their own data | 🟡 In Review | 15% | [#15](https://github.com/amoai-tech/ipix-open/pull/15), [#105](https://github.com/amoai-tech/ipix-open/pull/105), [#111](https://github.com/amoai-tech/ipix-open/pull/111) | Two-company test |
| 15 | [IPI-1517](https://linear.app/amo100/issue/IPI-1517) | Shoot database | 🟡 In Review | 30% | [#41](https://github.com/amoai-tech/ipix-open/pull/41) | Signed-in check |
| 16 | [IPI-1532](https://linear.app/amo100/issue/IPI-1532) | First ten core tables | 🟡 In Review | 30% | [#40](https://github.com/amoai-tech/ipix-open/pull/40), [#41](https://github.com/amoai-tech/ipix-open/pull/41), [#42](https://github.com/amoai-tech/ipix-open/pull/42) | Accept after row 14 |
| 17 | [IPI-1551](https://linear.app/amo100/issue/IPI-1551) | Block replay of saved shoots | 🟡 In Review | 15% | [#41](https://github.com/amoai-tech/ipix-open/pull/41), [#106](https://github.com/amoai-tech/ipix-open/pull/106) | Two-user test |
| 18 | [IPI-1529](https://linear.app/amo100/issue/IPI-1529) | Company brands in OpenBot | 🟡 In Review | 30% | [#116](https://github.com/amoai-tech/ipix-open/pull/116), [#119](https://github.com/amoai-tech/ipix-open/pull/119), [#121](https://github.com/amoai-tech/ipix-open/pull/121), [#127](https://github.com/amoai-tech/ipix-open/pull/127) | Live on staging; accept |
| 19 | [IPI-1518](https://linear.app/amo100/issue/IPI-1518) | Brand DNA storage | 🟡 In Review | 30% | [#130](https://github.com/amoai-tech/ipix-open/pull/130) | Connect the app to it |
| 20 | [IPI-1520](https://linear.app/amo100/issue/IPI-1520) | Photo references | 🟡 In Review | 15% | [#45](https://github.com/amoai-tech/ipix-open/pull/45) | Signed-in check |
| 21 | [IPI-1534](https://linear.app/amo100/issue/IPI-1534) | Sample photos and shoots | 🟡 In Review | 15% | [#44](https://github.com/amoai-tech/ipix-open/pull/44) | Accept |
| 22 | [IPI-1543](https://linear.app/amo100/issue/IPI-1543) | iPix file structure | 🔵 Todo | 0% | — | Confirm still needed |
| 23 | [IPI-1533](https://linear.app/amo100/issue/IPI-1533) | Faster database tests in CI | 🔵 Todo | 0% | — | Ready to start |

## 3. OpenBot upgrade

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 24 | [IPI-1514](https://linear.app/amo100/issue/IPI-1514) | Safe Mastra updates | 🟡 In Review | 15% | [#27](https://github.com/amoai-tech/ipix-open/pull/27), [#54](https://github.com/amoai-tech/ipix-open/pull/54), [#82](https://github.com/amoai-tech/ipix-open/pull/82) | Confirm what is left |
| 25 | [IPI-1550](https://linear.app/amo100/issue/IPI-1550) | Mastra 1.91.0 compatibility | 🟡 In Review | 70% | [#90](https://github.com/amoai-tech/ipix-open/pull/90), [#148](https://github.com/amoai-tech/ipix-open/pull/148), [#152](https://github.com/amoai-tech/ipix-open/pull/152), [#154](https://github.com/amoai-tech/ipix-open/pull/154), [#180](https://github.com/amoai-tech/ipix-open/pull/180) | #90 and #180 merged; check on staging after row 27 |
| 26 | [IPI-1579](https://linear.app/amo100/issue/IPI-1579) | Confirm server MCP version | 🔵 Backlog | 0% | — | Check during row 27 |
| 27 | [IPI-1592](https://linear.app/amo100/issue/IPI-1592) | OpenBot v1.3.1 to v1.4.5 | 🟡 In Progress | 70% | [#179](https://github.com/amoai-tech/ipix-open/pull/179) | Merged 31 Dec, not deployed; staging next |
| 28 | [IPI-1590](https://linear.app/amo100/issue/IPI-1590) | File storage for interactive pages | 🔵 Backlog | 0% | — | Deferred; not needed for core screens |

## 4. Secure shoot pilot

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 29 | [IPI-1552](https://linear.app/amo100/issue/IPI-1552) | One private Mastra service | 🟡 In Review | 85% | [#91](https://github.com/amoai-tech/ipix-open/pull/91), [#92](https://github.com/amoai-tech/ipix-open/pull/92), [#94](https://github.com/amoai-tech/ipix-open/pull/94), [#98](https://github.com/amoai-tech/ipix-open/pull/98), [#101](https://github.com/amoai-tech/ipix-open/pull/101), [#126](https://github.com/amoai-tech/ipix-open/pull/126) | Signed-in check |
| 30 | [IPI-1564](https://linear.app/amo100/issue/IPI-1564) | Mastra and native assistants together | 🟡 In Review | 30% | [#108](https://github.com/amoai-tech/ipix-open/pull/108) | Signed-in check |
| 31 | [IPI-1493](https://linear.app/amo100/issue/IPI-1493) | Production Planner | 🟡 In Review | 85% | [#17](https://github.com/amoai-tech/ipix-open/pull/17), [#128](https://github.com/amoai-tech/ipix-open/pull/128), [#133](https://github.com/amoai-tech/ipix-open/pull/133), [#136](https://github.com/amoai-tech/ipix-open/pull/136), [#144](https://github.com/amoai-tech/ipix-open/pull/144), [#161](https://github.com/amoai-tech/ipix-open/pull/161) | Chat to saved shoot, two companies |
| 32 | [IPI-1494](https://linear.app/amo100/issue/IPI-1494) | Planner reads brands and references | 🔵 Backlog | 30% | [#119](https://github.com/amoai-tech/ipix-open/pull/119), [#127](https://github.com/amoai-tech/ipix-open/pull/127) | Brands live; add shot references |
| 33 | [IPI-1508](https://linear.app/amo100/issue/IPI-1508) | Fashion cards and forms | 🟡 In Review | 85% | [#156](https://github.com/amoai-tech/ipix-open/pull/156), [#161](https://github.com/amoai-tech/ipix-open/pull/161), [#162](https://github.com/amoai-tech/ipix-open/pull/162), [#165](https://github.com/amoai-tech/ipix-open/pull/165), [#169](https://github.com/amoai-tech/ipix-open/pull/169) | Live; two wording fixes |
| 34 | [IPI-1495](https://linear.app/amo100/issue/IPI-1495) | Review and save a shoot once | 🟡 In Review | 85% | [#134](https://github.com/amoai-tech/ipix-open/pull/134), [#135](https://github.com/amoai-tech/ipix-open/pull/135), [#151](https://github.com/amoai-tech/ipix-open/pull/151) | 50/50 live checks; finish row 1 |
| 35 | [IPI-1559](https://linear.app/amo100/issue/IPI-1559) | Reusable card templates | 🟡 In Progress | 0% | [#89](https://github.com/amoai-tech/ipix-open/pull/89) | Review draft #89 |
| 36 | [IPI-1538](https://linear.app/amo100/issue/IPI-1538) | Certify chat and cards | 🔵 Todo | 0% | — | After row 27 |
| 37 | [IPI-1496](https://linear.app/amo100/issue/IPI-1496) | Recover chats and approvals | 🔵 Todo | 0% | [#61](https://github.com/amoai-tech/ipix-open/pull/61) | Test reload, Stop, restart |
| 38 | [IPI-1541](https://linear.app/amo100/issue/IPI-1541) | Chief of Staff agent | 🟡 In Review | 0% | [#55](https://github.com/amoai-tech/ipix-open/pull/55) | Plan only; build hand-offs |
| 39 | [IPI-1509](https://linear.app/amo100/issue/IPI-1509) | Overview screen | 🟡 In Review | 0% | [#57](https://github.com/amoai-tech/ipix-open/pull/57), [#138](https://github.com/amoai-tech/ipix-open/pull/138) | After row 27, build like Brands |
| 40 | [IPI-1497](https://linear.app/amo100/issue/IPI-1497) | Certify the full pilot | 🔵 Backlog | 0% | — | After rows 17, 34, 37 to 39 |

## 5. Brand onboarding

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 41 | [IPI-1584](https://linear.app/amo100/issue/IPI-1584) | iPix branding on setup screens | 🔵 Backlog | 0% | — | Adapt existing designs |
| 42 | [IPI-1586](https://linear.app/amo100/issue/IPI-1586) | Brand research with progress | 🔵 Backlog | 0% | — | After row 5 |
| 43 | [IPI-1318](https://linear.app/amo100/issue/IPI-1318) | Website to Brand DNA draft | 🔵 Todo | 0% | — | Overlaps row 42 |
| 44 | [IPI-1587](https://linear.app/amo100/issue/IPI-1587) | Approve Brand DNA | 🔵 Backlog | 0% | — | After rows 1, 42 |
| 45 | [IPI-1588](https://linear.app/amo100/issue/IPI-1588) | Resume setup, open workspace | 🔵 Backlog | 0% | — | After row 44 |
| 46 | [IPI-1589](https://linear.app/amo100/issue/IPI-1589) | Certify onboarding | 🔵 Backlog | 0% | — | Two-company test |

## 6. Studio and talent booking

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 47 | [IPI-1594](https://linear.app/amo100/issue/IPI-1594) | Prevent double bookings | 🟡 In Review | 85% | [#163](https://github.com/amoai-tech/ipix-open/pull/163), [#164](https://github.com/amoai-tech/ipix-open/pull/164) | Signed-in check |
| 48 | [IPI-1522](https://linear.app/amo100/issue/IPI-1522) | Talent and booking records | 🟡 In Review | 85% | [#160](https://github.com/amoai-tech/ipix-open/pull/160) | Signed-in check |
| 49 | [IPI-1595](https://linear.app/amo100/issue/IPI-1595) | Availability across resources | 🟡 In Review | 30% | [#167](https://github.com/amoai-tech/ipix-open/pull/167), [#168](https://github.com/amoai-tech/ipix-open/pull/168) | Studio works; add people, equipment |
| 50 | [IPI-1613](https://linear.app/amo100/issue/IPI-1613) | Approve a booking in chat | 🔵 Backlog | 0% | — | After row 1 |
| 51 | [IPI-1597](https://linear.app/amo100/issue/IPI-1597) | Booking screens and calendar | 🔵 Backlog | 0% | — | After rows 3, 27 |
| 52 | [IPI-1598](https://linear.app/amo100/issue/IPI-1598) | Certify booking | 🔵 Backlog | 0% | — | Two-company test |
| 53 | [IPI-1599](https://linear.app/amo100/issue/IPI-1599) | External calendars, casting links | 🔵 Backlog | 0% | — | After row 52 |

## 7. Dashboards and customer data

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 54 | [IPI-1427](https://linear.app/amo100/issue/IPI-1427) | AI panel on each page | 🟡 In Review | 0% | — | Recheck against native cards |
| 55 | [IPI-1428](https://linear.app/amo100/issue/IPI-1428) | AI cards match real data | 🔵 Todo | 0% | — | After row 54 |
| 56 | [IPI-1429](https://linear.app/amo100/issue/IPI-1429) | AI buttons respect approval | 🔵 Todo | 0% | — | After row 55 |
| 57 | [IPI-1387](https://linear.app/amo100/issue/IPI-1387) | One component catalog | 🟡 In Review | 0% | — | Recheck against row 33 |
| 58 | [IPI-1449](https://linear.app/amo100/issue/IPI-1449) | Protect overlapping edits | 🟡 In Review | 0% | — | Confirm still needed |
| 59 | [IPI-1454](https://linear.app/amo100/issue/IPI-1454) | Image-first shoot planner | 🔵 Todo | 0% | — | Adapt existing design |
| 60 | [IPI-1172](https://linear.app/amo100/issue/IPI-1172) | Shoots dashboard | 🔵 Backlog | 0% | — | After row 40 |
| 61 | [IPI-1519](https://linear.app/amo100/issue/IPI-1519) | Schedules and tasks | 🔵 Backlog | 0% | — | After row 15 |
| 62 | [IPI-1069](https://linear.app/amo100/issue/IPI-1069) | Asset library | 🔵 Backlog | 0% | — | After row 20 |
| 63 | [IPI-1120](https://linear.app/amo100/issue/IPI-1120) | Deliver approved assets only | 🟡 In Progress | 0% | — | No proof yet |
| 64 | [IPI-1392](https://linear.app/amo100/issue/IPI-1392) | Compare and shortlist assets | 🔵 Backlog | 0% | — | After row 62 |
| 65 | [IPI-1360](https://linear.app/amo100/issue/IPI-1360) | Completed shoot dashboard | 🔵 Todo | 0% | — | After row 64 |
| 66 | [IPI-1576](https://linear.app/amo100/issue/IPI-1576) | Store campaigns | 🔵 Backlog | 0% | — | Overlaps row 67 |
| 67 | [IPI-1521](https://linear.app/amo100/issue/IPI-1521) | Campaign and brief records | 🔵 Backlog | 0% | — | After row 40 |
| 68 | [IPI-42](https://linear.app/amo100/issue/IPI-42) | Campaign strategy | 🔵 Backlog | 0% | — | After row 67 |
| 69 | [IPI-158](https://linear.app/amo100/issue/IPI-158) | Campaign moodboards | 🔵 Backlog | 0% | — | After row 68 |
| 70 | [IPI-1444](https://linear.app/amo100/issue/IPI-1444) | Three creative directions | 🔵 Backlog | 0% | — | After row 40 |
| 71 | [IPI-1445](https://linear.app/amo100/issue/IPI-1445) | Choose a direction | 🔵 Backlog | 0% | — | After row 70 |
| 72 | [IPI-1446](https://linear.app/amo100/issue/IPI-1446) | Time, crew, asset estimates | 🔵 Backlog | 0% | — | After row 71 |
| 73 | [IPI-1071](https://linear.app/amo100/issue/IPI-1071) | Talent directory | 🔵 Backlog | 0% | — | After row 48 |
| 74 | [IPI-1523](https://linear.app/amo100/issue/IPI-1523) | Client and deal records | 🔵 Backlog | 0% | — | After row 40 |
| 75 | [IPI-1070](https://linear.app/amo100/issue/IPI-1070) | Client screens | 🔵 Backlog | 0% | — | After row 74 |
| 76 | [IPI-1451](https://linear.app/amo100/issue/IPI-1451) | Main studio dashboard | 🟡 In Progress | 0% | — | Overlaps row 39 |

## 8. Faster AI answers

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 77 | [IPI-1566](https://linear.app/amo100/issue/IPI-1566) | Measure response time | 🔵 Backlog | 0% | — | After signed-in staging check |
| 78 | [IPI-1567](https://linear.app/amo100/issue/IPI-1567) | Shorter prompts | 🔵 Backlog | 0% | — | After row 77 |
| 79 | [IPI-1568](https://linear.app/amo100/issue/IPI-1568) | Reuse cached answers and reads | 🔵 Backlog | 0% | — | After row 78 |
| 80 | [IPI-1569](https://linear.app/amo100/issue/IPI-1569) | Certify speed gains | 🔵 Backlog | 0% | — | After row 79 |

## 9. Marketing assistants

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 81 | [IPI-1601](https://linear.app/amo100/issue/IPI-1601) | Check marketing templates | 🔵 Backlog | 0% | — | After row 40 |
| 82 | [IPI-1602](https://linear.app/amo100/issue/IPI-1602) | Market research | 🔵 Backlog | 0% | — | After row 81 |
| 83 | [IPI-1603](https://linear.app/amo100/issue/IPI-1603) | Marketing Director, Brand Strategist | 🔵 Backlog | 0% | — | After row 82 |
| 84 | [IPI-1604](https://linear.app/amo100/issue/IPI-1604) | Campaign status updates | 🔵 Backlog | 0% | — | After row 83 |
| 85 | [IPI-1605](https://linear.app/amo100/issue/IPI-1605) | Content calendar | 🔵 Backlog | 0% | — | After row 83 |
| 86 | [IPI-1606](https://linear.app/amo100/issue/IPI-1606) | Publish approved content | 🔵 Backlog | 0% | — | After row 85 |
| 87 | [IPI-1607](https://linear.app/amo100/issue/IPI-1607) | Marketing analytics | 🔵 Backlog | 0% | — | After row 83 |
| 88 | [IPI-1608](https://linear.app/amo100/issue/IPI-1608) | Meeting briefings | 🔵 Backlog | 0% | — | After row 81 |
| 89 | [IPI-1609](https://linear.app/amo100/issue/IPI-1609) | Certify marketing | 🔵 Backlog | 0% | — | After rows 82 to 88 |

## 10. Optional AI providers and assistants

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 90 | [IPI-1557](https://linear.app/amo100/issue/IPI-1557) | NVIDIA model access | 🔴 In Progress | 0% | [#48](https://github.com/amoai-tech/ipix-open/pull/48) | Access refused; recheck |
| 91 | [IPI-1535](https://linear.app/amo100/issue/IPI-1535) | Optional NVIDIA models | 🟡 In Review | 0% | [#48](https://github.com/amoai-tech/ipix-open/pull/48) | After row 90 |
| 92 | [IPI-1558](https://linear.app/amo100/issue/IPI-1558) | Choose a model in OpenBot | 🔴 In Review | 0% | [#62](https://github.com/amoai-tech/ipix-open/pull/62), [#65](https://github.com/amoai-tech/ipix-open/pull/65), [#109](https://github.com/amoai-tech/ipix-open/pull/109) | Waits on OpenBot issue 4501 |
| 93 | [IPI-1507](https://linear.app/amo100/issue/IPI-1507) | Verify Gemini | 🔵 Todo | 0% | — | Run provider tests |
| 94 | [IPI-1577](https://linear.app/amo100/issue/IPI-1577) | Match OpenBot's Mastra setup | 🟡 In Review | 0% | [#125](https://github.com/amoai-tech/ipix-open/pull/125), [#131](https://github.com/amoai-tech/ipix-open/pull/131) | Recheck #131; #125 on hold |
| 95 | [IPI-1510](https://linear.app/amo100/issue/IPI-1510) | Research and media tools | 🔵 Todo | 0% | — | After row 14 |
| 96 | [IPI-1544](https://linear.app/amo100/issue/IPI-1544) | Shared native OpenBot features | 🔵 Todo | 0% | — | Before rows 97 to 99 |
| 97 | [IPI-1546](https://linear.app/amo100/issue/IPI-1546) | Bots as fashion coworkers | 🔵 Backlog | 0% | — | After row 96 |
| 98 | [IPI-1545](https://linear.app/amo100/issue/IPI-1545) | Routine briefings and alerts | 🔵 Backlog | 0% | — | After row 96 |
| 99 | [IPI-1547](https://linear.app/amo100/issue/IPI-1547) | OpenBot computers for research | 🔵 Backlog | 0% | — | After row 96 |
| 100 | [IPI-1561](https://linear.app/amo100/issue/IPI-1561) | Certify LangGraph | 🟡 In Review | 15% | [#102](https://github.com/amoai-tech/ipix-open/pull/102) | Accept |
| 101 | [IPI-1562](https://linear.app/amo100/issue/IPI-1562) | Brand and campaign Bots | 🔵 Backlog | 0% | — | After row 100 |
| 102 | [IPI-1563](https://linear.app/amo100/issue/IPI-1563) | Scheduled intelligence | 🔵 Backlog | 0% | — | After row 101 |

## 11. Later

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 103 | [IPI-1525](https://linear.app/amo100/issue/IPI-1525) | Publishing records | 🔵 Backlog | 0% | — | After row 67 |
| 104 | [IPI-338](https://linear.app/amo100/issue/IPI-338) | Preview before publishing | 🔵 Backlog | 0% | — | After row 63 |
| 105 | [IPI-195](https://linear.app/amo100/issue/IPI-195) | Publish through Postiz | 🔵 Backlog | 0% | — | After row 104 |
| 106 | [IPI-1526](https://linear.app/amo100/issue/IPI-1526) | Asset and campaign results | 🔵 Backlog | 0% | — | After row 67 |
| 107 | [IPI-1073](https://linear.app/amo100/issue/IPI-1073) | Analytics workspace | 🔵 Backlog | 0% | — | Later |
| 108 | [IPI-1096](https://linear.app/amo100/issue/IPI-1096) | Booking deposit | 🔵 Backlog | 0% | — | Later |
| 109 | [IPI-1524](https://linear.app/amo100/issue/IPI-1524) | Link media to products | 🔵 Backlog | 0% | — | Later |
| 110 | [IPI-1528](https://linear.app/amo100/issue/IPI-1528) | Image rules per channel | 🔵 Backlog | 0% | — | Later |
| 111 | [IPI-1527](https://linear.app/amo100/issue/IPI-1527) | Brand research evidence | 🔵 Backlog | 0% | — | Later |
| 112 | [IPI-1240](https://linear.app/amo100/issue/IPI-1240) | Wider assistant knowledge | 🔵 Backlog | 0% | — | Later |
| 113 | [IPI-1396](https://linear.app/amo100/issue/IPI-1396) | Model contest dashboard | 🔵 Backlog | 0% | — | Later |
| 114 | [IPI-994](https://linear.app/amo100/issue/IPI-994) | Reusable workflow base | 🔵 Backlog | 0% | — | Later |
| 115 | [IPI-1003](https://linear.app/amo100/issue/IPI-1003) | Measure one workflow | 🔵 Backlog | 0% | — | After row 114 |
| 116 | [IPI-997](https://linear.app/amo100/issue/IPI-997) | Run slow steps in parallel | 🔵 Backlog | 0% | — | After row 114 |
| 117 | [IPI-1001](https://linear.app/amo100/issue/IPI-1001) | One configurable workflow | 🔵 Backlog | 0% | — | After row 115 |
| 118 | [IPI-780](https://linear.app/amo100/issue/IPI-780) | Mastra data retention | 🔵 Backlog | 0% | — | Before first customer |

## 12. Done in Linear

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 119 | [IPI-1505](https://linear.app/amo100/issue/IPI-1505) | Two QA companies | 🟡 Done | 15% | [#16](https://github.com/amoai-tech/ipix-open/pull/16) | Used in live checks 27 Dec |
| 120 | [IPI-1506](https://linear.app/amo100/issue/IPI-1506) | Database migration ownership | 🟡 Done | 0% | [#34](https://github.com/amoai-tech/ipix-open/pull/34) | Link proof |
| 121 | [IPI-1512](https://linear.app/amo100/issue/IPI-1512) | Old tables to keep | 🟡 Done | 0% | [#33](https://github.com/amoai-tech/ipix-open/pull/33) | Link proof |
| 122 | [IPI-1513](https://linear.app/amo100/issue/IPI-1513) | Core brand and shoot database | 🟡 Done | 15% | [#42](https://github.com/amoai-tech/ipix-open/pull/42) | Link proof |
| 123 | [IPI-1516](https://linear.app/amo100/issue/IPI-1516) | Companies, members, brands | 🟡 Done | 15% | [#40](https://github.com/amoai-tech/ipix-open/pull/40) | Link proof |
| 124 | [IPI-882](https://linear.app/amo100/issue/IPI-882) | Payment scope decision | 🟡 Done | 0% | — | Link proof |
| 125 | [IPI-1555](https://linear.app/amo100/issue/IPI-1555) | Upstream-only CI check | 🟡 Done | 70% | [#81](https://github.com/amoai-tech/ipix-open/pull/81) | Main CI passed |
| 126 | [IPI-1539](https://linear.app/amo100/issue/IPI-1539) | Local code map | 🟡 Done | 15% | [#52](https://github.com/amoai-tech/ipix-open/pull/52) | Link proof |

## 13. Old OpenBot releases

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 127 | [IPI-1530](https://linear.app/amo100/issue/IPI-1530) | v1.2.12 in GitHub | ⚪ Canceled | — | [#43](https://github.com/amoai-tech/ipix-open/pull/43) | Replaced by row 27 |
| 128 | [IPI-1531](https://linear.app/amo100/issue/IPI-1531) | v1.2.12 on Railway | ⚪ Canceled | — | — | Replaced by row 27 |
| 129 | [IPI-1537](https://linear.app/amo100/issue/IPI-1537) | v1.2.14 | ⚪ Canceled | — | [#49](https://github.com/amoai-tech/ipix-open/pull/49) | Replaced by row 27 |
| 130 | [IPI-1540](https://linear.app/amo100/issue/IPI-1540) | v1.2.22 | ⚪ Canceled | — | [#53](https://github.com/amoai-tech/ipix-open/pull/53) | Replaced by row 27 |
| 131 | [IPI-1549](https://linear.app/amo100/issue/IPI-1549) | v1.2.25 | ⚪ Canceled | — | [#59](https://github.com/amoai-tech/ipix-open/pull/59) | Replaced by row 27 |
| 132 | [IPI-1554](https://linear.app/amo100/issue/IPI-1554) | v1.3.1, current version | 🟡 In Review | — | [#68](https://github.com/amoai-tech/ipix-open/pull/68) | Close after row 27 |
| 133 | [IPI-1560](https://linear.app/amo100/issue/IPI-1560) | v1.3.3 | ⚪ Canceled | — | — | Replaced by row 27 |

## 14. Developer tooling

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 134 | [IPI-1498](https://linear.app/amo100/issue/IPI-1498) | Adapted developer skills | 🟡 In Review | — | [#1](https://github.com/amoai-tech/ipix-open/pull/1) | Accept and close |
| 135 | [IPI-1570](https://linear.app/amo100/issue/IPI-1570) | Simpler skills | 🟡 In Review | — | [#115](https://github.com/amoai-tech/ipix-open/pull/115) | Accept and close |
| 136 | [IPI-1571](https://linear.app/amo100/issue/IPI-1571) | Read-only specialists | 🟡 In Review | — | [#117](https://github.com/amoai-tech/ipix-open/pull/117), [#118](https://github.com/amoai-tech/ipix-open/pull/118), [#153](https://github.com/amoai-tech/ipix-open/pull/153) | Certify automatic hand-off |
| 137 | [IPI-1575](https://linear.app/amo100/issue/IPI-1575) | Railway guidance | 🟡 In Review | — | [#120](https://github.com/amoai-tech/ipix-open/pull/120) | Review #120 |
| 138 | [IPI-1610](https://linear.app/amo100/issue/IPI-1610) | NVIDIA specialist | 🟡 In Review | — | [#166](https://github.com/amoai-tech/ipix-open/pull/166) | Accept and close |

## 15. Parent epics

| Order | Task | Short description | Status | % | PR | Proof / next gate |
| --: | -- | -- | -- | --: | -- | -- |
| 139 | [IPI-1511](https://linear.app/amo100/issue/IPI-1511) | New Supabase database | 🟡 In Review | — | [#31](https://github.com/amoai-tech/ipix-open/pull/31) | Rows 15, 16, 18 to 21 |
| 140 | [IPI-1536](https://linear.app/amo100/issue/IPI-1536) | Supabase progress tracker | 🟡 In Progress | — | — | Overlaps this tracker; close? |
| 141 | [IPI-1548](https://linear.app/amo100/issue/IPI-1548) | OpenBot and Mastra upgrades | 🟡 In Review | — | [#59](https://github.com/amoai-tech/ipix-open/pull/59), [#68](https://github.com/amoai-tech/ipix-open/pull/68) | Rows 24 to 28 |
| 142 | [IPI-1553](https://linear.app/amo100/issue/IPI-1553) | AI agent platform | 🟡 In Review | — | [#60](https://github.com/amoai-tech/ipix-open/pull/60) | Rows 29 to 40 |
| 143 | [IPI-1580](https://linear.app/amo100/issue/IPI-1580) | 14 dashboard pages | 🟡 In Review | — | [#137](https://github.com/amoai-tech/ipix-open/pull/137), [#147](https://github.com/amoai-tech/ipix-open/pull/147), [#159](https://github.com/amoai-tech/ipix-open/pull/159) | Rows 7, 39, 54 to 76 |
| 144 | [IPI-1581](https://linear.app/amo100/issue/IPI-1581) | Brand onboarding | 🔵 Backlog | — | [#140](https://github.com/amoai-tech/ipix-open/pull/140), [#157](https://github.com/amoai-tech/ipix-open/pull/157), [#158](https://github.com/amoai-tech/ipix-open/pull/158) | Rows 4 to 6, 41 to 46 |
| 145 | [IPI-1593](https://linear.app/amo100/issue/IPI-1593) | Studio booking | 🔵 Backlog | — | [#163](https://github.com/amoai-tech/ipix-open/pull/163) | Rows 3, 47 to 53 |
| 146 | [IPI-1425](https://linear.app/amo100/issue/IPI-1425) | Interactive AI in workspaces | 🟡 In Review | — | [#77](https://github.com/amoai-tech/ipix-open/pull/77) | Rows 54 to 58 |
| 147 | [IPI-1565](https://linear.app/amo100/issue/IPI-1565) | Faster AI answers | 🔵 Backlog | — | — | Rows 77 to 80 |
| 148 | [IPI-1600](https://linear.app/amo100/issue/IPI-1600) | Fashion marketing | 🔵 Backlog | — | — | Rows 81 to 89 |
| 149 | [IPI-1390](https://linear.app/amo100/issue/IPI-1390) | Production assistant | 🔵 Todo | — | — | Rows 90 to 102 |
| 150 | [IPI-993](https://linear.app/amo100/issue/IPI-993) | Mastra workflow platform | 🔵 Backlog | — | — | Rows 114 to 118 |

**Before the first customer:** separate staging database, two-company data test, restore rehearsal, your release approval.

## Decisions and limits

| Topic | Current position |
| -- | -- |
| Shoot approval in chat | OpenBot's approval record does not say which plan was approved, so a leftover approval could save a different plan ([#176](https://github.com/amoai-tech/ipix-open/pull/176)). The review page stays the only safe way to approve until row 1 is decided |
| Upgrade order | Mastra 1.91.0 merged on 31 Dec (row 25). OpenBot is next (row 27) |
| OpenBot v1.4.5 | LOCAL and CI: signed release verified, image builds, browser tests, database upgrade and restore pass on made-up data; merged in #179. NOT VERIFIED: sign-in, NVIDIA and approvals on staging. Details: [IPI-1592](https://linear.app/amo100/issue/IPI-1592) |
| Interactive pages | Deferred. Core screens are native, like Brands |
| Staging and production | Both use one Supabase project, accepted by the owner until launch |
| Production gate | All of these must pass before any customer rollout: signed deployed commit, private native Mastra in `agent-mastra/`, two-account sign-in and data separation (RLS), real streaming and Stop, approval of the exact plan revision, retry tied to the same person, save once and read back, restart and recovery, staging acceptance, and explicit release approval |
| AI provider and Planner gate | Must pass as well as the production gate: required CI, review and a conflict-free merge; exact model IDs and authorization; native defaults; trusted customer identity and two-brand isolation; a valid structured draft; streaming, Stop and recovery; the exact revision approved once; the exact Railway staging commit; and signed-in browser acceptance. No merge, deployment or paid AI calls without approval. Reuse existing PRs and OpenBot's own provider selection; do not add another gateway |
| Merging and releases | Each merge, deployment and production change needs the owner's approval |

## Native OpenBot implementation contract — verified Dec 21

On Dec 21 the latest published upstream was [v1.3.1](https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.1); on Dec 31 it is [v1.4.5](https://github.com/CopilotKit/OpenBot/releases/tag/v1.4.5), the target of row 27. iPix main has matched v1.4.5, upstream commit [59e0cf7](https://github.com/CopilotKit/OpenBot/commit/59e0cf7ec7142c917612fca52ab592ad85a42227), since #179 merged; staging and production still run older versions. Source alignment is not deployment proof. Use tag-pinned references below, not main-only features. The following is a cross-reference implementation checklist, not additional scored tasks.

| Phase / existing tasks | Native reuse and official reference | iPix destination / action | PASS evidence / stop condition |
|---|---|---|---|
| Core — IPI-1490/1491/1542 | [Signed releases and upstream integration](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/upstream-upgrades.md), [deployment](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/deployment.md) | package.json, .openbot-upstream.json, release-policy.json, existing Railway services; ADAPT deployment only | Verify signed manifest/image, exact deployed commit, migration compatibility and health; stop on mismatch. No new upgrade merely because main changed. |
| Core — IPI-1489/1543 | [Architecture](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/architecture.md), [configuration](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/configuration.md) | config/ipix/ tenant distribution; ADAPT native config, preserve upstream | Tenant package loads; no duplicate server or core fork without demonstrated gap. |
| Core — IPI-1504/1492 | [Configuration](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/configuration.md), [architecture](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/architecture.md) | Native team session and organization membership; ADAPT trusted Supabase business identity mapping, server checks and RLS | Two real users, two brands, cross-tenant denial; never personal edition or shared token as customer identity. |
| Core — IPI-1514/1552/1538 | [Mastra harness](https://github.com/CopilotKit/OpenBot/tree/v1.3.1/agent-mastra), [agent frameworks](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/agent-frameworks.md) | agent-mastra/src/mastra/index.ts and package.json; ADAPT existing native HTTP server and OpenBot remoteTransport; no registerCopilotKit route or duplicate runtime | Guidance once per run and continuation, streaming, Stop and replay; installed lockfile and authenticated integration proof. Main pins Core 1.89.0, CLI 1.43.0, bridge 2.1.1; verify actual installed/runtime versions before upgrades. |
| Core optional — IPI-1535/1557/1558/1507 | [Configuration](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/configuration.md), [agent frameworks](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/agent-frameworks.md) | agent-mastra/src/mastra/index.ts buildModel and SUPPORTED_PROVIDERS; shared/model-providers.json; ADAPT native gateway and personal AI keys where supported | Direct BOT_PROVIDER accepts only openai/anthropic in inspected main; do not set nvidia/gemini directly or expand allowlist blindly. Verify compatible route, exact model ID, access, structured output, user-bound routing and unchanged default. Optional provider failure must not block default pilot. |
| Core — IPI-1541/1493/1496 | [Bots](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/coworkers.md), [architecture](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/architecture.md) | ADAPT native Bot registry, Intelligence threads/realtime and existing Planner; custom fashion tools only | Chief of Staff delegates; reload/Stop/recovery works; no duplicate conversation store or run registry. |
| Core — IPI-1495/1551/1497 | [Approvals](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/approvals.md), [API and migrations](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/api-and-migrations.md) | ADAPT native approval UI/gateway; CUSTOM exact approved fashion revision, actor-bound idempotent Supabase save | Reject stale revision and cross-tenant replay; approved revision saves once; audit/read-back after restart. |
| MVP — IPI-1508/1509/1427/1428/1429 | [Architecture](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/architecture.md), [app guidelines](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/app-guidelines.md) | ADAPT native components/catalogue and workspace; CUSTOM brand/campaign/shoot/asset cards | Real data, responsive UI, server-authorized actions; no duplicate chat shell. |
| Advanced — IPI-1390/993/1001/1003 | [Routines](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/routines.md), [Learning](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/automatic-learning.md), [architecture](https://github.com/CopilotKit/OpenBot/blob/v1.3.1/docs/architecture.md) | ADAPT native routines, governed tools, Learning and audit; CUSTOM fashion workflow/evals only where necessary | Verify availability, licensing, actor authority and approval before enabling; no autonomous publishing/payment/deletion. |

Release-specific acceptance: v1.3.1 fixes restricted tool exposure, deleted-conversation pending tasks, approval list performance (migration 0323), and server Node security updates. Verify these against the signed running distribution, not just package.json. Reference [release notes](https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.1). Context7 returned current Mastra docs rather than 1.89.0; use installed types and pinned upstream source for implementation decisions. This is a targeted source/plan audit, not a complete code, CI or runtime certification. Keep existing evidence scores except independently verified corrections.

## Execution gates (parallel where independent)
| Gate | Existing owners | PASS evidence / stop condition |
|---|---|---|
| A Architecture and release | 1489,1490,1592,1491,1514,1550 | Approved ADR, signed image, exact deployed SHA, actual Bun/Mastra/AG-UI versions; stop on provenance or incompatible adapter. |
| B Identity and data | 1504,1492,1505,1532,1517,1529 | Actual migration history, grants/RLS, two genuine accounts; mismatched OpenBot A / business credential B denied even same brand; stop on any leakage. |
| C Private Planner | 1493,1542 | Existing compute reused; native agent entry point, Docker frozen build, private authenticated Railway endpoint, health and no public route. Verify managed Mastra before provisioning. |
| D Native AI and UI | 1538,1541,1494,1509,1508 | One Chief of Staff, Brand Knowledge, Production Assistant backed by one Planner; streaming, tools, guidance exactly once including continuation, Stop, missing data, responsive UI. |
| E Approval and recovery | 1551,1495,1496 | Actor/request-bound save replay (IPI-1551) before integrated save; exact approved revision, reject/stale/denied zero writes, retry once, revoked actor denied, refresh/restart readback, backup restore. |
| F Pilot | 1497 | Genuine staging customer journey, independent security review, approved production rollout, deployed SHA/health/logs and authenticated readback. |
| G Expansion | existing MVP/advanced tasks | Only after pilot; no autonomous publish/pay/delete. |

Execution sequence (not new Linear dependencies): reconcile architecture; parallelize PR #17 compute, PR #15 secure tools and IPI-1504 identity; integrate IPI-1494 authorized readers, IPI-1542 private staging, IPI-1541 native delegation, IPI-1508 native proposal UI, IPI-1551 actor/request-bound save replay proof before IPI-1495 exact approval/save, IPI-1509 Core dashboard slice and IPI-1496 recovery; IPI-1497 certifies the pilot. Independent fixture work may proceed earlier. Do not wait for documentation merges.

Example: Maaji six-look swimwear shoot under USD 5,000. Retrieve authorized references, flag missing coverage, draft shot list/budget, edit, approve exact revision, save once, refresh and read back. Fixture output is not customer proof. Use Shopify and Instagram requirements; test a second genuine QA actor, foreign-brand denial, reject/stale approval, lost-response retry and restart readback. Record each criterion separately; do not invent a measured success percentage.

## Reuse and implementation references
- IPI-1493: ADAPT native server structure from https://github.com/CopilotKit/OpenBot/tree/v1.2.22/agent-mastra (reference only; preserve upstream files). Destination `agent-mastra/src/mastra/ipix/` ([ADR 001](adr/001-migrate-ipix-into-openbot.md), corrected 2026-12-21; `services/ipix-planner/` is migration source and temporary rollback only). Reuse compute, no duplicate Planner. The [26 Dec owner decision](adr/001-migrate-ipix-into-openbot.md#owner-decision--26-dec-2026-conditional-option-a-target) makes the existing user-authorized Supabase MCP the conditional target for shoot drafting and pending proposals after Plan 20 gates pass; until then Mastra remains the Planner runtime baseline, and remains the private specialist runtime for complex workflows.
- IPI-1542: ADAPT MDE [SAN-1720](https://linear.app/amo100/issue/SAN-1720), [SAN-1820](https://linear.app/amo100/issue/SAN-1820) and https://github.com/amoai-tech/Open-mde ; https://docs.railway.com/guides/private-networking . Reuse private service, watch paths, CI, rollback; not MDE profile/ingress or rental agents.
- IPI-1514: ADAPT [SAN-1803](https://linear.app/amo100/issue/SAN-1803) and https://docs.renovatebot.com/ ; verify installed pins rather than force managed image upgrades.
- IPI-1496: ADAPT [SAN-1807](https://linear.app/amo100/issue/SAN-1807) only if durable runtime storage required; native platform state stays separate from Supabase business records.
- IPI-1538: REFERENCE https://github.com/ag-ui-protocol/ag-ui/blob/96caee88f5e441d4901d626b5d199a3e9de7c667/integrations/mastra/typescript/README.md ; verify native receiver, never duplicate guidance.
- IPI-1492/1495: REFERENCE https://supabase.com/docs/guides/database/postgres/row-level-security and https://docs.copilotkit.ai/mastra/human-in-the-loop/index ; use trusted actor and exact revision; no browser orgId authority.
- IPI-1509/1508: MODEL https://github.com/CopilotKit/OpenBot/tree/73e904cee35dc2b8fe6c3a24f1500d073848ba38/examples/business-intelligence ; verify signed runtime customization and installed catalog before building. No demo SQLite or second runtime.

## Public SaaS boundary
Private single-customer pilot first. Separate customer execution environments, credentials, platform databases and browser/files for private beta; shared Supabase only with verified tenant authorization. Public signup, provisioning, licensing, billing, quotas, offboarding and independent isolation certification remain future scope; reconcile existing tasks before proposing new ones. Kubernetes only after measured need.

## Maintenance
For each task record acceptance criterion, PASS/FAIL/BLOCKED/NOT VERIFIED, exact commit, CI URL, environment, test command/result and next action in Linear. Recalculate percentages only from explicit criteria; never close based on docs or CI alone. Use existing scripts and worktrees; verify commands from package scripts. Merge and production changes require approval.

Keep every task in the seven-column tables above and update its row; do not add comments or extra trackers. Update Linear first, then this page.
