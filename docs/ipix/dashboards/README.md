# Dashboard plans

Shared foundation: [15-dashboards.md](../15-dashboards.md). Its [shared architecture (section 1A)](../15-dashboards.md#shared-architecture) is a direction that is not yet approved; read it for: native workspace and chat, design to reuse for each plan. Individual plans are proposed and inherit its security, reuse and delivery gates. Numbering is navigation, not delivery priority.

| Document | Phase | Existing ownership |
| --- | --- | --- |
| [01 — Overview](01-overview.md) | Core | [IPI-1509](https://linear.app/amo100/issue/IPI-1509), [IPI-1451](https://linear.app/amo100/issue/IPI-1451) |
| [02 — Brands](02-brands.md) | Core | [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1516](https://linear.app/amo100/issue/IPI-1516) |
| [03 — Brand Intelligence](03-brand-intelligence.md) | MVP | [IPI-1518](https://linear.app/amo100/issue/IPI-1518), [IPI-1354](https://linear.app/amo100/issue/IPI-1354); Advanced research only: [IPI-1527](https://linear.app/amo100/issue/IPI-1527) |
| [04 — Shoots](04-shoots.md) | Core | [IPI-1517](https://linear.app/amo100/issue/IPI-1517), [IPI-1172](https://linear.app/amo100/issue/IPI-1172) |
| [05 — Production Planner](05-production-planner.md) | Core | [IPI-1493](https://linear.app/amo100/issue/IPI-1493), [IPI-1494](https://linear.app/amo100/issue/IPI-1494), [IPI-1495](https://linear.app/amo100/issue/IPI-1495), [IPI-1454](https://linear.app/amo100/issue/IPI-1454) |
| [06 — Assets](06-assets.md) | MVP | [IPI-1520](https://linear.app/amo100/issue/IPI-1520), [IPI-1069](https://linear.app/amo100/issue/IPI-1069), [IPI-1392](https://linear.app/amo100/issue/IPI-1392) |
| [07 — Campaigns](07-campaigns.md) | MVP | [IPI-1521](https://linear.app/amo100/issue/IPI-1521), [IPI-42](https://linear.app/amo100/issue/IPI-42), [IPI-158](https://linear.app/amo100/issue/IPI-158) |
| [08 — Completed Shoots](08-completed-shoots.md) | MVP | [IPI-1360](https://linear.app/amo100/issue/IPI-1360), [IPI-1120](https://linear.app/amo100/issue/IPI-1120) |
| [09 — Talent](09-talent.md) | MVP | [IPI-1522](https://linear.app/amo100/issue/IPI-1522), [IPI-1071](https://linear.app/amo100/issue/IPI-1071) |
| [10 — CRM](10-crm.md) | MVP | [IPI-1523](https://linear.app/amo100/issue/IPI-1523), [IPI-1070](https://linear.app/amo100/issue/IPI-1070) |
| [11 — Publishing](11-publishing.md) | Advanced | [IPI-1525](https://linear.app/amo100/issue/IPI-1525), [IPI-195](https://linear.app/amo100/issue/IPI-195), [IPI-338](https://linear.app/amo100/issue/IPI-338) |
| [12 — Commerce](12-commerce.md) | Advanced | [IPI-1524](https://linear.app/amo100/issue/IPI-1524) |
| [13 — Analytics](13-analytics.md) | Advanced | [IPI-1526](https://linear.app/amo100/issue/IPI-1526), [IPI-1073](https://linear.app/amo100/issue/IPI-1073) |
| [14 — Settings](14-settings.md) | Core | [IPI-1504](https://linear.app/amo100/issue/IPI-1504), [IPI-1492](https://linear.app/amo100/issue/IPI-1492) |

Core pilot: Overview, Brands, Shoots, Planner and native Settings. MVP and Advanced remain gated. No new dashboard epic or schema changes are authorized; separately justified upgrade tasks follow the foundation.

## Status, 31 Dec 2026

| Dashboard | Built so far |
| --- | --- |
| 01 Overview | Page prototype ([#138](https://github.com/amoai-tech/ipix-open/pull/138), draft) |
| 02 Brands | Native screen, merged ([#147](https://github.com/amoai-tech/ipix-open/pull/147)) and in the staging build. Design approved; two-company check still to do. Replaces the closed page prototype ([#141](https://github.com/amoai-tech/ipix-open/pull/141)) |
| 14 Settings | OpenBot's own screens |
| 03–13 | No dashboard screen |
| Booking | No screen yet ([plan](../15-dashboards.md#booking-screens-ipi-1597)) |

Native screens can now ship through the reviewed file list ([native screens](../native-screens.md)). Upgrade to OpenBot v1.4.5 ([IPI-1592](https://linear.app/amo100/issue/IPI-1592)) before adding the next one.

For the release-specific native reuse matrix, examples and security gates, see [Native release reuse](../15-dashboards.md#native-release-reuse--target-v145-not-deployed-proof). Permanent business screens remain deterministic; native chat, approvals, tasks and routines are reused rather than duplicated.

## Shared execution playbook

Read [00 — Delivery and reuse playbook](00-delivery-playbook.md) before implementing any numbered plan. It consolidates roadmap, reusable components, page patterns, agent/context contracts and acceptance gates in one place. The master foundation provides dashboard guidance subordinate to ADR 001 and engineering rules; Linear remains execution authority.
