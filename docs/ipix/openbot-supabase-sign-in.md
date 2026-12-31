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

On Railway it is its own service: set `RAILWAY_DOCKERFILE_PATH=services/ipix-consent/Dockerfile` and
the health check path `/oauth/login` (`/` answers 404). The image already sets `HOST`.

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

- Allowing an app asks for a sign-in in its own tab, because the request is bound to the first
  account that opens it. A plan or review page that another account has signed in over refuses to
  act until it is reloaded.
- The sign-in is kept in the browser, so a plan or review opened in another tab does not ask again.
  It lasts until Supabase's access token runs out (`jwt_expiry`, one hour by default) and is never
  renewed.
- **Sign out**, also on the plan and review pages, forgets it for every tab. Signing out of OpenBot
  does not: on a shared computer, press **Sign out** here or close the browser's profile. Supabase
  ties each request to the first account that opens it, so to use another account, start again from
  OpenBot.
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

The consent page signs in with email and password, or with Google when the Supabase project has that
provider on. Google returns to `/oauth/login` on the Site URL, so no extra redirect address is needed
while the Site URL is the consent page.

Known gaps: the consent page has no password
reset or email confirmation page, and answers 404 on any other path, so settle where those links land
before changing the Site URL.

## Show my brand profile (MCP tool)

`supabase/functions/mcp` is a read-only MCP server. Its one active tool is `show_brand_profile`. A person adds
its address in **Connectors → Add custom MCP connector**, named **iPix brands**, and presses **Connect**; OpenBot registers itself and every call
runs on that person's token. The tool returns their company's brand basics, not
its profile. Only the drafting tool below, while switched on, returns profile contents: the Brand DNA a
person approved ([format](brand-intelligence-contract.md)), without its evidence or scores.

It stays closed until all of these are set, each one a separately approved change on a hosted project:

1. OAuth server with dynamic client registration on. Anyone can then register a client; the consent page's
   `CONSENT_REDIRECT_ORIGINS` decides which may ask a person to sign in.
2. A row in `ipix_private.mcp_oauth_clients`: OpenBot's callback
   (`https://<openbot>/api/plugins/oauth/callback`) and the function's address.
3. Custom access token hook: `pg-functions://postgres/ipix_private/mcp_audience_hook`. It runs for every
   sign-in and changes only tokens of the listed callback.
4. The function deployed, with secret `MCP_RESOURCE_URL` set to its own address.

If the hook errors it passes the token through unchanged, so sign-in keeps working and only the tool
closes. To roll back, turn the hook off in Auth settings first; a hook that is configured but missing
fails every sign-in.

### Draft a shoot plan (switched off)

`draft_shoot_plan` is a second read-only tool in the same function. It is neither listed nor callable
unless the function has the secret `MCP_DRAFT_SHOOT_PLAN=true`. Do not set it on a hosted project
before the security gates of IPI-1493 pass and the owner approves.

After switching it on, an OpenBot admin opens the app's page, presses **Refresh tools** and grants
`draft_shoot_plan` and `show_brand_profile`, which lists the person's brands when they name none, to
the Production Assistants. Grant the planner to no other Bot: the rule below is only in the
Production Assistant's instructions. Until then the assistant cannot draft: its
own instructions and the Photoshoot plan skill have it say so rather than write a plan of its own.
The rule is in both because the assistant does not open the skill in every chat. Every skill
the Production Assistant holds names the tool, because a tool that a skill names is offered only
when OpenBot picks such a skill for the chat. No skill names `show_brand_profile`, so once granted it is
always offered. They name it as `ipix-brands/draft_shoot_plan`, which is why the app is named **iPix brands**. The last part of the
address of its page in Connectors (`/connections/ipix-brands`) is the ID; with any other ID the skills'
declaration has no effect. Check it with a real draft: a connected app or the skill alone does not
prove the assistant can draft, and a draft does not prove the form accepts the plan.

The person names a brand and channels, for example "a summer swimwear shoot for Maaji on Instagram,
USD 5,000". The tool finds that brand in their own company, reads the shot reference library and
applies the Planner's rules. Another company's brand gets the same answer as one that does not exist.

- It is a draft. Nothing is saved, sent for review or approved.
- "30 images and 5 videos" is planned as exactly that, shared over the chosen channels, up to 500 of
  each. Videos need a channel that takes them (`instagram_reel`, `tiktok`, `youtube`); without one the
  draft says so. Where no number is given it uses the usual amounts and lists them as a warning.
- The brand's approved Brand DNA comes back with the draft and informs the shoot type. A brand without
  one still gets a draft, with a note saying so. Brand DNA has no field for brand restrictions yet.
- Without itemized costs, the estimate charges crew, studio and equipment per shoot day, and editing per
  finished image or video. If nobody says how many shoot days, it counts every day from the first date
  to the last and lists that as assumed: 1 to 2 June is two days. Say the number when some are travel
  days.
- What the assistant fills in counts as unconfirmed, so a draft always lists what the person must check.
- A cost above the ceiling is flagged in the draft. The database refuses it when a plan is saved
  (migration `20261225014300`).
- An answer with a total has `costs`: the total (and, for itemized costs, every line) as text to show
  unchanged, and `overBudget` when the plan cannot be sent as it is. The Bot may still word its reply badly, so the
  review page is what counts.
- Channel specifications (IPI-1494) are not read yet, and the library has no Facebook or YouTube shots.

A hung Supabase Auth or database call is cancelled after 8 seconds, and the whole request answers
503 after 10.

A ban or sign-out stops the tool at once. Direct database reads with the same token continue until it
expires (up to an hour); removing the person from the company stops both at once.

On a local stack also set `MCP_AUTH_ISSUER` to the public `/auth/v1` address, start OpenBot with
`OPENBOT_ALLOW_LOOPBACK_MCP=1`, and run `supabase functions serve`.

### Send a shoot plan for review (switched off)

The person sends a plan from `/oauth/plan` on the consent service. The chat never links there (IPI-1611):
a drafted shoot is changed and saved in the conversation. An older link holds its plan after `#`, which
browsers keep to themselves, and the page then removes it from the address. The person checks every field, changes what is wrong and sends it; the page keeps the plan in
that tab until then, through a reload or a new sign-in. The page's own address must be in
`SHOOT_ACTION_ALLOWED_ORIGINS`.

Nobody needs the assistant to plan a shoot. Opened without a plan in its address, `/oauth/plan` is an
empty form: the person signs in, picks a brand, fills it in and sends it. Use it when the assistant or
the iPix brands app is unavailable.

A form filled in from chat marks each field **Filled in by the assistant. Check it.** or **Not filled in
yet.** The link does not say which values the person asked for and which the assistant added, so every
filled field is marked. A mark goes when the person changes that field.

`POST /oauth/shoot-plans` on the consent service (IPI-1495) stores a plan as a pending proposal. It
answers 404 until the service has `SHOOT_ACTION_ALLOWED_ORIGINS`, the exact page addresses allowed to
call it, comma-separated. With that set, `SHOOT_PLAN_SIGNING_KEY` must be at least 32 random
characters, or the whole service, sign-in included, refuses to start. Do not set them on a hosted project before migration `20261227005511` is approved and applied there.

The database has its own switch, so calling it directly skips nothing. It stores a plan only when the
consent service signed it with that key, for that person, and Supabase Vault holds the same key under
the name `shoot_plan_signing_key`. Without the Vault entry every submission is refused. To switch
submission off at once, delete the entry.

To change the key, update the Vault entry first, then the service's setting. Submissions between the two
answer 503 and store nothing; sending again with the same `idempotencyKey` afterwards is safe.

- The person sends it, with their own sign-in. An assistant's token is refused, by the database too.
- The body is `{ brandId, idempotencyKey, request }`: what the person confirmed, never a finished
  plan. The service reads the brand's approved Brand DNA, works out the plan and totals with the
  Planner's rules, keeps the request with the plan, and refuses one that is
  incomplete or above its ceiling, saying why.
- The person must be an owner or editor of the brand's company. A viewer, a removed member and
  another company are refused.
- The same `idempotencyKey` with the same request returns the same proposal; with a changed request,
  409. Each person can send twenty an hour. A proposal expires after seven days.
- Sending approves and saves nothing. That happens on the review page below.
- A request that cannot finish within 8 seconds answers 503 and is safe to send again with the same
  key.

### Review, approve and save a shoot plan (switched off)

`/oauth/review?approval=<approvalId>` on the consent service shows the stored plan and is served only
while sending is switched on. The person signs in, reads the plan and its costs, and presses
**Approve and save**, **Change this plan** or **Reject**.

- The page calls the existing database functions as that person. They check the session, the role,
  the revision and its fingerprint, and refuse an assistant's token. The page itself is not a check.
- **Change this plan** opens the plan in the form. Sending it stores a new proposal, worked out and
  checked again, and then closes the earlier one as `changes_requested` with the note
  `Replaced by <approvalId>`; its page then links to the newer version. An approval belongs to one
  proposal, so it never covers changed content. When two people change the same plan, the second is
  told and their version is withdrawn. If the page is closed between the two steps, both proposals
  wait for a decision; sending again from that tab finishes it, and nothing is saved until one is
  approved.
- A rejected or expired plan offers **Change and send again**.
- Pressing twice, or again after a lost answer, saves one shoot. Opening an approved plan again offers
  **Save or open the shoot**, which only the person who saved it can use once it is saved.
- An app's token cannot use these functions. Saving from the chat has its own, below.

### Save a shoot from the chat, on OpenBot's approval card (switched off)

The person presses **Save this shoot** on the plan's form, or says "save it". OpenBot shows its own card with the plan's values, with **Allow once** and
**Deny**. Allow once saves one shoot and the Bot confirms it in the same conversation. There is no
other page and no second sign-in. IPI-1611.

How iPix knows what the person allowed: OpenBot marks an approval as being used in its own database,
with the exact values, before it calls the app. `save_shoot_plan` asks the consent service, which asks
one read-only function in that database (`services/ipix-consent/openbot-approvals.sql`). It saves only
if this person, matched by account and not by email, answered **Allow once** on a card with exactly
these values, and OpenBot is carrying that out now. The database then stages, approves and saves the
plan in one transaction and keeps the approval's ID, so it counts once.

- Refused: another plan, any changed value, Deny, **Always allow**, **Allow for this conversation**, Auto,
  Skip approvals or a rule, somebody else's answer, an old or finished approval, another company's brand,
  a viewer, an ended session, a total that is not the plan's, hidden characters, a plan too long for the
  card (the draft says which part to shorten), and a plan whose number of images or videos nobody gave.
- The same values again within ten minutes return the shoot already saved, and the answer says so.
- The card shows how many images and videos, not the shot list. That is worked out from the reference
  library when saving, so a change to the library in between changes the shots.
- If the consent service or OpenBot's database cannot be reached, nothing is saved.

**Risks to accept before switching it on**

- The approvals address is on the consent service's public address, guarded by one key. The mcp function
  runs at Supabase, outside Railway's private network and with
  [no fixed address](https://supabase.com/docs/guides/troubleshooting/why-supabase-edge-functions-cannot-provide-static-egress-ips-for-whitelisting-3d78b0),
  so neither a private port nor an address list would let it in. Whoever holds the key can read the values
  a person is saving at that moment, if they know that person's ID. They cannot approve or save.
- OpenBot does not promise these tables stay the same. A renamed column stops saving; it cannot allow
  one. On each upgrade, run the setup file again and try one save and one Deny on staging.
- The mcp function's signing key can save a plan for a person whose OpenBot connection it is serving, so
  whoever holds that function's settings is trusted, as with sending for review.
- Inside its one transaction the save drops the app's `client_id` to reuse the ordinary functions. Every
  other call from an app is still refused.

To switch it on, each a separately approved change:

1. In OpenBot's database run `services/ipix-consent/openbot-approvals.sql` as its administrator, then
   `\password ipix_approval_reader`.
2. On the consent service set `OPENBOT_APPROVALS_DATABASE_URL` (that login, over the private network)
   and `OPENBOT_APPROVALS_KEY` (32 random characters or more).
3. Apply migration `20261231190000`. In Vault add `openbot_approval_signing_key`, another random key.
4. Deploy the mcp function with `MCP_OPENBOT_APP_ID` (the connector's ID in OpenBot),
   `MCP_OPENBOT_APPROVALS_URL` (`https://<consent service>/internal/openbot-approvals`),
   `MCP_OPENBOT_APPROVALS_KEY` and `MCP_OPENBOT_SIGNING_KEY`. Drafts then carry the exact values to
   save. Do not deploy this version of the function, or of Mastra, before steps 1 to 3: drafts no longer
   link to `/oauth/plan`, so until saving is on a draft can only say it cannot be saved.
   `MCP_SHOOT_FORM_URL`, and `IPIX_PLAN_FORM_URL` on Mastra, are no longer read: remove them.
5. In OpenBot, **Refresh tools**, grant `save_shoot_plan` to the Production Assistant and set it to
   **Always ask** for everybody.

To switch it off at once, delete the Vault key.

### Brand registration origin configuration

Brand intake is disabled unless `BRAND_INTAKE_ALLOWED_ORIGINS` is configured. Include the consent service public origin (scheme, host and port if applicable), as well as any explicitly authorized app origins. The registration page is served only at an allowed origin; the POST retains its independent origin and personal-session checks.

Behind Railway or another TLS-terminating proxy, set `BRAND_INTAKE_FORM_ORIGIN` to the consent service public HTTPS origin. It must also appear in the allowlist. Do not derive it from forwarded headers. Direct local access can omit this setting.
