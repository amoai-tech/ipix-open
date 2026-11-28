# iPix clean OpenBot v1.2.2 foundation

Owner-requested candidate, not an accepted main or production release. Source tag
v1.2.2 resolves to bf3c31dacafc23a3c93dc7776ccb673890c45921. Existing iPix main
aa5385b9, Railway deployment, customer data, and PRs 14–18 remain unchanged.

## Step 1 — Run native OpenBot before customizing

Destination: official source, backend-images.env, disposable local Docker
runtime. COPY: https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.2 and
https://github.com/CopilotKit/OpenBot/blob/v1.2.2/docs/deployment.md — use the
published single-container runtime and its native init, with a new database
volume at /var/lib/postgresql. Do not use a customer database, demo credentials,
public single-user mode, or an existing MDE installation.

Verification: frozen Bun 1.4.3 install, 1241 packages. Official release
container-images.json matches the cached image digest
sha256:6d1aa900d87574a9b523b201fafbe4aebf717dd85b814745b7ef5c1fef16bd89.
Native Fintech container health and web HTTP 200; embedded DB migration log
reports success. Authenticated local install-token API returned General Assistant
and Knowledge; missing and other installation tokens denied. Image's build version
is v1.2.2; /release returned 404 and signature verification was not performed.
This is startup and local install-token proof, not customer authentication.

## Step 2 — Select iPix as an extension, not a forked UI

Destination: config/ipix, Dockerfile.railway, Dockerfile.railway.dockerignore,
scripts/check-ipix-railway-image.sh. ADAPT:
https://github.com/CopilotKit/OpenBot/tree/v1.2.2/examples/fintech and
https://github.com/CopilotKit/OpenBot/blob/v1.2.2/docs/configuration.md#tenant-package
— use native brand, agent, channel, model, knowledge and skill files; reuse
the existing iPix package from main. Do not copy finance grants or register
customer tools. ADAPT the reviewed packaging pattern in PR 14 to include
the tokens workspace and pinned v1.2.2 backend image; never bake secrets in
the image. Keep app/, shared/, tokens/ and examples/ byte-identical to upstream.

Local build: select the package via TENANT_PACKAGE_DIR=absolute/path/config/ipix
and run Bun 1.4.3 bun run --filter app build. Successful production frontend
build. Run the same official image with the resulting frontend and config
mounted read-only; use a second database and unique deployment/installation
identity. Local synthetic QA ports: Fintech 13401 and iPix 13402, loopback only.
Both databases are separate from Supabase and every existing deployment.
Both use the existing dedicated iPix QA Intelligence project, not MDE or
production credentials; therefore this is not Intelligence tenant isolation
proof. Do not run real business actions or import customer records.

Verification: iPix health and web HTTP 200, migration success, actual authenticated
local install-token API lists Production Assistant and Brand Knowledge only.
Missing and opposite installation tokens denied. Real Chrome shows Welcome to
iPix onboarding; browser coworker page and AI model invocation remain unproven.
The tab title remains OpenBot. Docker multi-stage build stalled downloading
dependencies and was canceled; host-built frontend plus read-only mounts passed.
Do not present this as a verified Railway image.

## Step 3 — Adopt the baseline without losing current work

Destination: reviewed future integration PR, existing CI and Linear IPI-1490.
REFERENCE ONLY:
https://github.com/CopilotKit/OpenBot/blob/v1.2.2/docs/upstream-upgrades.md
— preserve exact upstream ancestry in .openbot-upstream.json. The upstream
workflow only accepts clean merges and requires an authorized GitHub App for
workflow changes. No automatic publication/merge/deploy.

The initial clean candidate deliberately retained upstream agent sources and workflows, without
activating retired frameworks. It is not yet merge-ready: current main contains
fork-specific Linux-first CI, package guard and updater protections, and other
customizations. Compare and preserve necessary protections as small reviewed
overlays, use standard available runners, keep the user-approved framework
activation policy and document any intentional removal. Do not ordinary-merge
a divergent clean branch and assume its tree becomes main. Prepare an exact
reviewed transition with both histories, explicit diff and regression evidence.
Keep PRs 14–18 intact until their changes are safely adopted or superseded.

## Step 4 — Customer features and deployment

Destination: PR 15 identity/OAuth MCP, PR 16 isolated Supabase, PR 17 Planner,
IPI-1504, IPI-1492, IPI-1493, IPI-1497. ADAPT:
https://github.com/CopilotKit/OpenBot/tree/v1.2.2/examples/mastra-bot
— reuse the native agent contract; do not treat a managed harness token as
customer authorization. Preserve the existing Supabase auth/RLS and exact
human-approved action contracts. Transfer the pending PRs in dependency order
after baseline review, not by bypassing their security gates.

REFERENCE ONLY:
https://github.com/CopilotKit/OpenBot/blob/v1.2.2/release-policy.json
— v1.1.2 is listed as an upgrade source, rollbackCompatible=false, recovery
restore-backup. No hosted migration or rollback is certified. Start with one
private isolated customer deployment, no shared-computer tenant boundary.
Before any hosted start verify approved license/project, model key, OAuth
settings, private access, least-privilege native app grants, own General Assistant
policy, memory/learning settings and persistent DB backup/restore. Do not
transfer local QA keys to Railway or create paid resources without approval.
Do not publish or expose an open single-user deployment. Verify CI and exact
hosted artifact before pilot activation; customer release requires human approval.

Current result: verified local native and fashion startup. No production
changes, PR merge, new Railway resources, real model calls, or customer data.


## Integration with current iPix main

The integration records both histories, using the clean candidate tree as the
starting point and explicitly reapplying required iPix safeguards. It preserves
upstream frontend runtime code, examples and engine source; small build default,
desktop catalogue, Compose, updater, test and workflow overlays are intentional.
The iPix package is the default again; Fintech remains an explicit selection.
Keep the ten retired engine sources for upstream compatibility, but mark their
local Desktop installation disabled. Keep the new upstream OpenAI Agents SDK
for the ChatGPT plan contract; it is not seeded into iPix. Upstream component
build and unit matrices still cover the source tree; provider model probes
remain scoped to the previous approved set. Do not publish a fork release or
activate new engines without separately reviewing its distribution policy.
Native installer packaging remains opt-in; standard runners and release checks
are preserved. Customer-owned paths and ignored-file collision protections
remain in the local updater. No production rollout or database mutation.

## Local image certification — 2026-11-28

The pinned Bun image reached the npm registry with host networking (HTTP 200),
but the same request on the default Docker bridge timed out. The workstation
itself reached npm (HTTP 200). The failing bridge path is confirmed; its exact
DNS, routing, firewall or proxy cause is not yet isolated. Avoid global Docker
changes while unrelated development stacks are running.

Destination: scripts/check-ipix-railway-image.sh.
Reference — ADAPT: https://docs.docker.com/reference/dockerfile — build-network
selection. Use the existing script with a local, explicit network override:
`IPIX_LOCAL_BUILD_NETWORK=host bash scripts/check-ipix-railway-image.sh`.
The default remains default networking; reject any other override. Do not
change Railway's runtime network or pass secrets to the build. The final
inspection runs with network none and as apiuser.

PASS: complete multi-stage build and existing image inspection, native /init,
production HTML, iPix branding, required readable/non-writable tenant files,
both fashion coworkers, no source checkout or .env in the tested paths.
This proves local image packaging, not hosted Railway runtime certification.

Existing isolated Supabase QA (PR 16, IPI-1505) was rerun successfully:
two real independent Auth sessions, own profile/org/membership/brand access,
foreign org/membership/brand denied both ways, anonymous access denied.
This does not certify OpenBot authentication or memory/files/credential
isolation. No customer credentials or production data were used.

Identity handoff (IPI-1504/1492): the local Supabase discovery document
advertises authorization-code/PKCE endpoints, but the checked local config
has auth.oauth_server.enabled=false. OpenBot supports a native OIDC provider
with issuer, domains and client credentials. Its current Better Auth session
and managed Mastra token are not Supabase actor identity. Reference ONLY:
https://supabase.com/docs/guides/auth/oauth-server/getting-started and
https://github.com/CopilotKit/OpenBot/blob/v1.2.2/docs/configuration.md .
Enable and verify OAuth only in the dedicated QA environment after agreeing
on issuer/callback and consent UI; prove immutable subject and per-user
credential handoff before authorizing business reads. Do not infer support
from discovery metadata or register an unsafe token bridge. Actual model
response, cross-user native workspace isolation and production remain gates.
