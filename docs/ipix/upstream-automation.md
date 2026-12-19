# iPix upstream upgrade automation (IPI-1490)

This change hardens the existing OpenBot integration; it does not upgrade the source version, deploy, or migrate production.

## Default: signed runtime-only upgrades (IPI-1537)

Use the existing iPix OpenBot Updater App and protected environment; no second App
or production deployment workflow is needed. The detector reads the configured
runtime on main from `config/openbot-runtime.json` (not the integrated source
version). It dispatches `upstream-runtime-upgrade.yml`, never the full-source
integrator. The configured pin is not proof of the running Railway release.

- `scripts/prepare-ipix-runtime.sh <stable-tag> <verified-release-commit>`
  validates published tag identity, official signed manifest and source archive,
  backend Cosign signature, managed Mastra attestation, immutable image metadata,
  and previous runtime/migration compatibility. Only the existing runtime pin,
  Dockerfile and three signed provenance files change. It never runs upstream
  code, merges source, or deploys. A changed artifact layout or incompatible
  starting release fails closed for operator review.
- The read-only job stages the permitted files and runs focused frozen-lockfile
  tests. The protected publishing job independently regenerates those files
  from the same trusted main SHA and signed upstream inputs, compares the exact
  Git tree, and checks main again. It never executes a candidate or consumes an
  arbitrary patch. Only the final publishing step uses the existing scoped App
  token, requesting contents and pull-requests write, not workflows write.
- Repository validation, artifact download and signature failures before staging
  do not count as upgrade attempts. Once **Stage the permitted runtime inputs**
  starts, failed candidates require deliberate operator retry. Publication checks
  for duplicate PRs before minting the App token and again around the push. Each
  run/attempt has its own branch, so an orphaned push does not prevent a manual
  retry; never force-push or delete an orphan automatically.
- The existing required release CI builds and verifies the exact Railway image,
  and checks the managed Mastra runtime. The PR/merge-group base is used to bind
  previous runtime version and migration target to the proposed transition.
- Retain separate staging, native PostgreSQL recovery, independent human review,
  controlled deployment and actual authenticated journey checks. No automatic
  merge, migration, deploy or customer onboarding.
- Keep `OPENBOT_UPSTREAM_UPGRADES`, `OPENBOT_UPSTREAM_AUTO_CHECK` and
  `OPENBOT_UPGRADE_PUBLISH_ISOLATED` disabled until the new workflow and exact
  App permissions/protected environment are independently verified and approved.
  This first implementation PR is a bootstrap; live App publication must be
  tested separately against a future eligible release. The local candidate
  tests do not establish live App credentials.
- The old `upstream-upgrade.yml` is **exceptional manual source integration only**:
  it additionally requires `OPENBOT_FULL_SOURCE_UPGRADE=true`. Leave that flag
  unset. Do not enable it for routine version upgrades.

References: [PR #43](https://github.com/amoai-tech/ipix-open/pull/43),
[GitHub App token action](https://github.com/actions/create-github-app-token),
[GitHub workflow security](https://docs.github.com/en/actions/reference/security/secure-use),
[official v1.2.14 release policy](https://github.com/CopilotKit/OpenBot/blob/v1.2.14/release-policy.json).

## Historical full-source operator sequence (exceptional/manual only)

1. Review the active repository ruleset and App installation in GitHub. Restrict the installation to this repository and permissions to Contents (write), Pull requests (write), Workflows (write) and Metadata (read). Remove unrelated access and any upgrade-App bypass. Establish an independent human reviewer before enforcing one approval without a lockout. Keep required `verify`, strict up-to-date checks, resolved conversations and no force pushes. Do not weaken the current rule.
2. Before enabling publication, move the App private key into the `ipix-upstream-publish` GitHub environment as `OPENBOT_UPGRADE_ENV_PRIVATE_KEY`. Restrict the environment to the main branch and require an independent reviewer; remove the old repository or organization-wide App key and rotate it if exposed. The existing manual model-lock refresh job uses this same protected environment; coordinate credential migration with its owner. Audit all other repository/organization secrets for candidate workflow exposure. Set `OPENBOT_UPGRADE_PUBLISH_ISOLATED=true` only after verifying those controls. Merge this automation change only after full CI and human review. Keep the Railway service from deploying unapproved main pushes. Wait-for-CI alone is not a backup or human deployment gate.
3. For the exceptional full-source flow, enable both `OPENBOT_UPSTREAM_UPGRADES=true` and `OPENBOT_FULL_SOURCE_UPGRADE=true` only after approval and after the App token and independent PR review controls are proven. Manually dispatch **Propose exceptional full-source upgrade**. `OPENBOT_UPSTREAM_AUTO_CHECK` controls the separate runtime-only detector, not this procedure. All three upgrade stages share the configured owner/repository and validate it against the trusted main record (case-insensitive, plain name or canonical HTTPS GitHub record). Overrides cannot bypass that record or its commit. Remove the first-integration bootstrap variable `OPENBOT_UPSTREAM_COMMIT` after recording the baseline. A stale value fails closed with an explicit error in both jobs; remove it or set it to the trusted recorded commit, then manually retry the failed release. The release provenance gate remains pinned to the official OpenBot signer. Separately, the runtime-only daily detector selects the greatest published stable semantic version from paginated public GitHub releases (anonymous HTTPS; the fork token is used only for local PR/workflow operations) and verifies the Git tag. It skips current/older releases, open upgrade PRs, active upgrade runs and previously attempted tags throughout GitHub’s retained, paginated workflow history (a canceled or preflight-failed run that never started integration is not an attempt). Retry failed candidates by deliberately dispatching the appropriate workflow (signed runtime-only by default); never resolve conflicts automatically.
4. The publishing job independently reads the baseline from trusted main, checks the exact published stable upstream release and tag, recomputes the clean merge and rejects stale candidates or changes to config/ipix. It has only a read-only default token; the scoped App is the only publishing credential. Full CI is selected for same-repository upgrade branches. Merge groups must pass the provenance job; it checks the combined tree against the event's base SHA and verifies the signed pin if the upstream record changed. Ordinary release-only groups do not need a yet-unpublished upstream artifact. Public release metadata, manifest and attestation bundles are downloaded without fork credentials; GitHub CLI verifies the local bundle against the official signer.
5. Upgrade PRs must align package.json, backend-images.env, release-policy.json, .openbot-upstream.json and Dockerfile.railway with the official release. The required upstream-upgrade PR CI gate verifies the attested upstream manifest, version, migration target and image digest. A clean merge can still need operator edits and review to align release pins; Upgrade CI must fail until they agree. Ordinary and unpublished release PRs use the native release CI; they do not require a not-yet-published upstream manifest.
6. Before deployment, record actual running Railway fork SHA, native database starting schema, an independently verified backup, isolated migration/restore proof, and human approval. Use an approved logical PostgreSQL backup/restore procedure or eligible managed backup entitlement; do not expose credentials or run migrations against iPix business Supabase.
7. Run the manual **Verify live iPix public smoke** workflow from main after an approved deployment. It verifies public health and anonymous denial only. Use the separate internal-release evidence procedure below to verify the vendor build identity; neither check alone proves the Railway fork SHA, signed-in workflows, entitlement or isolation. Separately certify the exact Railway deployment, Google login, both fashion coworkers, refresh/restart persistence, approval and two-account isolation with isolated test identities. Never test destructive actions on real customers.

## Verification

- `bun test tests/ipix-upstream-check.test.ts tests/upstream-upgrade-checks.test.ts tests/upstream-upgrade-publish.test.ts scripts/ci-changes.test.ts scripts/ipix-ci-policy.test.ts tests/ipix-default-package.test.ts tests/ipix-tenant-package.test.ts`
- `bash scripts/verify-ipix-release-pin.sh` (requires network access to the official public release and attestation API, GitHub CLI local-bundle support, curl and jq; no upstream credential).
- `bash scripts/check-ipix-railway-image.sh` (build and inspect; no customer data).
- `bash scripts/verify-ipix-live.sh --public-only` (read-only public smoke; use the internal-release evidence procedure below for release identity).

## References used

- ADAPT https://github.com/CopilotKit/OpenBot/blob/v1.2.11/.github/workflows/upstream-upgrade.yml — preserve isolate/publish split; use pinned App token v3.4.0, never execute candidate in publisher.
- ADAPT https://github.com/CopilotKit/OpenBot/blob/v1.2.11/scripts/integrate-upstream.ts — preserve clean-merge verification; reject stale main and customer configuration changes. Verify real Git repositories in tests.
- ADAPT https://github.com/CopilotKit/OpenBot/blob/v1.2.11/docs/upstream-upgrades.md — verify signed release manifest and matching image, no automatic migration or restore.
- REFERENCE https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows — daily detector and dispatch; only trusted detector gets actions:write.
- REFERENCE https://github.com/actions/create-github-app-token — scoped App token, no personal token fallback.
- REFERENCE https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets — native approval enforcement; no custom bypass.
- REFERENCE https://docs.railway.com/volumes/backups and https://docs.railway.com/deployments/github-autodeploys — external operator gates; no production deployment from this PR.

Tracking: https://linear.app/amo100/issue/IPI-1490


## Runtime-only Railway upgrade (IPI-1530)

Owner-approved 2026-12-07: the deployed web runtime may advance independently of
the integrated source checkout. `config/openbot-runtime.json` pins the release
source, original image build commit, exact signed OCI digest, source archive
SHA-256, vendor managed Mastra image and migration/recovery policy. The
`.signed` files in `config/openbot-release/` retain the publisher's exact bytes;
do not reformat them. Verify with the existing release-pin script, official
portable bundles and vendor Cosign key. The managed Mastra component uses
GitHub keyless provenance from images.yml, not the backend key. Dockerfile.railway downloads only the
authenticated archive hash and compiles its native frontend with config/ipix;
no old server rebuild or floating image tag. Legacy baked images prohibit
build-identity overrides; version-neutral images use only the signed
manifest-bound identity described below. The
Dockerfile BuildKit frontend is pinned to the exact previously tested digest,
and the release verifier requires that directive.

The integrated source version, backend-images.env, release-policy.json and
.openbot-upstream.json remain the actual v1.2.7 checkout. Four reviewed local
source differences are explicitly pinned: the generator's local default is
replaced by the same explicit TENANT_PACKAGE_DIR, harness localInstall flags
apply to local orchestration only, and the local model lock corresponds to the
independently pinned local Mastra source. Do not copy that lock into the vendor
frontend/backend or claim the vendor managed harness uses the newer local
Mastra version. Read the signed release's managed Mastra pins separately
from the standalone harness dependency pins, from the exact candidate checkout:

```sh
jq '{version, managedMastraCore, managedMastraCli, managedMastraBun}' config/openbot-runtime.json
jq '{core: .dependencies["@mastra/core"], cli: .dependencies.mastra}' agent-mastra/package.json
```

These commands report configured versions, not deployed runtime evidence. The
signed v1.2.22 release pins vendor Core 1.82.0 and CLI 1.38.0; the standalone
harness can advance independently through Renovate. Verify its frozen lock,
actual installed versions, native Docker smoke and model compatibility before
approval. A successful local harness upgrade does not activate it in Railway
or certify durable approvals and tenant isolation. Confirm actual native
managed harness compatibility at staging. Any new local runtime-affecting source
difference must be explicitly integrated into the build or reviewed; the
release verifier refuses unknown differences rather than silently dropping
them. A later source integration must reconcile the runtime pin explicitly.

CI evaluates release-input changes on all PRs and merge groups, including
ordinary branch names. It authenticates both release files, verifies the backend key signature and managed component attestation and builds/inspects the actual Railway image, then runs the existing managed Mastra smoke against the
pinned vendor component. Unrelated
PRs skip these expensive steps only after a validated base comparison. No new
workflow or automation flag is enabled.

The native /release endpoint is loopback-only. The existing workflow checks
public health and anonymous denial ONLY. For release certification, an
authorized operator selects the exact Railway deployment, obtains its internal
/release JSON through Railway SSH (curl http://127.0.0.1:3001/release), and
runs `bash scripts/verify-ipix-live.sh --internal-release-file /absolute/path/to/release.json`
from the exact reviewed revision. Independently bind that evidence to the
actual deployed fork SHA, immutable image, and authenticated journeys. Never
override OPENBOT_BUILD_* to hide mismatches or publish /release publicly.
Retain all staging, human review, entitlement, backup and restore gates.

### Version-neutral vendor images (OpenBot v1.2.22)

[Official host-adapter contract](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/upstream-upgrades.md):
version-neutral images retain baked distribution, repository and channel; their
release version and public source commit come from the authenticated release
candidate. The existing updater distinguishes legacy baked images from
version-neutral images by immutable OCI metadata after signature verification.
Partial or duplicate metadata fails closed.

For a neutral image the runtime pin records releaseIdentityMode as manifest
and imageBuildCommit as null (the original build commit is not established).
The final Dockerfile sets only OPENBOT_BUILD_VERSION and OPENBOT_BUILD_COMMIT
from the signed release version/source commit immediately after the pinned
vendor FROM. The release verifier rejects any other identity declaration;
image smoke verifies both original vendor and final branded image, including
absence of the two fields on the original neutral image. For legacy baked
releases no identity override is allowed. The historical --print-build-commit
option returns the expected internal /release commit in both modes; the
reported public commit is not proof of the original OCI image build commit.
Retain separate signed source/image digest, actual Railway deployment SHA,
internal release identity and authenticated acceptance evidence. Never use a
Railway environment variable to override these reviewed values.

### Deployments without Automatic Learning (IPI-1540)

For an installation without Learning entitlement, retain
`OPENBOT_LEARNING_AUTO_ASSIGN=false`. This prevents new automatic assignments,
but does not by itself save an explicit off setting. On v1.2.22 staging, chat
failed with "The learning container was not found" until the authorized
administrator saved `enabled: false` and `defaultTarget: null` via
`PATCH /api/v2/organizations/default/settings/learning` (HTTP 200, using the
native session and idempotency header). Read the settings back via GET on the
same endpoint; require both values. Do not modify the database, create a
Learning container, or bypass entitlement/authorization. See the signed
release's [Learning API](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/api/openapi/learning.yaml)
and [operator guide](https://github.com/CopilotKit/OpenBot/blob/v1.2.22/docs/automatic-learning.md).

After each staging upgrade, use the existing authorized QA identity and run
`OPENBOT_LIVE_IPIX_NO_LEARNING=1 bun test tests/smoke/ipix-no-learning.test.ts`.
The test is intentionally staging-only and requires an administrator session
in the existing `OPENBOT_SMOKE_COOKIE` environment variable; never log or
commit credentials. A restricted `OPENBOT_API_KEY_STAGING` can run just the
conversation checks using `--test-name-pattern 'completes two turns'`, but
does not replace administrator settings readback. Verify the Production,
Brand Knowledge and Chief of Staff Bots complete two turns and retain both
messages. A timeout, refusal, missing Bot or missing settings is a failure,
not success. New synthetic QA conversations are created; no external action
is requested. Separately verify browser streaming, refresh/restart, approvals
and tenant isolation; API history polling is not proof of those gates.

### Railway source preflight before configuration-only deployments (IPI-1549)

A healthy running release does not prove that the service's configured Git
source is current. On December 19, 2026, production ran v1.2.25 while its
configured source still pinned v1.2.14. Applying variables alone risked
starting older code against migration 0319. The source pin was corrected to
the already deployed fork revision in the same staged provider change.

Before changing provider variables or other deployment settings:

1. Select the exact Railway environment and service. Compare the active
   successful deployment's Git SHA with the configured source SHA in Settings.
   Inspect the configured revision's `config/openbot-runtime.json` with
   `git show <configured-sha>:config/openbot-runtime.json`. Obtain the running
   internal `/release` through Railway SSH, including migration identity.
2. STOP on source drift, unknown provenance or an incompatible migration.
   For a configuration-only change, preserve the already approved deployed
   revision; do not silently select the latest main or an older release.
   Stage the corrected source and intended variables together in that one
   environment. Review the entire pending patch, preserve rollback settings
   securely and obtain applicable production approval before deploying once.
3. After SUCCESS, compare configured and deployed Git SHAs again, verify the
   immutable image and internal release against the reviewed revision, and
   reuse `scripts/verify-ipix-live.sh` with the internal release file. Check
   authenticated provider behavior separately. Never print credentials.
4. Roll back provider settings only against compatible code and database.
   Railway image rollback is not database recovery; use the existing verified
   backup/restore procedure if a migration is incompatible.

Official references: [Railway staged changes](https://docs.railway.com/deployments/staged-changes),
[deployment actions](https://docs.railway.com/deployments/deployment-actions),
[production readiness](https://docs.railway.com/platform/production-readiness-checklist).
