# OpenBot v1.4.5 upgrade: reconciliation report

Status: **ready for review, not merged, not deployed.** Linear: [IPI-1592](https://linear.app/amo100/issue/IPI-1592).
Rules: [upstream automation](upstream-automation.md) and [upstream upgrades](../upstream-upgrades.md).

| | Before | This branch |
|---|---|---|
| OpenBot source | v1.3.1, `78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5` | v1.4.5, `59e0cf7ec7142c917612fca52ab592ad85a42227` |
| Signed runtime | v1.3.1 | v1.4.5, `ghcr.io/copilotkit/openbot@sha256:8dcf055c81049ac29dbaddb1f640f907561a12a65b438ed2118ca1f708562f9d` |
| Database | 0323 | 0353, once the v1.4.5 runtime starts |
| iPix Mastra | 1.91.0 | 1.91.0 |

Going back after the database change means restoring a backup.

## File check

Every v1.4.5 file compared with this branch. Exact: the same bytes. Adapted: OpenBot's file with an
iPix change. Held: an exact copy in `.github/upstream-held-workflows/`, which GitHub does not run.

| Folder | OpenBot files | Exact | Adapted | Held | Left out |
|---|---:|---:|---:|---:|---:|
| (root files) | 28 | 18 | 10 | 0 | 0 |
| `.claude` | 177 | 164 | 5 | 0 | 8 |
| `.github` | 35 | 29 | 6 | 0 | 0 |
| `.github/workflows` | 43 | 1 | 23 | 19 | 0 |
| `agent-mastra` | 14 | 7 | 7 | 0 | 0 |
| Other `agent-*` | 366 | 364 | 2 | 0 | 0 |
| `api` | 104 | 95 | 9 | 0 | 0 |
| `app` | 7021 | 7005 | 16 | 0 | 0 |
| `desktop` | 815 | 809 | 6 | 0 | 0 |
| `docs` | 54 | 52 | 2 | 0 | 0 |
| `extension` | 240 | 233 | 7 | 0 | 0 |
| `management-agent` | 52 | 51 | 1 | 0 | 0 |
| `mobile` | 1645 | 1645 | 0 | 0 | 0 |
| `scripts` | 475 | 426 | 49 | 0 | 0 |
| `shared` | 419 | 416 | 3 | 0 | 0 |
| `tests` | 91 | 86 | 5 | 0 | 0 |
| `assets`, `biome-plugins`, `examples`, `plans`, `tokens` | 80 | 80 | 0 | 0 | 0 |
| **Total** | **11659** | **11481** | **151** | **19** | **8** |

- The 8 left out are skill files iPix retired on purpose (`.claude/skills/EMIL-SKILLS-README.md`).
- No iPix file was lost. All 14 files OpenBot deleted are gone.
- The files both sides changed and Git merged by itself were compared: the iPix change is the same
  before and after.

## The 20 conflicts

| Files | How it was settled |
|---|---|
| 14 workflows | OpenBot's file and its new time limits, on iPix's standard GitHub runners. Kept: iPix's jobs, release tags read from CopilotKit/OpenBot, and the publish approval in `upstream-upgrade.yml` |
| `biome.json`, `skills-lock.json` | Both sides' entries |
| `desktop/scripts/signed-build.test.ts` | OpenBot's new imports, with iPix's runner names |
| `desktop/src-tauri/src/upgrade_release_tests.rs` | iPix's helper and OpenBot's new database password test |
| `extension/README.md` | OpenBot's text, with the end date iPix's API description states |
| `mobile/tests/isolated/push-everywhere.check.ts` | OpenBot's. Its new test replaces iPix's fix for the same chance failure |

## Changes OpenBot's new CI rules needed

- iPix's own checkouts have a limit and a second try, and git gives up on a silent connection.
- `ipix-mastra-image.yml` pushes through OpenBot's `push-image` action.
- The release policy check no longer makes a partial fetch.
- Four new workflows (`guest-image`, `native-live`, `native-part-publish`, `release-guest-test`) are
  kept with standard runners. None starts by itself: `release-signing.yml` calls one, and OpenBot's
  tests read them. They need keys iPix does not have.

## Release signature

The manifest, source archive, server image and Mastra image were each verified against OpenBot's
published signatures, and `scripts/verify-ipix-release-pin.sh` passes. A changed manifest was refused.

`scripts/prepare-ipix-runtime.sh` could not write the five signed files here: it first checks the old
runtime against the source, which has already moved. Its own steps were run one by one instead. The
Mastra image's proof came from the image registry, not GitHub's API.

## Database upgrade and recovery

`bash scripts/ipix-native-recovery.sh` passes, on synthetic data. It uses the signed images and the
PostgreSQL 16 inside them, as on Railway. It used to use the Compose database, which is PostgreSQL 17.

| From | Upgrade to 0353 | Back from the backup |
|---|---|---|
| v1.2.25 (0319), last recorded in production | PASS | PASS |
| v1.3.1 (0323), last recorded on staging | PASS | PASS |

Each run opens the old data volume with the new image, migrates twice, and compares every row of all
259 tables before the upgrade, after it and after the restore. It also checks the two migrations that
move data (0325 and 0353). A run with one changed row fails.

The upgrade adds about 6 MB to the volume on this data (110 MB to 116 MB).

The old image cannot run on the upgraded database, so going back means restoring the backup and losing
what was written after it.

## Risk review

| Risk | Result | Evidence |
|---|---|---|
| Database upgrade and recovery | PASS (local) | The section above |
| Wrong or unsigned image | PASS | Signatures here and in CI, `iPix release image provenance` |
| Docker build | PASS (CI) | The same check builds the Railway image and starts the Mastra image |
| Unauthorized writes, other companies' data | PASS (CI) | `iPix Supabase local replay`: two companies, removed members, forged and app tokens |
| Approval bypass and replay | PASS (CI) for iPix records | The same check: stale, forged, repeated and Bot approvals are refused |
| Skip approvals, new in v1.4 | Check on staging | [railway.md](railway.md#approvals-after-openbot-v145) |
| Duplicate bookings | PASS (CI) | The same check, with two requests at once |
| Mastra versions and sign-in tokens | PASS (CI) | `iPix Mastra Docker runtime`: Core 1.89.0 and 1.91.0, vendor 1.82.0 |
| New workflows that publish | PASS | None starts by itself; the publishing jobs run only in CopilotKit/OpenBot |
| Browser tests | See the checks on the pull request | CI runs them now that it is not a draft |
| Full server start, sign-in, NVIDIA, connected apps, conversations after a restart | NOT VERIFIED | They need a CopilotKit licence and staging |

Known problem, fixed by iPix: v1.4.5's approval card showed only the old value of a change (IPI-1556).
iPix's build overlays both approval components and the shared formatter so that current and requested values, including explicit empty arguments, show; see
[Native screens](native-screens.md#approvals-show-the-old-and-the-new-value). iPix records are still
approved on their own review page.

## Still to do

1. Get every required check green, browser tests included, then ask for approval to merge.
2. After the merge, with approval: back up staging, deploy, and check the NOT VERIFIED row.
3. Back up production and deploy, with separate approval.

Railway, read on 31 December 2026 without changing it:

| Found | Why it matters | Fix, with the owner's approval |
|---|---|---|
| Production holds 10 manual backups, the most Railway allows | The backup before the upgrade would be refused | Delete one old backup |
| Neither production nor staging has a backup schedule | The newest backups are from 24 and 27 December | Turn on daily and weekly |
| A copy restored on 21 December still runs in production, with the same variables | It makes 53 to 80 AI calls a day of its own | Remove it |
| The AI provider refused 28% of staging's calls with 429 since 29 December | Runs fail when the retries run out, and checks on staging look broken | Raise the provider's limit, or test with fewer calls at once |

Production's volume is 500 MB with 163 MB used, so the database upgrade fits. The recovery gate in
[railway.md](railway.md#recovery-gate) now lists these checks.
