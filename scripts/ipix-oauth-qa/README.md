# Isolated iPix QA OAuth consent host

QA-only fixture for the existing local Supabase OAuth issuer compatibility
checkpoint. It is not deployed, not part of the vendor-managed OpenBot app, and
not a customer activation path. Production/customer OAuth uses OpenBot's native
MCP-by-URL OAuth (`docs/plugins/mcp-by-url.md`).

## Run local QA

Start the approved local Supabase stack (for example the existing `ipixqa356`
fixture). Inject credentials with the existing 1Password `iPix-QA` environment;
never print, commit or paste secret values.

```sh
# Use the existing iPix-QA 1Password Environment (find its ID with `op environment list`).
# Never print or commit the secret values.
op run --environment <iPix-QA environment ID> -- \
  env SUPABASE_URL=http://127.0.0.1:56421 bun scripts/ipix-oauth-qa/host.ts
```

For an explicitly approved hosted QA target, supply `IPIX_OAUTH_QA_ORIGIN`
and `IPIX_OAUTH_QA_PROJECT_REF` as well as the matching Supabase URL/key.
The known production origin and project remain disabled.

The host refuses non-QA configuration and defaults to
`http://127.0.0.1:4175`. It serves `/oauth/login`, `/oauth/consent` and
`/oauth/test-callback`, stores only the browser session token in local storage,
and validates both the login `next` path and consent `redirect_url` against the
configured QA origin.

Then run the existing `scripts/ipix-qa-oauth-browser.mjs` with the approved
fixture credentials as described in `supabase/tests/README.md`.

## Security boundaries

- This guard is not authorization. Supabase RLS/RPC checks, MCP resource-audience
  validation and tool permissions remain the enforcement points.
- The host never logs tokens, passwords or callback query parameters.
- Hosted QA requires a separately approved deployment and explicit origin plus
  project reference. It is not proved by this fixture.
