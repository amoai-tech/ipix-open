# OpenBot v1.2.7 — upgrade execution and verification

Status: upgrade preparation only; no upstream source integration or runtime version change yet. Do not merge this preparation on its own as a completed upgrade.

## Outcome

Upgrade iPix from official v1.2.2 to v1.2.7 in one reviewed integration while preserving the fashion tenant package, existing security/CI guards, and both Git histories. Keep other open PRs untouched. Native research progress, generated images and shareable artifacts are useful for fashion work; new artifact storage is a separate opt-in decision.

## 1. Integrate the official source — ADAPT

Destination: source tree and .openbot-upstream.json.
Reference: https://github.com/CopilotKit/OpenBot/blob/v1.2.7/docs/upstream-upgrades.md — Prepare a fork integration; https://github.com/amoai-tech/ipix-open/blob/main/scripts/integrate-upstream.ts — existing local integration CLI.
Use the verified tag v1.2.7 at 843b8029f210eee732b52f9458e4b23582111d44 and current recorded `upstreamCommit` (not `previousUpstreamCommit`) bf3c31dacafc23a3c93dc7776ccb673890c45921. Recheck both and latest origin/main before integrating. Do not blindly copy upstream defaults, overwrite config/ipix, squash history, resolve conflicts with blanket ours/theirs or edit migration history.

**Preferred:** run the existing [Propose upstream upgrade workflow](https://github.com/amoai-tech/ipix-open/actions/workflows/upstream-upgrade.yml) on main with the verified tag and commit. It requires opt-in and a properly scoped GitHub App for workflow changes. It starts from main and creates its own upgrade PR on success; it does not update this preparation branch. Review the generated candidate and consolidate into one upgrade PR before merging anything. Do not run both integration paths concurrently.

**Local fallback:** use the official integration CLI on the existing preparation branch, not main alone. Set `IPIX_CHECKOUT` to the absolute path of the canonical checkout and `CANDIDATE_DIR` to a new absolute path beneath the dedicated sibling worktree directory required by [iPix engineering rules](engineering-rules.md). On the designated workstation use its prescribed directory; CI-managed checkouts are exempt from the developer worktree location rule. The parent directory must exist; the candidate itself must not exist. The candidate is a standalone clone, not a linked worktree. Do not reset or modify the canonical checkout's working files. The following commands require Bash, Git, jq and the repository-pinned Bun.

```bash
(
  set -euo pipefail
  : "${IPIX_CHECKOUT:?Set the canonical checkout path}"
  : "${CANDIDATE_DIR:?Set a new absolute candidate path}"
  cd "$IPIX_CHECKOUT"
  test -d "$(dirname "$CANDIDATE_DIR")"
  test ! -e "$CANDIDATE_DIR"
  PR_BRANCH=chore/ipi-1490-openbot-v1.2.7
  UPSTREAM_COMMIT=843b8029f210eee732b52f9458e4b23582111d44
  BASELINE=bf3c31dacafc23a3c93dc7776ccb673890c45921
  git fetch origin \
    "refs/heads/main:refs/remotes/origin/main" \
    "refs/heads/$PR_BRANCH:refs/remotes/origin/$PR_BRANCH"
  PR_HEAD=$(git rev-parse "refs/remotes/origin/$PR_BRANCH")
  git merge-base --is-ancestor refs/remotes/origin/main "$PR_HEAD"
  test "$(git show "$PR_HEAD:.openbot-upstream.json" | jq -er '.upstreamCommit')" = "$BASELINE"
  test "$(git ls-remote https://github.com/CopilotKit/OpenBot.git refs/tags/v1.2.7 | cut -f1)" = "$UPSTREAM_COMMIT"
  bun scripts/integrate-upstream.ts \
    --repository "$IPIX_CHECKOUT" \
    --output "$CANDIDATE_DIR" \
    --branch upgrade/ipi-1490-v1.2.7-local \
    --base "$PR_HEAD" \
    --baseline "$BASELINE" \
    --upstream https://github.com/CopilotKit/OpenBot.git \
    --tag refs/tags/v1.2.7 \
    --commit "$UPSTREAM_COMMIT" \
    --checks ci
)
```

The existing script resolves the base ref in the original repository before cloning, so the exact fetched PR commit is valid. The distinct local candidate branch avoids a name collision and preserves the preparation commits. If the ancestry check fails, first merge current main into the PR branch in a separate clean issue worktree, resolve conflicts individually, test and push normally; then rerun the block with a new candidate directory. If the recorded baseline changed, stop and reassess the target release. If the integrator exits 2, inspect its retained conflict/check report, resolve deliberately and complete the upstream record and checks before continuing. Do not bypass the failed checks.

After completing steps 2 and 3, verify the report, commit the reviewed runtime/policy adjustments and run the following publication checks. The candidate's automatically configured origin is the local source checkout, not necessarily GitHub; push explicitly to the canonical GitHub repository. Fetch the current remote heads first and stop if either is no longer an ancestor. No force-push is allowed.

```bash
(
  set -euo pipefail
  cd "${CANDIDATE_DIR:?Set the candidate path}"
  PR_BRANCH=chore/ipi-1490-openbot-v1.2.7
  IPIX_REMOTE=https://github.com/amoai-tech/ipix-open.git
  git fetch "$IPIX_REMOTE" \
    "refs/heads/main:refs/remotes/ipix/main" \
    "refs/heads/$PR_BRANCH:refs/remotes/ipix/$PR_BRANCH"
  git merge-base --is-ancestor refs/remotes/ipix/main HEAD
  git merge-base --is-ancestor "refs/remotes/ipix/$PR_BRANCH" HEAD
  git merge-base --is-ancestor 843b8029f210eee732b52f9458e4b23582111d44 HEAD
  test "$(jq -er '.upstreamCommit' .openbot-upstream.json)" = 843b8029f210eee732b52f9458e4b23582111d44
  test -z "$(git status --porcelain)"
  git diff --check refs/remotes/ipix/main...HEAD
  git push "$IPIX_REMOTE" "HEAD:refs/heads/$PR_BRANCH"
)
```

If the remote branch moves during the push, a non-fast-forward rejection is expected: fetch, reconcile the new commits, and rerun verification. This updates PR #24 without rewriting its history.

PASS: candidate includes current main, current preparation branch and verified upstream commit as ancestors; .openbot-upstream.json matches the accepted tag; config/ipix and all existing security/CI safeguards retained or explicitly reviewed.

## 2. Align runtime and migration policy — ADAPT

Destination: backend-images.env, Dockerfile.railway, release-policy.json, existing Compose/configuration tests.
References:
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.3 — four startup migrations, 0194–0197.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.4 — six startup migrations, 0198–0203; audit secret scrubbing and request limits.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.5 — three startup migrations, 0204–0206; optional versioned artifact storage and separate origin.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.6 — no new migrations or settings; schema remains `0206_artifacts_collab`. Review artifact permission compatibility, account-deletion safeguards, conversation scroll and person-wait recovery. Test permissions and recovery using synthetic identities only; do not exercise account deletion on real customers.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.7 — no additional migrations; desktop sign-in repair.
- https://github.com/CopilotKit/OpenBot/blob/v1.2.6/release-policy.json and https://github.com/CopilotKit/OpenBot/blob/v1.2.7/release-policy.json — both include `0193_ai_connections_privatemode` in `database.from`, target `0206_artifacts_collab`, and list v1.2.2 in `upgrade.fromVersions`. v1.2.7 also accepts v1.2.6. Both declare `rollbackCompatible: false` and `recovery: restore-backup`. Review these contracts for the fork rather than copying them blindly.
- https://github.com/CopilotKit/OpenBot/releases/download/v1.2.7/release-manifest.json — verify official immutable image references and publisher attestation following the upstream guide.

Use the release's actual image digest and coordinated frontend/backend versions. The upstream source checkout and Railway Dockerfile must agree. Review the 13 startup migrations (4 + 6 + 3 + 0 + 0) across v1.2.3–v1.2.7, from 0193_ai_connections_privatemode to 0206_artifacts_collab; verify against actual manifest and isolated runtime. Never assume a previous binary can recover a migrated database, and do not enable public artifact sharing or storage until separately approved. Use isolated synthetic storage and backup/restore; no production credentials or customer writes.

PASS: immutable image provenance, paired frontend/backend, reviewed compatible release policy, successful direct migration and recovery rehearsal. STOP if source or image identity, license or data isolation is unproven.

## 3. Certify the upgrade — REFERENCE ONLY

Destination: existing Bun tests, CI workflows, Railway staging checks.
Reference: https://github.com/amoai-tech/ipix-open/blob/main/docs/ipix-ci.md — retain standard Linux runners and full release checks. https://github.com/amoai-tech/ipix-open/pull/20 — separate selective-CI work; do not bypass its outstanding WebKit failure.

```bash
git diff --check
bun install --frozen-lockfile
bun test tests/ipix-tenant-package.test.ts tests/ipix-skill-contract.test.ts
bun test tests/ipix-default-package.test.ts scripts/ipix-ci-policy.test.ts
bun test tests/compose.test.ts tests/upstream-integration.test.ts
bun run format:check
bun run lint
bun run typecheck
bun run build
bun run api:lint
bun run test:ci
bash scripts/check-ipix-railway-image.sh
```

Confirm test paths and commands still exist after integration; adapt only to upstream changes. Run required hosted CI including Chromium/WebKit and applicable desktop upgrade checks. Verify exact SHA, deployed image and /release (if supported), /health, synthetic authenticated fashion chat, reload/restart, approval controls, organization A/B denial, and backup/restore. Coordinate Railway packaging with PR #14 and isolated account tests with PR #16. Do not deploy or merge without human approval. Production domain and entitlement remain unverified.

## Status at creation

GitHub main inspected at d0e19a2fa97dc9eee7448611b25c4a06002ff75f. Upstream tag verified through GitHub. Local workstation command remains pending; no source integration, package install, tests or migrations executed. Graphify does not index ipix-open. This document is a durable handoff, not evidence of implementation. Keep the PR draft until actual source integration and exact-head verification are complete.

Linear: https://linear.app/amo100/issue/IPI-1490
