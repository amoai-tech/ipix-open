# iPix business Supabase — Core declarative schema

This configuration is local development only. Native OpenBot PostgreSQL and Intelligence remain separate. The repository tracks five reviewed migrations, including the initial migrations from PRs #40 and #41. Hosted application is tracked by IPI-1532: all five were applied by December 24, 2026, and the 16 reference-media links imported, both checked read-only on the hosted project on December 24, 2026. The approval and checks are recorded on IPI-1532. No legacy migrations are marked applied. IPI-1532 owns the controlled hosted release.

## Run

Use Supabase CLI 3.8.0, Docker on the local Unix socket, Python 3.11+ and Linux. From the repository root:

```sh
bash scripts/ipix-supabase-local-smoke.sh
```

The smoke copies the tracked configuration and the exact reviewed migration inventory into an isolated scratch directory with a private HOME, creates a unique loopback-only Docker network, verifies actual container labels and bindings, checks all ten business tables and exact migration ledger, and stops only its own disposable stack. No hosted credentials are needed. Successful runs remove their disposable volumes, network and scratch directory; failures retain private diagnostic logs. The ledger is checked directly in the verified local PostgreSQL container, including a rollback-only negative regression. CLI 3.2.0 has local-by-default migration list (no --local flag). Local Auth redirects allow the app default port 3010; native login integration remains with IPI-1504/1492. Never use an unguarded `supabase db reset`: the installed 3.2.0 CLI recreated an empty test DB on wildcard bindings when reset was invoked without the custom network. Prefer fresh isolated starts. The identity package also runs actual GoTrue email/password signups and logins, PostgREST permission tests, effective ACL checks, local database lint/security advisors and generated-type parity. This is local identity proof, not native OpenBot browser authentication or hosted deployment proof.

The config is adapted from [PR #16 at fb935629](https://github.com/amoai-tech/ipix-open/blob/fb93562902946023ad116bd747b49ecb2ab7f04a/supabase/config.toml), not its 350-migration legacy QA replay. Coordinate the overlapping config path with IPI-1505 before merging that PR; preserve its existing local test harness and legacy fixture evidence. Keep the new ledger separate.

## Mandatory schema workflow (CLI 3.8.0)

- Desired database definitions live in `supabase/schemas/`. Keep pg-delta enabled. Do not change hosted or local schema through Studio, MCP SQL or psql. Read-only inspection and rollback-only tests in guarded disposable QA are permitted; data fixtures are not declarative schema.
- Edit schema SQL first. Generate via `supabase db schema declarative sync --no-apply --strict-coverage -f descriptive_name` in a clean unlinked development checkout. The CLI compares declarations against migration history, not against the running database. It does not need a stack stop. For intentional local application, use `--apply` only in the verified disposable environment. Do not run `db diff` as the declaration generator.
- Review generated changes before committing. Never edit deployed migration files. Extend the explicit migration checksum manifest in the smoke script when a new generated migration is approved; ledger comparison is derived from that inventory. All reviewed migration files are protected by SHA-256; the filename inventory is derived from the same checksum manifest. Strict uncached sync in private scratch must generate no extra migration. The existing local replay still proves the actual RLS/ACLs and generated public types.
- Use lowercase SQL keywords in hand-authored declarations, snake_case, schema-qualified identifiers, readable indentation, table comments and explicit constraints. The pinned formatter uses lowercase; preserve exact generated output, which may contain uppercase PostgreSQL expression keywords. Preserve existing UUID identifiers (including Auth foreign keys), composite link primary keys, private shoot schema, public RPC contract and existing names. Do not rename or retype live fields for cosmetic compliance.
- Keep DML and storage bucket rows in reviewed seed/data migrations, never in declarative SQL. For unsupported object kinds, follow the official guide: use `schemas/_custom/` for dependency declarations where supported and versioned exceptions for the actual changes. Managed Auth/Storage objects are not a general diff target; application-owned cross-schema triggers/policies have limited supported coverage. Parameter ACLs remain versioned migration exceptions. Preserve platform objects and explicitly document exceptions.
- Undeployed mistakes: correct declarations and regenerate in isolated local QA; do not reset a running shared fixture. Deployed mistakes: a reviewed forward migration or separately approved verified recovery, never rewrite history. All hosted changes require explicit IPI-1532 approval and preflight. Do not use --apply against a hosted project.

Run the existing smoke as above. On a workstation with exhausted Docker pools, optionally set `IPIX_SMOKE_SUBNET` to an unused private 10/8 subnet (/24 through /28); the helper checks current Docker networks and host routes before creating only its own loopback-bound network. Do not prune other projects.

Official workflow: https://supabase.com/docs/guides/local-development/declarative-database-schemas
Engine differences: https://supabase.com/docs/guides/local-development/diff-engines

## Migration ownership

IPI-1506 owns tooling. IPI-1513 coordinates one business migration writer per environment; IPI-1504 and IPI-1492 own the verified identity/actor contract; IPI-1516 and IPI-1517 are business DDL subtasks of IPI-1513 (identity/brand tables and shoot tables respectively), not competing authentication or migration owners. After the manifest and actor contract are approved, add reviewed declarative SQL under schemas and versioned migrations under migrations. Extend the existing smoke for actual package replay and RLS tests before adding domain DDL; never silently skip it on a nonempty schema. IPI-1516 adds exactly four business tables, no seed rows. Explicit grants and RLS in the same migration; API auto-exposure disabled locally. The shoot schema stays unexposed until its actual API contract is approved.

Use installed CLI help before running commands. [Declarative schemas](https://supabase.com/docs/guides/local-development/declarative-database-schemas) and [CLI v3 migration guide](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3): generate using reviewed `db schema declarative sync --no-apply --strict-coverage` where supported; validate unsupported objects and versioned exceptions. Never edit merged migrations or fabricate a legacy ledger. [API security](https://supabase.com/docs/guides/api/securing-your-api) and [RLS testing](https://supabase.com/docs/guides/database/postgres/testing-row-level-security) govern the first business packages. Hosted application requires separate target/ownership, dry-run, backup/recovery and explicit owner approval. No second deployment workflow.

See [business schema plan](../docs/ipix/database/03-Supabase-business-schema-plan.md).

## IPI-1516 identity contract

- One organization per user (legacy unique user_id plus composite membership PK); many brands and employees per organization. This is an MVP constraint, not a permanent product decision. Multi-org requires a trusted active-org resolver and a forward migration. Matches the candidate resolver in [PR #15](https://github.com/amoai-tech/ipix-open/pull/15). The owner explicitly accepted this MVP choice and the four live-only CHECK definitions in the merged manifest.
- Adapt the [pinned manifest](../docs/ipix/database/migration-manifest.md), [profile bootstrap](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/migrations/20260614000001_plt002_profiles_rls_and_trigger.sql), [single-membership migration](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/migrations/20260923173942_ipi1311_org_members_one_membership_per_user.sql), and [brand permission tests](https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/supabase/tests/security/ipi1314-brand-permission-matrix.sql). Legacy is provenance, never a runtime dependency.
- Signup/email-change trigger uses only Auth's email and ID. Anonymous/phone-only sign-in is disabled in the local config; accounts without email do not get a business profile. Once established, removing an email is rejected atomically instead of leaving stale data or deleting the profile. Email replacement synchronizes the existing profile. No client profile creation, role/identity changes or onboarding-status writes. The initial hosted release must confirm no preexisting Auth users (read-only target count was zero on December 7, 2026); otherwise prepare and review an idempotent profile backfill before applying.
- Organization creation requires the caller's existing profile; the AFTER INSERT trigger inserts the owner membership in the same transaction. A second organization rolls back on the unique membership constraint. Create via minimal-return insert (Supabase insert without chained select), then read through membership RLS. Do not use return=representation or .insert().select() for this first insert: SELECT runs before the AFTER INSERT owner trigger. The HTTP regression requires that representation is denied atomically, followed by successful minimal insert and readback. Owner cannot demote/delete the owner membership, change org ownership, change plan or grant another owner role; owner can edit/remove existing editor/viewer memberships, and nonowners can leave their own organization. Direct membership INSERT is intentionally denied: a user must consent before being enrolled. Reuse the native OpenBot invitation flow (app/src/components/organizations/invitations-page.tsx and app/src/routes/accept-invite.tsx) through a verified server-side business membership bridge; until then team enrollment is not available. Local editor/viewer fixtures are inserted only into the isolated test DB, not a production enrollment path. No global admin bypass.
- Organization owner is required (not nullable), brand creator deletion is restricted rather than cascading deletion of shared brand records, and brand ID/creator/org are immutable. Direct browser deletes of organizations/brands are deliberately deferred. Protected Brand DNA/approval fields remain unwriteable by authenticated users; server approval RPCs belong to IPI-1518. Native service_role is not a permitted business path; later narrowly governed grants need review. No embedding/index or Planner initialization until their consumers require them.
- The two caller-bound definer helpers are in the unexposed ipix_private schema. The permanent-user guard requires an explicit JSON boolean false claim and current nonanonymous email-bearing Auth account; restrictive RLS applies to all four tables. The membership helper additionally verifies profile and current membership. Trigger functions revoke direct EXECUTE. No user metadata authorization. [Anonymous Auth access control](https://supabase.com/docs/guides/auth/auth-anonymous/access-control). Reserved routing slugs are rejected by a separate CHECK, preserving the approved slug syntax constraint. Profile role is a professional classification, never tenant authorization.
- This initial empty-baseline migration was created by native CLI 3.2.0 migration new, then populated with the exact ordered declarative SQL (including explicit cross-schema Auth trigger and ACLs). The original smoke used byte-equivalence for the initial package. The new strict pg-delta guard compares the complete current schema against all reviewed migrations; the initial migration files are preserved by checksum. Generated database.types.ts is native CLI output normalized by tests/normalize_types.py: empty mapped types become equivalent Record<never, never> and the redundant empty composite-key union is removed. Regeneration uses the same transform, and must not be hand edited. Its Insert/Update shapes describe database columns, not authorization.
- Test two independent fresh starts using the command above; no reset or remote link. IPI-1505/1504/1492 still own native auth transport and QA integration. IPI-1532 owns separately approved hosted release; no hosted DDL or auto-merge.

## IPI-1517 local shoot candidate

The second independent migration adds six private shoot tables without changing the identity migration or replaying legacy history. Exact local schema/ledger comparison expects the approved migration inventory. The schema stays out of PostgREST's exposed schemas; all three API roles have no direct table access. RLS is enabled and denies by default; explicitly granted invoker RPCs call narrow, private SECURITY DEFINER routines with empty search paths. See https://supabase.com/docs/guides/database/functions and https://supabase.com/docs/guides/database/postgres/row-level-security.

Adapted sources at legacy commit 13bf2af385ebbe68a78c652daf5cffa3db95df24: 20260918000000_ipi1084_shoot_plan_approval.sql (stage/decide/operator read), 20260918000001_ipi1084_plan_approval_service_read.sql (bounded server proof), 20260918000002_ipi1084_decide_revoke_service_role.sql (ACL), 20260922090000_ipi1083_save_approved_shoot_once.sql (save), plus the merged catalog manifest and core/reference migrations. Stage requires trusted server identity plus current actor membership; consistent run lock prevents cross-brand reuse; decide/save require a current authenticated permanent user and session, and lock membership during writes. Reauthorize before replaying a saved shoot. New saves require latest exact approved hash; rejected or malformed data cannot create a shoot. Composite FKs enforce same-brand approval and same-shoot links; immutable identity triggers protect approval revisions, saved shoot and reference key.

Candidate read contracts: get_saved_shoot returns the saved six-table slice only (not legacy get_shoot_detail); list_shoot_references returns a bounded text-only reference catalog (no media or fabricated preview). The original shoot migration ships no seed. IPI-1534 adds a separate 49-row text-only reference data migration; brand/shoot fixtures remain synthetic and local. Native Planner/actor transport, consumer acceptance, session-revocation semantics across the native runtime, full concurrent stage/edit certification, production seed rights, hosted backup and release all remain separate required gates. These local SQL/API tests do not establish OpenBot browser approval or production deployment. Human JWT decide/save uses real local Auth in the HTTP phase; stage/proof are tested under the actual local DB service role, not via an external MCP transport.

Run the existing guarded smoke twice. It verifies the original 86 identity requests after the quality regression additions, private ACLs and rollback-only SQL scenarios, then 24 real shoot Auth/REST requests with concurrent save/replay, denial, rejection, invalid child rollback and exact 24-shot readback. Database lint/advisors, schema/migration parity, ledger and public generated types must pass. Private shoot tables are intentionally omitted from client generated types; public invoker RPC signatures are generated. The approved combined package must pass independent review and IPI-1532 release gates before hosted application.

Review hardening: every user-bound shoot RPC requires an existing, unexpired session belonging to the verified subject. The private helper is not independently executable by API roles; missing/malformed session claims fail closed. The real local logout regression reuses the original signed access token and requires denial for both reads and decision/save. Reference reads also require a current session. The shoot_id-leading links index supports the saved-shoot readback. This does not change the previously merged identity-table session policy or claim native session-revocation proof.


## IPI-1594 booking ledger

`booking` holds the shared reservation ledger; `talent` keeps only model profiles and consent. Both are private: no API role has any access, and IPI-1595 adds the reviewed functions that will.

- `booking.groups` is one booking job. `shoot_id` links it to one shoot, or is null for a standalone booking. The link never changes. The shoot must be approved when the link is made; its approval may be cancelled later, so a link is not proof of current approval.
- The forward migration moves the nine tables and renames `shoot_id` to `booking_group_id`, so rows, exclusion constraints and the remaining indexes are kept, not rebuilt. It drops `requirements_shoot_idx` and `requests_shoot_idx`; each table's primary key and the group's unique `shoot_id` cover those lookups. An existing shoot's group has the shoot's id. The migration was written by hand because a declarative diff cannot express a move; strict pg-delta parity in the smoke proves it matches `schemas/`.
- Every new reservation needs a `decision` event with payload `{"decision":"approved"}` for its exact revision. Any other decision permanently blocks new reservations and confirmations on that revision; it does not release existing ones, so the function that records it must. The function that writes the event must check who the actor is. The earlier `talent` tables did not require a decision, so a migrated reservation is not proof of approval; the hosted tables were empty on 30 December 2026.
- An expired hold cannot be confirmed, and still blocks its resource until it is moved to `expired`. A live hold can be released but not expired. Reservation rows are never deleted.
- The Supabase CLI runs a migration file without a transaction, so this one has its own `begin;` and `commit;`. Without them `set local` timeouts do nothing and a failure leaves the move half done.
- The smoke rehearses the upgrade from a populated `talent` foundation in a rolled-back transaction.

## IPI-1595 booking commands

Public functions are the only way in. Bookings: `submit_booking_request`, `decide_booking_request`, `record_booking_response` and `get_booking_request`. Studios: `save_booking_space`, `block_booking_space`, `unblock_booking_space`, `list_booking_spaces` and `find_booking_spaces`. Undecided requests: `list_pending_booking_requests`. The tables stay private. IPI-1532 releases each migration to the hosted project.

- One `space` per request for now. People answer `UNSUPPORTED_RESOURCE` until a consent check exists, equipment until quantities do.
- The actor and organization come from the session. Owners and editors write, any member reads. An app's token (`client_id`) reads and never writes, so a Bot can draft or show a booking but cannot send, approve or answer one. As with shoots, the person who sent a request may approve it.
- Approval names the exact revision and `proposalHash`, and holds the space in the same transaction or records nothing. The hash covers times, buffers, price and space. A hold lasts 48 hours, or until the price or the start if sooner.
- Editing adds a revision. The caller names the one they edited (`p_expected_revision`), and an edit of an older one is `SUPERSEDED_REVISION`. Only the newest can be approved. A request that is held or confirmed must be rejected, declined or expired first. Rejecting an approved request cancels it and releases the space.
- Availability is checked when sending and again under lock when approving. The whole span, buffers included, needs fresh trusted hours; dated exceptions override weekly hours, and anything busy or unknown blocks. Any function that later writes availability must lock the `booking.resources` row `for no key update` first.
- The same person, key and arguments return the saved answer after the role is checked again; a changed argument is `IDEMPOTENCY_CONFLICT`. Refusals are not saved, so they can be retried with the same key. Retry the whole call on SQLSTATE `40001` or `40P01` only.
- Times without an offset are read as UTC; callers must send one.
- `save_booking_space` adds a studio, or with an id replaces its name, time zone and all weekly hours. An edit names the `revision` it was made from (`p_expected_revision`); an older one is `SUPERSEDED_REVISION`, so two people never overwrite each other unseen. Two studios in one organization cannot share a name, so a repeated add answers `NAME_TAKEN` with the existing id; a rename that collides answers `NAME_TAKEN` without one. Hours count for 180 days, then the studio reads as closed until someone saves them again. New hours never change existing bookings; the answer lists the ones they no longer cover in `outsideHours`.
- `block_booking_space` closes a studio for a while and refuses with `ACTIVE_RESERVATION` over a held or confirmed booking. It expires old holds first, so it waits for a confirmation in progress. `unblock_booking_space` only undoes what a person closed, and any owner or editor may undo a colleague's closure; anything else is listed with `removable: false` and has to change at its source.
- `list_booking_spaces` shows any member, or their app, the hours in force, closed dates and booked times. Closures and bookings cover `p_from` to `p_to`: 90 days from now by default, 366 at most, and the answer repeats the window. `hoursValidUntil` in the past means the hours ran out. A studio with no hours is not bookable.
- `find_booking_spaces` answers whether each studio is free on one date between two times by its own clock, and gives those times as instants. It holds nothing; approval checks again.

## Declarative quality follow-up (IPI-1513)

The new CLI-generated forward migration adds ten table comments and consolidates two permissive membership DELETE policies using the same OR semantics. It changes no table/column types, RPC signatures or API grants. Existing restrictive permanent-user policy remains. The quality migration is local/review-only until separately authorized for production. Prior deployed SQL and existing tenant protections remain unchanged. Tests cover both legitimate owner removal and member departure plus peer/foreign removal denial, private RPC scope and presence of comments on all ten business tables and exact existing constraint-backed indexes. Unused-index INFO on a new empty database and six private-table RLS-without-policy notices are expected; do not weaken security to remove them. Platform event-trigger warnings and deprecated Auth settings are separate reviewed follow-ups.


### Deliberate foreign-key index advisory exceptions

Retain the two informational `unindexed_foreign_keys` findings rather than add duplicate write overhead:

- `shoots_approval_brand_fkey`: `shoots_approval_id_key` uniquely indexes approval_id, so an approval lookup can return at most one candidate row before checking brand_id.
- `links_shot_same_shoot`: `shot_deliverable_links_pkey` starts with shot_id; the existing links_shoot_idx also indexes shoot_id. The planner can use those existing indexes and filter or combine them. The FK still enforces the same-shoot relationship.

The complete composite FK constraints, existing indexes and RPC behavior remain unchanged. Reassess using EXPLAIN (ANALYZE, BUFFERS) on representative staging data if link fan-out or FK maintenance becomes costly. Do not globally suppress advisors or add indexes solely to remove INFO. See https://www.postgresql.org/docs/17/indexes-multicolumn.html.


## Reference catalog (IPI-1534)

The versioned data-only migration imports the 49 reviewed legacy text reference rows using stable reference keys and destination-generated UUIDs. No schema, grants, media, legacy identifiers or customer rows change. Existing different content or unexpected keys cause an atomic failure instead of overwriting. See docs/ipix/database/sample-data-manifest.md. Local replay tests prove repeat safety, conflict rollback, authorized catalog reads and independent two-tenant 24-shot save/readback using real local Auth. Production release requires IPI-1532 approval and recovery proof; native OpenBot actor and real human acceptance remain separate.

## IPI-1520 shared reference-media package

The additive migration creates one private `shoot.shot_type_reference_media`
table. A reference links to an exact authenticated Cloudinary image version;
the original text-only catalog and approval APIs are unchanged. A separate
`list_shoot_reference_media()` invoker RPC checks the same current session and
membership boundary as the text catalog. It returns locators, not delivery URLs
or permission to sign them. The table has RLS enabled, no direct API-role table
grants, and no public delivery mode. The migration explicitly revokes grants
from every API role before granting only the authenticated reader, including
when hosted default ACLs differ. The guarded smoke tests this with permissive
defaults inside a rollback-only local transaction.

The public repository contains synthetic test metadata only. The actual
16-image import manifest and rendered SQL must remain private in the controlled
IPI-1532 release artifacts. Render offline with
`python3 -I scripts/ipix-reference-media-import.py PRIVATE_JSON > PRIVATE_SQL`;
inspect and checksum the output (base64 is transport encoding, not encryption).
The generated script uses psql variables and fixed SQL; it must be executed
with `psql -X -v ON_ERROR_STOP=1 --single-transaction -f PRIVATE_SQL` through
the approved private release connection, not a generic SQL editor. Verify exact asset versions and documented
reuse rights, then execute only after the reviewed schema migration and explicit
release authorization. The renderer resolves stable reference keys to destination
UUIDs, rejects unknown or conflicting links and preserves an identical retry.
Do not include real asset locators in Git or use the import as a browser API.
Cloudinary media delivery/signing and native Planner/gallery integration remain
separate acceptance gates; metadata existence is not proof of a visible image.
