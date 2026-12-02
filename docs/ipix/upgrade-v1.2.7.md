# OpenBot v1.2.7 — upgrade execution and verification

Status: upgrade preparation only; no upstream source integration or runtime version change yet. Do not merge this preparation on its own as a completed upgrade.

## Outcome

Upgrade iPix from official v1.2.2 to v1.2.7 in one reviewed integration while preserving the fashion tenant package, existing security/CI guards, and both Git histories. Keep other open PRs untouched. Native research progress, generated images and shareable artifacts are useful for fashion work; new artifact storage is a separate opt-in decision.

## 1. Integrate the official source — ADAPT

Destination: source tree and .openbot-upstream.json.
Reference: https://github.com/CopilotKit/OpenBot/blob/v1.2.7/docs/upstream-upgrades.md — Prepare a fork integration; https://github.com/amoai-tech/ipix-open/blob/main/scripts/integrate-upstream.ts — existing local integration CLI.
Use the verified tag v1.2.7 at 843b8029f210eee732b52f9458e4b23582111d44 and recorded previous upstream commit bf3c31dacafc23a3c93dc7776ccb673890c45921. Recheck both and latest origin/main before integrating. Do not blindly copy upstream defaults, overwrite config/ipix, squash history, resolve conflicts with blanket ours/theirs or edit migration history.

On the development workstation, use a NEW standalone candidate under /home/sk/ipix-open-wt/ (not a worktree in /tmp). Do not reset the canonical checkout. The CLI reads the local source ref; fetch origin/main first and verify the candidate starts at the same commit.

```bash
cd /home/sk/ipix-open
git fetch origin main
git ls-remote https://github.com/CopilotKit/OpenBot.git refs/tags/v1.2.7
git show origin/main:.openbot-upstream.json
bun scripts/integrate-upstream.ts \
  --repository . \
  --output /home/sk/ipix-open-wt/ipi-1490-v127-candidate \
  --branch chore/ipi-1490-openbot-v1.2.7 \
  --base refs/remotes/origin/main \
  --baseline bf3c31dacafc23a3c93dc7776ccb673890c45921 \
  --upstream https://github.com/CopilotKit/OpenBot.git \
  --tag refs/tags/v1.2.7 \
  --commit 843b8029f210eee732b52f9458e4b23582111d44 \
  --checks ci
```

If the local integrator requires a local branch ref, use a clean source checkout with main equal to origin/main as described in the official guide; do not reset unrelated local changes. Inspect retained conflicts/report if it exits 2. The hosted alternative is the existing https://github.com/amoai-tech/ipix-open/actions/workflows/upstream-upgrade.yml (requires opt-in, and a properly scoped upgrade GitHub App for workflow changes). Do not create a second upgrade PR: reconcile the candidate into this branch preserving both histories and the preparation commit, then push normally. Never force-push.

PASS: candidate includes current main and verified upstream commit as ancestors; .openbot-upstream.json matches the accepted tag; config/ipix and all existing security/CI safeguards retained or explicitly reviewed.

## 2. Align runtime and migration policy — ADAPT

Destination: backend-images.env, Dockerfile.railway, release-policy.json, existing Compose/configuration tests.
References:
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.3 — four startup migrations, 0194–0197.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.4 — six startup migrations, 0198–0203; audit secret scrubbing and request limits.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.5 — three startup migrations, 0204–0206; optional versioned artifact storage and separate origin.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.7 — no additional migrations; desktop sign-in repair.
- https://github.com/CopilotKit/OpenBot/releases/download/v1.2.7/release-manifest.json — verify official immutable image references and publisher attestation following the upstream guide.

Use the release's actual image digest and coordinated frontend/backend versions. The upstream source checkout and Railway Dockerfile must agree. Review the database transition from 0193_ai_connections_privatemode to 0206_artifacts_collab; verify against actual manifest. Never assume a previous binary can recover a migrated database, and do not enable public artifact sharing or storage until separately approved. Use isolated synthetic storage and backup/restore; no production credentials or customer writes.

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
