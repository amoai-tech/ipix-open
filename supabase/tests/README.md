## Actual issuer compatibility checkpoint — December 7, 2026

Local Auth image `supabase/gotrue:v2.198.0`, pinned CLI 3.2.0. The real Chromium QA flow passed dynamic registration, actor A login/consent/PKCE callback, token exchange and refresh. A refresh request naming a different resource returned HTTP 200 and issued an access token instead of the required HTTP 400 invalid_target; actor B subsequently timed out on the consent screen. Full signed OAuth certification FAIL. No raw tokens or callback parameters recorded. Upstream https://github.com/supabase/auth/pull/2894 is open/unmerged, and the latest release at inspection was v2.199.0 without that fix. https://github.com/supabase/auth/issues/2610 documents the resource binding gap. Do not remove resource-audience checks, accept generic first-party JWTs, or enable hosted OAuth. Use a supported verified issuer and native OpenBot host-token/embedded identity path under IPI-1490/1504, then rerun both users, refresh denial and direct REST/RPC restrictions. No production migration or OAuth configuration changes in this PR.

## Current canonical QA boundary — December 7

PR #16 supplies the two genuine synthetic customers on the native first-party QA fixture at 127.0.0.1:56521 (PostgreSQL 56522); external OAuth remains disabled there. The signed-OAuth compatibility experiment uses the separate 56421/56422 stack described below. Use the correct local fixture for the test you are running, never a hosted target, and never enable OAuth on the native or hosted fixtures. Only brand tools plus whoami are registered; campaigns, legacy bookings and assets are intentionally unavailable. No database policy or resource audience change is implied. Native OpenBot authentication and signed OAuth integration remain blocked until IPI-1490/1504 and exact resource support are proven.

# iPix custom MCP — disposable RLS regression

This test models candidate OAuth restrictions in PostgreSQL, not a release migration.
Run it only against the existing synthetic `ipixqa356` stack. Never point it at a
hosted database or use customer records. It refuses a database without the exact
synthetic user count, two expected actors, and empty campaign/asset/legacy-shoot
tables. The transaction rolls back all fixture data and temporary policies, even
if psql exits after an assertion failure.

From the repo root:

```sh
docker exec -i supabase_db_ipixqa356 psql -U postgres -d postgres -X -v ON_ERROR_STOP=1 -P pager=off < supabase/tests/mcp-rls-qa.sql
```

Expect fourteen PASS notices and ROLLBACK. Verify fixture tables are empty and no
policies named `ipix_qa_oauth_*` remain. Each actor gets a synthetic campaign,
legacy shoot booking, and asset; existing brands establish the organization.
Both actors exercise first-party, approved-client, unapproved-client, and
wrong-resource claims, including string and array audiences and malformed arrays. Tests compare expected visible rows, deny sampled writes
for OAuth clients and preserve an existing first-party asset update.

## Reference and boundaries

- ADAPT: https://supabase.com/docs/guides/auth/oauth-server/token-security —
  client-aware RLS and documented SQL claim testing. Apply to
  `mcp-rls-qa.sql`; no signed tokens are minted or verified.
- ADAPT: https://www.postgresql.org/docs/17/sql-createpolicy.html —
  restrictive policies combine with existing permissive policies. Do not add an
  extra permissive policy that broadens access. All candidate policies roll back.
- COPY: https://github.com/denoland/setup-deno/blob/22d081ff2d3a40755e97629de92e3bcbfa7cf2ed/action.yml —
  pinned official Deno installer in `.github/workflows/ci.yml`, Deno 2.9.8,
  existing frozen check and offline MCP contract. No credentials or hosted DB.

## Release gates still open

The SQL test does not establish real issuer compatibility, a signed OAuth
session, direct HTTP Data API behavior, column-level projection restrictions,
revocation, exposed RPC/view/storage isolation, or canonical Planner shoots
(`public.shoots` is the legacy booking table). The simulated client and audience
are test-only values, not deployment settings. A real OAuth token has ordinary
database privileges unless separately constrained. Before a reviewed migration,
inventory all reachable tables, columns, functions, grants, and existing clients;
prove ordinary app behavior and deny unnecessary direct API access. RLS does not
govern TRUNCATE. Never run this candidate as a production migration. Preserve
exact resource validation in the MCP handler; do not bypass it to unblock QA.

## Signed OAuth browser gate

Run the existing local-only `scripts/ipix-qa-oauth-browser.mjs` from this
worktree after starting the isolated QA consent host at
http://127.0.0.1:4175:

```sh
op run --environment <iPix-QA environment ID> -- \
  env SUPABASE_URL=http://127.0.0.1:56421 bun scripts/ipix-oauth-qa/host.ts
```

Use the existing 1Password `iPix-QA` environment for credentials; never commit
or print them. Supply the approved fixture environment to the browser script
(`SUPABASE_URL=http://127.0.0.1:56421`, the publishable key, and the fixture
password). The host is a dependency-free QA
fixture under `scripts/ipix-oauth-qa/`, outside vendor-managed `app/src`,
`app/package.json` and the frozen `bun.lock`. It serves `/oauth/login`,
`/oauth/consent` and `/oauth/test-callback`, keeps the session in local browser
storage, and redirects only to the configured QA origin. It is not a customer
activation path. The production path is native OpenBot MCP-by-URL OAuth
(`docs/plugins/mcp-by-url.md`), which performs discovery, registration, PKCE,
per-user sign-in and refresh.

The script requires separate browser contexts for both users, initial issuance
and refresh, rejection of a changed resource, and signature-verified MCP calls
with each initial/refreshed token. Negative-only Deno mode is explicitly not
OAuth certification. In full mode, missing either actor's token or refresh token
fails the test. The direct API and nonempty campaign, asset and shoot HTTP test
gates still remain separate.

- ADAPT: https://supabase.com/docs/guides/auth/oauth-server/oauth-flows —
  public-client refresh request, without a resource parameter; test that the
  original audience survives. Use the actual QA issuer, never a fabricated JWT.
- REFERENCE ONLY: https://github.com/supabase/auth/pull/2894 —
  proposed resource-indicator tests preserve the existing authenticated audience
  and add the resource as an array member. Match that behavior in the disposable
  SQL candidate; test wrong-resource and mixed-type arrays. The change is not a
  published issuer release and must not be treated as production support.

## QA direct access inventory (2026-11-24)

Read-only catalog inspection: PostgREST exposes public and graphql_public.
Public has 85 tables; storage has 12. No authenticated-readable table in those
two schemas lacks RLS. Both readable public views use security_invoker=true.
There are 39 public security-definer functions executable by authenticated
users (a review population, not 39 proven vulnerabilities). No storage policy
predicate directly references client_id. Review indirect helper checks and the
actual API surface before release. Do not blanket-revoke existing app privileges
without first-party regression evidence.

## Review hardening

- ADAPT: https://supabase.com/docs/reference/server/types-withsupabaseconfig —
  pass the trusted issuer explicitly to the installed @supabase/server 1.9.0
  verifier in handler.ts and advertise the same issuer in discovery. Use
  MCP_AUTH_ISSUER or the trusted project URL, not request headers. The offline
  oauth-challenge.deno.ts contract uses an ephemeral test-only ES256 key and
  rejects missing/wrong issuers; no live issuer support is implied.
- ADAPT: https://react.dev/learn/synchronizing-with-effects — invalidate stale
  asynchronous completions in scripts/ipix-oauth-qa/consent.ts. Each committed authorization
  owns its pending decision; stale success/error/throw cannot redirect or unlock
  a newer decision. Already submitted server decisions are not canceled.
- REFERENCE ONLY: QA catalog inspection confirms legacy public.shoots has
  designer_id and no org_id, with SELECT RLS auth.uid() = designer_id. Keep
  the explicitly personal booking scope; canonical organization-owned Planner
  reads remain a separate release gate.

Callable RPC follow-up: the local catalog lists 39 authenticated-executable
public security-definer functions, including approval, booking, Planner and
asset mutation functions. Their source has no direct client_id reference; this
is a static screening result, not proof of authorization bypass. No storage
policies are present in this local QA schema. Test indirect helper enforcement,
actual HTTP access, and hosted storage separately. Do not deploy the candidate
RLS changes or grant additional privileges to work around missing issuer support.

## Direct RPC and column boundary regression

Run only on the existing disposable fixture database, from this worktree:

```sh
docker exec -i supabase_db_ipixqa356 psql -U postgres -d postgres -X -v ON_ERROR_STOP=1 -P pager=off < supabase/tests/mcp-rpc-qa.sql
```

Both synthetic actors demonstrate the existing authorization gap: the callable
`get_or_create_shortlist` function permits own-organization creation despite
an MCP client claim, while foreign-organization creation is denied. Both can
also read own-brand fields outside the MCP projection. No field values are
printed. The rollback-only candidate guard denies the test MCP client before
the existing RPC body and permits first-party creation for both actors. The
test verifies exactly two synthetic first-party creations, then rolls back all
data and the temporary function definition. It is not a production migration,
a signed OAuth proof, or a claim that the other RPCs have been fixed.

- ADAPT: https://supabase.com/docs/guides/auth/oauth-server/token-security —
  use trusted client_id at authorization boundaries, preserving existing
  organization checks; do not change other clients without an inventory.
- REFERENCE ONLY: https://supabase.com/docs/guides/api/securing-your-api —
  function execution needs its own authorization; a PostgREST pre-request
  check is not a universal Storage/Realtime/other-service boundary.
- REFERENCE ONLY: https://supabase.com/docs/guides/database/postgres/column-level-security —
  RLS is a row boundary, not a projection boundary. A table-level SELECT grant
  cannot be narrowed merely by revoking a single column grant.

Next release design checkpoint: choose a reviewed least-privilege data access
boundary that enforces the approved MCP client, permitted columns and
operations without weakening the ordinary application. Evaluate restricted
database privileges or narrow API views/functions using existing Supabase
facilities before adding infrastructure. Prove all exposed RPCs, REST and
GraphQL surfaces, and hosted Storage independently. Do not deploy a global
revoke or the test-only function rewrite. Keep the existing resource-bound
issuer requirement. The issuer and data authorization gates are independent.

## Hosted QA and native OpenBot OAuth

The vendor-managed `app/src` and `app/package.json` stay aligned with the pinned
upstream source; PR #15 no longer adds custom routes or a Supabase dependency to
them. OpenBot v1.2.22's native MCP-by-URL OAuth performs discovery, dynamic
registration, PKCE, per-user sign-in, encrypted per-user tokens and refresh
(`docs/plugins/mcp-by-url.md`). Customer OAuth must use that native path, not
the QA fixture.

The isolated fixture in `scripts/ipix-oauth-qa/` fails closed to loopback QA:
`http://127.0.0.1:4175` with the local OAuth compatibility project on
`http://127.0.0.1:56421`. Hosted configuration is rejected until an approved
origin/project pair is added in a reviewed change; the known production
origin/project remain disabled. This is a deployment guard, not a replacement
for server-side authorization or RLS. The fixture is not deployed.

Do not enable the OAuth server on any hosted project until the reviewed
client-aware RLS/RPC boundary, direct Data API denial, identity binding and
resource-bound issuer tests pass. Hosted QA still needs a separately approved
QA deployment/consent host; no hosted coverage or signed resource-bound
issuance is proved by this PR.
