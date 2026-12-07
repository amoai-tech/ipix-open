# iPix upstream upgrade automation (IPI-1490)

This change hardens the existing OpenBot integration; it does not upgrade the source version, deploy, or migrate production.

## Operator sequence

1. Review the active repository ruleset and App installation in GitHub. Restrict the installation to this repository and permissions to Contents (write), Pull requests (write), Workflows (write) and Metadata (read). Remove unrelated access and any upgrade-App bypass. Establish an independent human reviewer before enforcing one approval without a lockout. Keep required `verify`, strict up-to-date checks, resolved conversations and no force pushes. Do not weaken the current rule.
2. Before enabling publication, move the App private key into the `ipix-upstream-publish` GitHub environment as `OPENBOT_UPGRADE_ENV_PRIVATE_KEY`. Restrict the environment to the main branch and require an independent reviewer; remove the old repository or organization-wide App key and rotate it if exposed. The existing manual model-lock refresh job uses this same protected environment; coordinate credential migration with its owner. Audit all other repository/organization secrets for candidate workflow exposure. Set `OPENBOT_UPGRADE_PUBLISH_ISOLATED=true` only after verifying those controls. Merge this automation change only after full CI and human review. Keep the Railway service from deploying unapproved main pushes. Wait-for-CI alone is not a backup or human deployment gate.
3. Enable both `OPENBOT_UPSTREAM_UPGRADES=true` and `OPENBOT_UPSTREAM_AUTO_CHECK=true` only after the App token and independent PR review controls are proven. All three upgrade stages share the configured owner/repository and validate it against the trusted main record (case-insensitive, plain name or canonical HTTPS GitHub record). Overrides cannot bypass that record or its commit. Remove the first-integration bootstrap variable `OPENBOT_UPSTREAM_COMMIT` after recording the baseline. A stale value fails closed with an explicit error in both jobs; remove it or set it to the trusted recorded commit, then manually retry the failed release. The release provenance gate remains pinned to the official OpenBot signer. The daily detector selects the greatest published stable semantic version from paginated public GitHub releases (anonymous HTTPS; the fork token is used only for local PR/workflow operations) and verifies the Git tag. It skips current/older releases, open upgrade PRs, active upgrade runs and previously attempted tags throughout GitHub’s retained, paginated workflow history (a canceled or preflight-failed run that never started integration is not an attempt). Retry failed candidates by deliberately dispatching the existing upgrade workflow; never resolve conflicts automatically.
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
no old server rebuild, floating image tag or build-identity override. The
Dockerfile BuildKit frontend is pinned to the exact previously tested digest,
and the release verifier requires that directive.

The integrated source version, backend-images.env, release-policy.json and
.openbot-upstream.json remain the actual v1.2.7 checkout. Four reviewed local
source differences are explicitly pinned: the generator's local default is
replaced by the same explicit TENANT_PACKAGE_DIR, harness localInstall flags
apply to local orchestration only, and the local model lock corresponds to the
independently pinned local Mastra source. Do not copy that lock into the vendor
frontend/backend or claim the vendor managed harness uses the newer local
Mastra version. Both v1.2.7 and v1.2.12 vendor source locks use core 1.82.0;
local agent-mastra retains its 1.87.0 pin. The authenticated vendor component
contains CLI 1.38.0 and Bun 1.4.5 (the native Dockerfile uses Bun 1.4-alpine);
these are independently checked without relaxing the local Bun 1.4.3 check. Confirm actual native managed
harness compatibility at staging. Any new local runtime-affecting source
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
