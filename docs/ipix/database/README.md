# iPix database documentation

This directory consolidates business schema planning and historical migration evidence. It is not a database runtime or a migration input.

| Source | Responsibility |
| --- | --- |
| [Business schema plan](03-Supabase-business-schema-plan.md) | Domain scope and historical decisions |
| [Legacy table matrix](legacy-table-matrix.md) | Proposed keep, adapt, defer and exclude decision per legacy table |
| [Migration manifest](migration-manifest.md) and [catalog snapshot](migration-manifest.json) | Legacy provenance; never replay the legacy ledger |
| [Object map](object-map.json) | Historical dependencies and adaptation evidence |
| [Sample data manifest](sample-data-manifest.md) | Reviewed reference import scope |
| [Supabase implementation](../../../supabase/README.md) | Declarative SQL, immutable migration history, generated types and tests |
| [Integration plan](../11-openbot-postgres-supabase-mastra-plan.md) | Current identity, agent access, native PostgreSQL and release gates |

OpenBot PostgreSQL owns platform state; Supabase owns business identity and records. Cloudinary owns media. Native LangGraph and private Mastra reuse authorized tools through OpenBot; transport authentication is not user authorization. Do not duplicate platform tables or expose administrator SQL to Bots.

Follow the existing pinned CLI workflow: edit declarations, generate and review migrations, replay in isolated local QA, compare hosted ledger read-only, obtain explicit approval before hosted application. See [official declarative schemas](https://supabase.com/docs/guides/local-development/declarative-database-schemas), [database testing](https://supabase.com/docs/guides/database/testing) and [production security](https://supabase.com/docs/guides/security/production-checklist).

IPI-1489 owns documentation; IPI-1532 owns hosted migrations; IPI-1504/1505 own identity and QA accounts; IPI-1492/1494/1495 own security, tools and exact approved saves. IPI-1552/1561 own engine verification. No runtime acceptance is implied by this documentation.
