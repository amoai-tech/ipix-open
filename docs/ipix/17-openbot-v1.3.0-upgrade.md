# OpenBot v1.3.0 upgrade: reconciliation report

> Historical v1.3.0 reconciliation evidence, not current upgrade instructions. Use [upstream automation](upstream-automation.md) and [IPI-1560](https://linear.app/amo100/issue/IPI-1560) for the proposed next upgrade.


Status: **candidate, not merged, not deployed.** Linear: IPI-1548.

This upgrade brings both halves of OpenBot to v1.3.0 in one change:

| | Before | After |
|---|---|---|
| Source baseline (`.openbot-upstream.json`) | v1.2.7, `843b8029f210eee732b52f9458e4b23582111d44` | v1.3.0, `7165e4020aebaf0b17558483e682bba416cb10b2` |
| Signed runtime (`config/openbot-runtime.json`) | v1.2.25 | v1.3.0, image `ghcr.io/copilotkit/openbot@sha256:3945ccf2…288d` |
| Database migrations | to `0319_support_access_goes_with_organization` | to `0322_item_work_conversation_index` |
| Managed Mastra harness | Core 1.82.0, CLI 1.38.0 | Core 1.82.0, CLI 1.38.0, Bun 1.4.5 (unchanged) |
| iPix Mastra pins (`agent-mastra`) | Core 1.89.0, CLI 1.43.0 | unchanged (IPI-1514); no downgrade |

The release policy for 1.3.0 supports upgrading from 1.2.25. The runtime cannot roll back past the
new migrations (`rollbackCompatible: false`), so recovery is a database backup restore.

## How it was done

1. `git merge v1.3.0` into `main` (1067 upstream commits, 7051 changed files). 40 conflicts: 35 both
   changed, 5 deleted upstream. This matches the device run recorded on IPI-1548.
2. Each conflict was resolved by keeping upstream and re-applying the iPix change on top (table
   below). Upstream deletions were accepted.
3. A three-way inventory (v1.2.7, v1.3.0, candidate) classified every upstream file.
4. The signed release files were copied from the device preflight; the manifest and provenance are
   byte-identical to the official v1.3.0 release assets.

## Reconciliation by folder

Exact means byte-identical to v1.3.0. Adapted means a reviewed iPix change on an upstream file. Held
means a byte-exact copy under `.github/upstream-held-workflows/` (see below). Missing means an
upstream file absent from the candidate.

| Folder | Upstream files | Exact | Adapted | Held | Missing | Status |
|---|---:|---:|---:|---:|---:|---|
| (root files) | 27 | 20 | 7 | 0 | 0 | PASS |
| `.claude` | 165 | 165 | 0 | 0 | 0 | PASS |
| `.github` | 32 | 30 | 2 | 0 | 0 | PASS |
| `.github/workflows` | 39 | 1 | 19 | 19 | 0 | PASS |
| `agent-*` (16 harnesses except Mastra) | 375 | 375 | 0 | 0 | 0 | PASS |
| `agent-mastra` | 13 | 8 | 5 | 0 | 0 | PASS |
| `api` | 101 | 97 | 4 | 0 | 0 | PASS |
| `app` | 6830 | 6822 | 8 | 0 | 0 | PASS |
| `assets`, `biome-plugins`, `tokens` | 19 | 19 | 0 | 0 | 0 | PASS |
| `desktop` | 575 | 571 | 4 | 0 | 0 | PASS |
| `docs` | 53 | 52 | 1 | 0 | 0 | PASS |
| `examples` | 54 | 54 | 0 | 0 | 0 | PASS |
| `extension` | 239 | 234 | 5 | 0 | 0 | PASS |
| `management-agent` | 48 | 47 | 1 | 0 | 0 | PASS |
| `mobile` | 1614 | 1614 | 0 | 0 | 0 | PASS |
| `scripts` | 453 | 447 | 6 | 0 | 0 | PASS |
| `shared` | 406 | 403 | 3 | 0 | 0 | PASS |
| `tests` | 86 | 82 | 4 | 0 | 0 | PASS |
| **Total** | **11119** | **11031** | **69** | **19** | **0** | **PASS** |

All 57 files upstream deleted are gone. 155 files are iPix-only (`config/ipix`, `docs/ipix`,
`services/ipix-planner`, `supabase`, iPix scripts and tests); all are kept.

The examples (`examples/business-intelligence`, `examples/fintech`) and every bundled Bot harness
are exact upstream reference copies. Nothing new was turned on.

### The 69 adapted files

Most are iPix changes that existed before and merged cleanly; the rest are the conflicts.

- **CI and workflows (21):** `ci.yml` and 18 other workflows run on GitHub's standard runners
  instead of CopilotKit's Depot runners. `ci.yml` keeps the iPix jobs (`ipix-release-pin`,
  `ipix-mastra-docker`, `ipix-supabase-local`) and the iPix `verify` rules. The signing workflows
  run only when called or dispatched. `desktop-upgrade.yml` keeps the iPix scope input and v1.1.2
  fallback, without a schedule. `upstream-upgrade.yml` and `.github/pull_request_template.md` stay
  iPix's (upstream's two closing template sections were added at the end). `ci-budgets.json` adds the
  iPix job budgets.
- **Selection of CI jobs:** `scripts/ci-changes.ts` adds the iPix Supabase and Mastra rules, and an
  `upgrade/upstream-*` branch runs everything.
- **Mastra (5):** iPix exact pins on upstream's v1.3.0 package; lock regenerated; Dockerfile on
  upstream's Bun 1.4.5 digest with the iPix user and preload.
- **API (4):** the account deletion sunset stays 2028-01-01 (`openapi.yaml`, `accounts.yaml`,
  `accepted-breaking-changes.md`); the client boundary allowlist keeps the iPix entry.
- **Compose:** upstream's restart wait, plus the iPix tenant package preflight that refuses to start
  (exit 78) when a `config/ipix` file is missing or empty, with tests.
- **Branding:** app tests read the product name from the app config instead of "OpenBot".
- **Kept as iPix's own:** `renovate.json` (no automerge), `shared/model-lock.json` keeps `o3`,
  `generate-app-config.ts` and `shared/harnesses.*` (the four recorded `localSourceExceptions`).
- **Root files:** `.gitignore` and `biome.json` take both sides; `AGENTS.md` puts upstream's "How we
  work" first, then the iPix rules.

## Held upstream workflows

v1.3.0 adds 22 workflows. 19 start on their own (schedule, push, pull request or after another
workflow) and run CopilotKit's operations: Depot runners, CopilotKit's Apps and secrets, automatic
reverts of `main`, superseding pull requests and release freezes. They are held, byte-exact, in
`.github/upstream-held-workflows/`, where GitHub does not run them:

`behind-upstream`, `bot-pr-canary`, `ci-sweep`, `commit-images`, `date-bomb`, `guards-sweep`,
`guards`, `main-is-green-sweep`, `main-is-green`, `main-red-revert`, `model-lifecycle`,
`release-freeze-check`, `release-freeze`, `release-note`, `runner-image-smoke`, `shuffled-tests`,
`supersede`, `timings-refresh`, `zizmor-advisories`.

`stop-run`, `mobile-update` and `release-signing` are active because they run only when called or
dispatched. `scripts/ipix-ci-policy.test.ts` now fails if a workflow that starts on its own appears
outside the reviewed list, or if a Depot runner label appears.

## Evidence

Run in a cloud checkout of the candidate:

| Check | Result |
|---|---|
| iPix and upgrade tests (12 files, incl. `ipix-upstream-check`, `ci-changes`, `ipix-ci-policy`, `compose`, `older-apps`) | PASS, 287 tests |
| `scripts/check-ipix-mastra-pins.sh` against `main` | PASS |
| `scripts/verify-ipix-release-pin.sh` | PASS (signature step checked on the device and in CI, see blockers) |
| `bun run format:check`, `lint`, `typecheck` | PASS |
| Planner tests and build (`services/ipix-planner`) | PASS, 45 tests |
| Mastra harness tests (`bun test agent-mastra/src`, from the root) | PASS, 73 tests |
| `tests/ipix-live-verifier.test.ts` | PASS, 9 tests |
| All upstream `scripts/` tests | Mostly pass; the CI-of-CI tests fail (see blockers) |
| Full `app`, `tests`, desktop, browser and Docker suites | NOT VERIFIED locally; left to CI |

## Blockers and known gaps

1. **Upstream "CI of CI" tests now pass on iPix's tree.** `scripts/ipix-workflows.ts` maps
   CopilotKit's Depot runner labels to GitHub's runners and tells the tests where each held
   workflow lives, so upstream's files stay held to upstream's rules. iPix's own scripts and
   workflows now retry every network call (`scripts/gh.sh`, `scripts/retry.sh`,
   `scripts/pull-image.sh`, `scripts/registry-retry.sh`, bounded `curl` retries), the upgrade
   publish jobs check their App key first, dead merge-queue paths are gone, and the new iPix
   workflows declare their API cost. Where iPix differs on purpose, the test says so: Desktop
   signing never starts from a pull request, the browser list runs one at a time, and OpenBot's
   own CopilotKit and AG-UI pins move with the OpenBot upgrade (Renovate proposes only the
   Planner's AG-UI pins, for review).
   Known gap: Create release PR (`release.yml`) dispatches `release-freeze.yml`, which iPix
   holds. iPix publishes no OpenBot release, so this matters only if iPix starts cutting its own.
2. **Signature verification was not re-run in the cloud.** The cloud container cannot reach the
   Sigstore trust roots. It ran on the device (IPI-1548) and runs again in the `ipix-release-pin`
   CI job.
3. **Native database recovery passed locally on 20 Dec 2026.** Run
   `bash scripts/ipix-native-recovery.sh` with the pinned v1.2.25 and v1.3.0 OpenBot
   images and the Compose pgvector image already cached in local Docker. The script uses
   a disposable loopback-only database, verifies the three new migration hashes, reruns
   the upgrade, then restores the pre-upgrade dump into a second database and checks
   the original history and a synthetic row with v1.2.25. Real tenant data remains untested.
   Run `bash scripts/ipix-supabase-local-smoke.sh` separately for iPix Auth and RLS.

## Upstream issues and pull requests checked (19 Dec 2026)

| Upstream item | Applies to iPix? | What we did |
|---|---|---|
| [#4350](https://github.com/CopilotKit/OpenBot/pull/4350) retry stalled GitHub connections, cache Bun | Yes, already in v1.3.0 | iPix's own files now follow the same rule |
| [#4139](https://github.com/CopilotKit/OpenBot/pull/4139) Orval 8.45.0 to 8.53.0 (security finding) | Yes, but only on upstream `main`, after v1.3.0 | Not taken now: it regenerates every API client. Take it with the next release (or as its own PR). Orval is a build tool, not shipped code |
| [#4363](https://github.com/CopilotKit/OpenBot/pull/4363) Node security updates | Only Desktop's bundled Node and the LangGraph TS image, after v1.3.0 | Not used by iPix's Railway runtime; take with the next release |
| [#4353](https://github.com/CopilotKit/OpenBot/pull/4353) database upgrade policy | Yes | `release-policy.json` already lists upgrades from v0.3.0 to v1.2.25 and 33 starting migrations, so the "empty arrays" concern does not apply |
| [#4357](https://github.com/CopilotKit/OpenBot/pull/4357) releases from release branches, no main freeze | Yes, on upstream `main` after v1.3.0 | Removes the release freeze, which also closes the `release.yml` gap above. Take with the next release |
| [#3946](https://github.com/CopilotKit/OpenBot/issues/3946) and other flaky browser tests (as reported; not opened from here) | Maybe | WebKit measured 139 ms for provider disconnect in CI. Three focused reruns passed locally with the original 100 ms limit. Recheck CI before merge. |
| [#3902](https://github.com/CopilotKit/OpenBot/pull/3902), [#4267](https://github.com/CopilotKit/OpenBot/pull/4267) CI cost ideas (as reported; still open upstream) | Not yet | Do not import unmerged changes |

## Before merge

- [ ] Required CI green on the current head, including `ipix-release-pin`.
- [ ] Decision on the upstream CI-of-CI failures (runner policy, held workflows).
- [x] Local migration test from 0319 to 0322 and backup recovery passed.
- [ ] A person reviews the adapted files and approves this exact head.

## After merge (each needs human approval)

- [ ] Back up the production database.
- [ ] Deploy the pinned v1.3.0 image to staging, then production; run `post-deploy-verify`.
- [ ] Confirm Planner, sign-in, organization isolation and approvals on the live app.

## Rollback

Before deploy: revert the merge. After deploy: the new migrations do not roll back, so restore the
pre-upgrade backup and redeploy the v1.2.25 image (`previousRuntimeVersion`).

## References

- OpenBot v1.3.0: https://github.com/CopilotKit/OpenBot/releases/tag/v1.3.0
- Release policy: `release-policy.json`, `docs/api-and-migrations.md`
- Runbooks: [upstream-automation.md](upstream-automation.md), [mastra-upgrades.md](mastra-upgrades.md)
- Previous upgrade: [upgrade-v1.2.7.md](upgrade-v1.2.7.md)
