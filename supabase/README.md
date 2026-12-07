# iPix business Supabase — local foundation

This configuration is local development only. Native OpenBot PostgreSQL and Intelligence remain separate. The new hosted business project is not linked or modified by this PR. No legacy migrations are marked applied.

## Run

Use Supabase CLI 3.2.0, Docker on the local Unix socket, Python 3.11+ and Linux. From the repository root:

```sh
bash scripts/ipix-supabase-local-smoke.sh
```

The smoke copies only the tracked configuration into an isolated scratch directory with a private HOME, creates a unique loopback-only Docker network, verifies actual container labels and bindings, checks the empty business schema and migration ledger, and stops only its own disposable stack. No hosted credentials are needed. Successful runs remove their disposable volumes, network and scratch directory; failures retain private diagnostic logs. The ledger is checked directly in the verified local PostgreSQL container, including a rollback-only negative regression. CLI 3.2.0 has local-by-default migration list (no --local flag). Local Auth redirects allow the app default port 3010; native login integration remains with IPI-1504/1492. Never use an unguarded `supabase db reset`: the installed 3.2.0 CLI recreated an empty test DB on wildcard bindings when reset was invoked without the custom network. Prefer fresh isolated starts. Do not use this tooling-only empty-ledger check as evidence of business RLS or native login.

The config is adapted from [PR #16 at fb935629](https://github.com/amoai-tech/ipix-open/blob/fb93562902946023ad116bd747b49ecb2ab7f04a/supabase/config.toml), not its 350-migration legacy QA replay. Coordinate the overlapping config path with IPI-1505 before merging that PR; preserve its existing local test harness and legacy fixture evidence. Keep the new ledger separate.

## Migration ownership

IPI-1506 owns tooling. IPI-1513 coordinates one business migration writer per environment; IPI-1504 and IPI-1492 own the verified identity/actor contract; IPI-1516 and IPI-1517 are business DDL subtasks of IPI-1513 (identity/brand tables and shoot tables respectively), not competing authentication or migration owners. After the manifest and actor contract are approved, add reviewed declarative SQL under schemas and versioned migrations under migrations. Extend the existing smoke for actual package replay and RLS tests before adding domain DDL; never silently skip it on a nonempty schema. No seed data or business schema in this PR. Explicit grants and RLS in the same migration; API auto-exposure disabled locally. The shoot schema stays unexposed until its actual API contract is approved.

Use installed CLI help before running commands. [Declarative schemas](https://supabase.com/docs/guides/local-development/declarative-database-schemas) and [CLI v3 migration guide](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3): generate using reviewed `db schema declarative sync --no-apply --strict-coverage` where supported; validate unsupported objects and versioned exceptions. Never edit merged migrations or fabricate a legacy ledger. [API security](https://supabase.com/docs/guides/api/securing-your-api) and [RLS testing](https://supabase.com/docs/guides/database/postgres/testing-row-level-security) govern the first business packages. Hosted application requires separate target/ownership, dry-run, backup/recovery and explicit owner approval. No second deployment workflow.

See [business schema plan](../docs/ipix/supa/03-Supabase-business-schema-plan.md).
