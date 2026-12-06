# iPix upstream upgrade automation (IPI-1490)

This change hardens the existing OpenBot integration; it does not upgrade the source version, deploy, or migrate production.

## Operator sequence

1. Review the active repository ruleset and App installation in GitHub. Restrict the installation to this repository and permissions to Contents, Pull requests, Workflows (write) and Metadata (read). Remove unrelated access and any upgrade-App bypass. Only one admin collaborator was visible during inspection; establish an independent human reviewer before enforcing one approval without a lockout. Keep required `verify`, strict up-to-date checks, resolved conversations and no force pushes. Do not weaken the current rule.
2. Merge this automation change only after full CI and human review. Keep the Railway service from deploying unapproved main pushes. Wait-for-CI alone is not a backup or human deployment gate.
3. Enable `OPENBOT_UPSTREAM_AUTO_CHECK=true` only after the App token and independent PR review controls are proven. All three upgrade stages share the configured owner/repository and validate it against the trusted main record (case-insensitive, plain name or canonical HTTPS GitHub record). Overrides cannot bypass that record or its commit. Remove the first-integration bootstrap variable `OPENBOT_UPSTREAM_COMMIT` after recording the baseline. A stale value fails closed with an explicit error in both jobs; remove it or set it to the trusted recorded commit, then manually retry the failed release. The release provenance gate remains pinned to the official OpenBot signer. The daily detector uses GitHub's release API, numeric version comparison and verified Git tag. It skips current/older releases, open upgrade PRs, active upgrade runs and previously attempted tags within the latest 100 runs. Retry failed candidates by deliberately dispatching the existing upgrade workflow; never resolve conflicts automatically.
4. The publishing job independently reads the baseline from trusted main, checks the exact upstream tag, recomputes the clean merge and rejects stale candidates or changes to config/ipix. It has only a read-only default token; the scoped App is the only publishing credential. Full CI is selected for same-repository upgrade branches.
5. Upgrade PRs must align package.json, backend-images.env, release-policy.json, .openbot-upstream.json and Dockerfile.railway with the official release. The required CI gate verifies the attested upstream manifest, version, migration target and image digest. A clean merge can still need operator edits and review to align release pins; CI must fail until they agree.
6. Before deployment, record actual running Railway fork SHA, native database starting schema, an independently verified backup, isolated migration/restore proof, and human approval. Railway refused a manual backup on this workspace because backups require Pro. No backup or schedule was created. Use an approved logical PostgreSQL backup/restore procedure or eligible managed backup entitlement; do not expose credentials or run migrations against iPix business Supabase.
7. Run the manual Verify live iPix release workflow from main after an approved deployment. It verifies public health, upstream release identity and anonymous access; it does not prove the Railway fork SHA, signed-in workflows, entitlement or isolation. Separately certify the exact Railway deployment, Google login, both fashion coworkers, refresh/restart persistence, approval and two-account isolation with isolated test identities. Never test destructive actions on real customers.

## Verification

- `bun test tests/ipix-upstream-check.test.ts tests/upstream-upgrade-checks.test.ts tests/upstream-upgrade-publish.test.ts scripts/ci-changes.test.ts scripts/ipix-ci-policy.test.ts tests/ipix-default-package.test.ts tests/ipix-tenant-package.test.ts`
- `bash scripts/verify-ipix-release-pin.sh` (requires GitHub CLI access to official public release and provenance).
- `bash scripts/check-ipix-railway-image.sh` (build and inspect; no customer data).
- `bash scripts/verify-ipix-live.sh` (currently fails closed: /release returns 404).

## References used

- ADAPT https://github.com/CopilotKit/OpenBot/blob/v1.2.11/.github/workflows/upstream-upgrade.yml — preserve isolate/publish split; use pinned App token v3.4.0, never execute candidate in publisher.
- ADAPT https://github.com/CopilotKit/OpenBot/blob/v1.2.11/scripts/integrate-upstream.ts — preserve clean-merge verification; reject stale main and customer configuration changes. Verify real Git repositories in tests.
- ADAPT https://github.com/CopilotKit/OpenBot/blob/v1.2.11/docs/upstream-upgrades.md — verify signed release manifest and matching image, no automatic migration or restore.
- REFERENCE https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows — daily detector and dispatch; only trusted detector gets actions:write.
- REFERENCE https://github.com/actions/create-github-app-token — scoped App token, no personal token fallback.
- REFERENCE https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets — native approval enforcement; no custom bypass.
- REFERENCE https://docs.railway.com/volumes/backups and https://docs.railway.com/deployments/github-autodeploys — external operator gates; no production deployment from this PR.

Tracking: https://linear.app/amo100/issue/IPI-1490
