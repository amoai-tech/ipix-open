# Sign in to OpenBot with Supabase

IPI-1504. Proven on one workstation (LOCAL) on 24 Dec 2026 with OpenBot v1.3.1 and Supabase CLI 3.2.0.
Nothing hosted was changed. Staging and production are NOT VERIFIED.

## How it works

Supabase acts as the login provider (OpenID Connect). OpenBot's `Okta` settings accept any such
provider, so no OpenBot code changes.

## Settings

Supabase:

- Turn on the OAuth server, with an asymmetric signing key (ES256).
- Site URL plus `/oauth/consent` must be a page that asks the person to allow access.
- Register one client with `token_endpoint_auth_method: client_secret_post` and the redirect
  `<BETTER_AUTH_URL>/api/auth/callback/okta`. With `client_secret_basic` every sign-in fails with
  `invalid_code`.

OpenBot:

| Variable | Value |
| --- | --- |
| `OKTA_OAUTH_ISSUER` | `<Supabase URL>/auth/v1` |
| `OKTA_OAUTH_CLIENT_ID`, `OKTA_OAUTH_CLIENT_SECRET` | from the registered client |
| `TRUSTED_ORIGINS` | the app's address and the Supabase URL |
| `INITIAL_ADMIN_EMAILS` | who is an administrator |
| `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` | required with any sign-in provider |

## Results

| Check | Result |
| --- | --- |
| Administrator and two brand users sign in | PASS |
| OpenBot account id equals the Supabase user id | PASS |
| Person selects Deny | PASS: not signed in |
| Wrong password | PASS: refused |
| Sign out, then signed-out API call | PASS: no session, 401 |
| Administrator removes a person in OpenBot | PASS: session ends at once, new sign-in refused |
| Person banned in Supabase | New sign-in refused. **The existing OpenBot session keeps working** |
| Brand B reads the member list | **B sees brand A's name and email** |

## Limits to settle before customers

- To remove someone, remove them in OpenBot. Banning or deleting them in Supabase is not enough: the
  session observed lasts 180 days.
- One OpenBot with the default `OPENBOT_ORGANIZATION_AUTHORITY=local` is one shared workspace. Use it
  for one company, or one deployment per brand.
- The button reads "Continue with Okta".
- Signing in does not give the assistant brand data. Each person still connects their own data
  ([MCP by URL](../plugins/mcp-by-url.md)).
- Not tested: session expiry, restoring access, chat and memory separation, Safari, HTTPS.

## Consent page

The test reused the local consent page from
[PR #15](https://github.com/amoai-tech/ipix-open/pull/15) (`scripts/ipix-oauth-qa`), allowing the
redirect back to OpenBot's address. It only runs locally. A hosted page is still to be built.
