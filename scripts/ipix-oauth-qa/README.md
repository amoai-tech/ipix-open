# Isolated iPix QA OAuth consent host

QA-only fixture for the existing local Supabase OAuth issuer compatibility
checkpoint. It is not deployed, not part of the vendor-managed OpenBot app, and
not a customer activation path. Production/customer OAuth uses OpenBot's native
MCP-by-URL OAuth (`docs/plugins/mcp-by-url.md`).

## Run local QA

Start the separate local OAuth compatibility stack on 56421/56422 (the native
first-party QA fixture on 56521/56522 keeps OAuth disabled). Inject credentials
with the existing 1Password `iPix-QA` environment; never print, commit or paste
secret values.

```sh
# Use the existing iPix-QA 1Password Environment (find its ID with `op environment list`).
# Never print or commit the secret values.
op run --environment <iPix-QA environment ID> -- \
  env SUPABASE_URL=http://127.0.0.1:56421 bun scripts/ipix-oauth-qa/host.ts
```

Hosted QA configuration is fail-closed and not supported by this fixture; an
approved hosted origin/project pair needs a reviewed code change first.

The host refuses non-QA configuration and listens on
`http://127.0.0.1:4175`. It serves `/oauth/login`, `/oauth/consent` and
`/oauth/test-callback`, stores only the browser session token in per-tab
`sessionStorage`, and validates both the login `next` path and consent
`redirect_url` against the QA origin. HTML responses send
`frame-ancestors 'none'`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`.

Then run the existing `scripts/ipix-qa-oauth-browser.mjs` with the approved
fixture credentials as described in `supabase/tests/README.md`. Playwright
selects its installed Chromium by default; set `IPIX_QA_CHROME_PATH` only when
an explicit browser path is required.

## Security boundaries

- This guard is not authorization. Supabase RLS/RPC checks, MCP resource-audience
  validation and tool permissions remain the enforcement points.
- The host never logs tokens, passwords or callback query parameters.
- Hosted QA is disabled in code until a separately reviewed deployment adds an
  explicit approved origin/project pair. It is not proved by this fixture.
