# Embedded OpenBot host PoC (identity slice, dev-only)

**Status: Slice 1 host shell and assertion are implemented and tested locally. Real OpenBot
embedded-session acceptance is BLOCKED on a local entitlement (license or Intelligence key); see
[OpenBot blocker](#openbot-blocker). The acceptance tracker remains 0/10.**

This directory is a **dev-only** host shell for the corrected Option B identity PoC. It is not
deployed, not a production route, and reads no repository `.env`. It serves the OpenBot web-app
build at the host origin, signs a local QA person in with Supabase password auth, keeps the
Supabase session behind an opaque `HttpOnly` cookie, and mints short-lived ES256
`openbot-embed-session+jwt` assertions.

Guardrails kept:

- No first-party Supabase access/refresh token is returned to the browser, OpenBot, MCP, an agent
  or a model; only the short-lived embed assertion leaves the host backend.
- No `OPENBOT_EMBED_HOST_TOKEN_KEY`, no hostToken, no MCP write/decide tool, no `client_id`
  stripping, no service-role key, no database or RPC change.
- Host endpoints are loopback-only; state-changing requests require exact `Origin`, and
  authenticated ones also require the per-session CSRF header.
- The host shell is inline (the app document's origin is the host origin). The app itself is
  served unchanged; only `window.__OPENBOT_EMBED__` is injected before its app module.

## Files

- `config.ts` — env parsing/validation (all names are `IPIX_EMBED_*`; no `.env` read).
- `embed-assertion.ts` — ES256 key/JWKS/signing.
- `supabase-auth.ts` — server-side Supabase Auth client (publishable key only).
- `session-store.ts` — opaque in-memory host sessions (the Supabase tokens stay server-side).
- `host-shell.ts` — host login page and embed bootstrap injection.
- `server.ts` — `createHostHandler` / `startHostServer`, runnable with `bun --no-env-file`.
- `openbot-embed-poc.compose.yml`, `openbot-embed-poc.env.example` — isolated local OpenBot
  v1.4.5 config (temp DB volume, embedded sign-in, local org authority).
- Tests: `embed-assertion.test.ts`, `server.test.ts`; opt-in real-local-Supabase check in
  `local-supabase.integration.test.ts`.

## Run the host shell locally

1. Get the OpenBot web app build (no server needed for this step) from the local pinned image:

   ```sh
   docker create --name ipix-embed-poc-src \
     ghcr.io/copilotkit/openbot@sha256:8dcf055c81049ac29dbaddb1f640f907561a12a65b438ed2118ca1f708562f9d
   docker cp ipix-embed-poc-src:/app/app/dist /tmp/ipix-openbot-app-dist
   docker rm ipix-embed-poc-src
   ```

   The build only contains the official v1.4.5 app; no iPix production screen changes are included.

2. Create a temp host env file (do not use the repo `.env`; local Supabase publishable key is
   available from `supabase status -o json`):

   ```sh
   cat > /tmp/ipix-embed-host.env <<'EOF'
   IPIX_EMBED_HOST_ORIGIN=http://127.0.0.1:4180
   IPIX_EMBED_HOST_PORT=4180
   IPIX_EMBED_OPENBOT_API_ORIGIN=http://127.0.0.1:3301
   IPIX_EMBED_AUDIENCE=http://127.0.0.1:3301
   IPIX_EMBED_APP_DIST_DIR=/tmp/ipix-openbot-app-dist
   IPIX_EMBED_SUPABASE_URL=http://127.0.0.1:56321
   IPIX_EMBED_SUPABASE_PUBLISHABLE_KEY=<local Supabase publishable key>
   IPIX_EMBED_DEV_SIGNUP=1
   EOF
   ```

3. Start the host shell with Bun, explicitly not loading any `.env`:

   ```sh
   bun --no-env-file scripts/embed-host-poc/server.ts
   ```

   Open `http://127.0.0.1:4180/__host/login`, create a local QA user (when
   `IPIX_EMBED_DEV_SIGNUP=1`) or sign in, and verify `/.well-known/jwks.json`.

## Tests

```sh
bun test scripts/embed-host-poc/embed-assertion.test.ts scripts/embed-host-poc/server.test.ts
bunx biome check scripts/embed-host-poc
bunx tsc -p scripts/tsconfig.json --noEmit
```

Real local Supabase Auth integration (creates one throwaway local QA user in the local Auth
instance; no schema or hosted data touched):

```sh
IPIX_EMBED_IT=1 \
IPIX_EMBED_IT_SUPABASE_URL=http://127.0.0.1:56321 \
IPIX_EMBED_IT_SUPABASE_PUBLISHABLE_KEY=<local publishable key> \
bun test scripts/embed-host-poc/local-supabase.integration.test.ts
```

## OpenBot blocker

The local OpenBot v1.4.5 image starts only with a CopilotKit license or an Intelligence project
key (`docs/configuration.md` L59–69): `COPILOTKIT_LICENSE_TOKEN`, or
`INTELLIGENCE_API_URL` + `INTELLIGENCE_GATEWAY_WS_URL` + `CPK_INTELLIGENCE_API_KEY`. None are in
this session's environment, and no repository `.env` or other worktree/container secret env was
read. The host PoC therefore does not claim one-login, an embedded OpenBot session, or any of the
10 criteria.

Once an approved **temp local** entitlement env exists (values only in a temp file, never
committed), the isolated OpenBot instance can be started with:

```sh
cp scripts/embed-host-poc/openbot-embed-poc.env.example \
   scripts/embed-host-poc/openbot-embed-poc.env
# fill the temp file with local-only entitlement, QA email, and generated secrets
docker compose --project-directory scripts/embed-host-poc \
  -f scripts/embed-host-poc/openbot-embed-poc.compose.yml up -d
```

Then start the host shell with `IPIX_EMBED_DEV_SIGNUP=1` and verify the real OpenBot session:

```sh
curl -sS -i -X POST \
  -H "Origin: http://127.0.0.1:4180" \
  -H "Content-Type: application/json" \
  --cookie <host session cookie> \
  -H "x-ipix-csrf: <host csrf>" \
  --data '{}' \
  http://127.0.0.1:4180/__host/api/embed/assertion
# then, with the returned assertion:
curl -sS -i -X POST \
  -H "Origin: http://127.0.0.1:4180" \
  -H "Content-Type: application/json" \
  --data "{\"assertion\":\"<assertion>\"}" \
  http://127.0.0.1:3301/api/auth/embed/session
```

Expected when the isolated server is running: `/api/auth/embed/session` answers a 2xx and sets
OpenBot's session cookie; then the host page loads the app without its own sign-in screen. Until
that run exists, this remains **NOT VERIFIED**.
