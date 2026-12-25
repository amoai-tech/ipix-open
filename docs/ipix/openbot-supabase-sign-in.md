# Sign in to OpenBot with Supabase

IPI-1504. Proven on one workstation (LOCAL) on 24 Dec 2026 with OpenBot v1.3.1 and Supabase CLI 3.2.0.
Nothing hosted was changed. Staging and production are NOT VERIFIED.

**Decision (owner, 24 Dec 2026):** one OpenBot per paying customer company. A company with several
brands keeps them in its one OpenBot. All deployments share the code, the Supabase project and the
consent page. Members of one OpenBot can see each other's names and emails, so unrelated companies
never share one.

## How it works

Supabase acts as the login provider (OpenID Connect). OpenBot's `Okta` settings accept any such
provider, so no OpenBot code changes. The one piece we run is the consent page in
`services/ipix-consent`, which asks the person to allow access.

## Settings

Supabase, once:

- Turn on the OAuth server, with an asymmetric signing key (ES256).
- Keep email confirmation required, so nobody can claim another company's email domain.
- The consent page is Site URL plus `/oauth/consent`. A project has one Site URL, which its
  confirmation emails also use, so check those before changing it.

Supabase, per company: register one client with `token_endpoint_auth_method: client_secret_post` and
the redirect `<BETTER_AUTH_URL>/api/auth/callback/okta`. With `client_secret_basic` every sign-in
fails with `invalid_code`.

Consent page, once (`bun services/ipix-consent/server.ts`):

| Variable | Value |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | the project. A secret key refuses to start |
| `CONSENT_REDIRECT_ORIGINS` | every company's OpenBot address, comma-separated |
| `HOST`, `PORT` | `0.0.0.0` when hosted; default `127.0.0.1:4175` |

OpenBot, per company:

| Variable | Value |
| --- | --- |
| `SIGNIN_ALLOWED_EMAIL_DOMAINS` | **The company's email domains. Required.** Without it, any account in the shared project can sign in to this OpenBot |
| `OKTA_OAUTH_ISSUER` | `<Supabase URL>/auth/v1` |
| `OKTA_OAUTH_CLIENT_ID`, `OKTA_OAUTH_CLIENT_SECRET` | that company's client |
| `TRUSTED_ORIGINS` | its address and the Supabase URL |
| `INITIAL_ADMIN_EMAILS` | who is an administrator |
| `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `KEY_ENCRYPTION_KEY` | its own values |

A company whose people use a shared mail service (such as `gmail.com`) cannot be locked by domain.
Do not onboard one this way.

## What an app may do with a sign-in

OpenBot and any MCP client get a token that carries `client_id`. It reads what its person may read.
It cannot write business data, approve or save a shoot (migration `block_app_token_writes`).
A new table or function that writes must refuse such tokens too.

## Who can join a company

OpenBot has no invitation-only setting for one-company deployments: everybody who signs in is a member
of it ([configuration](../configuration.md), `OPENBOT_ORGANIZATION_AUTHORITY`). The email domain list
is the only OpenBot gate. To admit only people you invited, turn off public sign-up in Supabase and
create each account yourself (needs approval; not done).

## On the consent page

- **Sign out** forgets the sign-in in that tab. Supabase ties each request to the first account that
  opens it, so to use another account, start again from OpenBot.
- If the reply to Allow or Deny is lost, the page asks Supabase whether the request is still open
  before offering the choice again.

## Removing an employee

1. Remove them in OpenBot (Admin, People). Their session ends at once.
2. Delete their Supabase organization membership. Database rules check it on every request.
3. Ban or delete their Supabase account.

Step 1 cannot be skipped: an OpenBot session lasts 180 days, is renewed as it is used, and survives a
Supabase ban. No setting to shorten it was found.

## Results (LOCAL)

| Check | Result |
| --- | --- |
| Administrator and brand user sign in through the consent page | PASS |
| OpenBot account id equals the Supabase user id | PASS |
| Email domain not on the allowed list | PASS: refused |
| Deny, wrong password, sign out, signed-out API call (401) | PASS |
| Remove in OpenBot, then restore | PASS: session ends, sign-in refused, then allowed again |
| Banned in Supabase | New sign-in refused. **Existing session keeps working** |
| Unregistered callback address (other path, extra query, other site) | PASS: Supabase refuses all |
| Sign out, then sign in as a second person | PASS |
| Reply to Allow lost in transit | PASS: not offered again |

Not tested: chat, AI memory and file separation between members of one company, HTTPS, Safari.

## Each company's deployment

One Railway project per company: OpenBot with its database volume, and Mastra once it reads that
company's data. Own secrets, sign-in client and CopilotKit Intelligence key.

Running cost, estimated from a single reading of memory in use on 24 Dec (not load-tested) at
Railway's [published prices](https://docs.railway.com/pricing/plans) of USD 10 per GB of memory per
month:

| Part | Memory seen | Per month |
| --- | --- | --- |
| OpenBot | 0.8 to 2.0 GB | USD 8 to 20 |
| Mastra | 0.33 GB | about USD 3 |

So roughly USD 11 to 25 per company while idle. Excluded: AI model use, CopilotKit Intelligence,
processor time under load, storage growth and the Railway plan fee.

## Next, with success criteria

| Step | Done when |
| --- | --- |
| Turn sign-in on in staging (needs approval) | Two test people sign in over HTTPS in Chrome and Safari |
| Connect brand data ([MCP by URL](../plugins/mcp-by-url.md), IPI-1492) | Each person's assistant reads only their company's brands, and nothing after membership is removed |
| Check separation inside one company | A member cannot open another's chats, memory or files |
| Template the per-company deployment | A second company is set up from the list above with no code change |

Known gaps: the consent page signs in with email and password only, not Google. It has no password
reset or email confirmation page, and answers 404 on any other path, so settle where those links land
before changing the Site URL.
