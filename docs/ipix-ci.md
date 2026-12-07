# iPix OpenBot CI — web-first development

The iPix fork uses standard GitHub-hosted runners. The inherited CopilotKit
larger-runner labels are not required. Native desktop code remains supported,
but packaging and release operations do not run on ordinary web PRs.

| Work | Automatic policy | On demand / release |
| --- | --- | --- |
| Core CI | PRs and main; Linux startup, existing change detection, tests, builds, API, browser and verification | CI → Run workflow with cross_platform_startup for Windows/macOS; full-ci label for component Dockerfiles |
| Security scanning | Workflow/action changes and the existing security schedule | Existing security workflows remain |
| Desktop | Linux native regression and existing Docker live tests when desktop inputs change, including shared harness catalogue | Desktop → Run workflow for complete Mac, Windows and Linux installers |
| Desktop upgrade | Previous-release check on native Rust tree, Compose, backend image or release-policy changes; no nightly run | Desktop upgrade → Run workflow; previous release by default, full release window optional |
| Model lock | Same-repository PRs with model/client or compatibility implementation/lock changes; workflow-only edits do not invoke model providers | Model lock → Run workflow to probe one retained framework, or existing local CLI; no new provider credentials |
| macOS signing | Release tags only | Explicit dispatch, protected signing environment |
| Windows signing | No ordinary PR run | Release workflow dispatch or explicit dispatch, protected signing environment |
| Contributor scheduling, upstream model refresh and downloads sync | No scheduled runs | Files remain; upstream-only repository guards stay in place |

## References mapped to changes

- [GitHub hosted runner labels](https://docs.github.com/en/actions/reference/runners/github-hosted-runners):
  use ubuntu-latest, windows-latest/windows-2025, macOS labels and the existing
  Arm64 runner in workflow runner fields. Do not copy organization-specific runner names.
- [Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax):
  use workflow_dispatch for historical upgrades, cross-platform startup, model probes and packaging; use conservative PR path filters for upgrade dependencies; keep release
  reusable workflows and signing environments. Do not add secret-bearing PR triggers.
- [Concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency):
  CI and Desktop group by workflow and PR ref, or main commit; a new PR push
  cancels its own obsolete run without cancelling a different PR.

- [GitHub self-repository syntax](https://github.blog/changelog/2026-07-30-reference-same-repository-actions-with-self-repository-syntax/): retain `$/` for same-commit actions and reusable workflow calls. Older actionlint 1.7.12 does not recognize this supported syntax; GitHub-hosted runs and current zizmor are authoritative.

## Release and review gates

- Confirm the current-head CI verify check actually runs on a standard runner.
- For desktop inputs, confirm native core and applicable live jobs ran; a skipped
  package build is intentional, not proof of macOS/Windows installer compatibility.
- Actual releases always verify Windows/macOS startup: full CI opts in, or the reuse path runs just the missing startup checks before publishing. Ordinary PRs/main stay Linux-only.
- Before shipping a desktop release, explicitly run the applicable upgrade and
  all-platform packaging checks, then retain the protected signing flow. Inspect
  the previous-release test output: no available earlier release is not a tested upgrade. Previous-release validation before the first iPix release uses the ADR-pinned upstream v1.1.2 baseline and verifies its tag and release assets. Historical window validation still requires published iPix releases. A failed baseline lookup fails the check; do not count a skipped upgrade as proof.
- For model changes, verify selected engines and actual provider calls; missing
  provider secrets are skipped, not evidence of compatibility.
- For Dockerfile changes request full-ci and verify the component build job.
- Existing queued runs retain their old workflow definitions. After merge, review
  obsolete queued runs before cancelling or rerunning on a new commit.
- Require CI / verify in repository branch rules when the new checks are green.
  No branch protection, secrets, billing settings or deployed application state
  are changed by this PR.

Rollback: revert the workflow PR. Reverting restores the previous trigger policy
and runner labels, which must be available before restarting old checks.

## Selective browser checks — routine pull requests

The three browser jobs have independent last-success baselines. A successful
Chromium run is no longer invalidated just because the WebKit or desktop job
has not passed on the same commit. Never count a skipped job as a successful
baseline.

| Changed input (after a proven baseline) | Full Chromium | Full WebKit | Desktop setup | Python matrix |
| --- | --- | --- | --- | --- |
| Web dashboard code | Yes | Yes | No | No |
| Isolated Mastra implementation | Yes (conservative) | No | No | No |
| Native desktop implementation | Yes (conservative) | No | Yes | Only when Python/Compose inputs change |
| Shared code, root lockfile or CI policy | Yes | Yes | Yes | Shared/CI/lockfile inputs: yes |
| Browser test alone | Changed-file runner, both declared engines | Targeted | Targeted if desktop test changed | No |
| Python harness code | Existing applicable code gates | Existing applicable code gates | No | Yes |

Source changes with no successful baseline still run the applicable full jobs;
unknown inputs remain conservative. The existing changed-file runner covers
changed browser tests independently of full browser jobs, including when
the same full job is selected. The fixed full lists may not contain a changed
test; conservatively allow duplicates rather than lose coverage. The required
verify job also rejects a selected changed-files job that skips. The full-ci label, main CI,
manual certification and release calls retain full coverage. No test files,
security checks, production authorization checks or branch protections are
removed. The Python matrix remains grouped for shared or Python changes;
per-framework selection is a separate optimization.

Implementation references:

- Destination `scripts/ci-changes.ts` — **ADAPT** the pinned OpenBot
  v1.2.2 selector: https://github.com/CopilotKit/OpenBot/blob/bf3c31dacafc23a3c93dc7776ccb673890c45921/scripts/ci-changes.ts
  (CI_RULES, decideSuite). Reuse first-parent successful-check provenance;
  split browser outputs and preserve independent targeted tests. Do not
  replace trusted baselines with an arbitrary label or accept skipped runs
  as proof. Verify the selector regression tests.
- Destination `.github/workflows/ci.yml` — **ADAPT**
  https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-jobs-with-conditions
  (jobs.<job_id>.if) and
  https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-jobs
  (needs, always()). Keep the required workflow active, route each browser
  output to its own job, and fail verification if a selected browser job
  skips or the selection output is missing. Do not use workflow-level
  path filters for the required check or continue-on-error. Verify the
  actual verify shell with successful, failed, cancelled and skipped cases.

Checkpoint: the policy tests pass, shared/unknown inputs retain checks,
and a test-only PR can reuse independent green baselines. Measure actual
hosted duration after integration; 3–5 minutes is a target, not a guarantee.

### Pre-merge browser stability and coverage

The previous PR run failed reply-toolbar spacing (78px vs 2px) and two
Thinking timings (233ms and 236ms vs 200ms). Keep those assertions unchanged.
Run the two affected files serially before the two-worker batch on the iPix standard ubuntu-latest runner (TEST_WORKERS=2),
using the same pinned Playwright image. This is a resource-isolation change,
not proof that renderer crashes or genuine latency regressions are impossible.
Reference: https://playwright.dev/docs/ci — prioritize reproducible worker
allocation; adapt that principle to the existing Bun browser command, not a
new test runner. Check both engines, preserve the complete file inventory,
and require the hosted workflow to pass.

The selector also schedules changed browser files when a full job is selected,
including full-ci PRs and ordinary missing-baseline cases. A selected targeted
job must succeed, and verify.needs must be an actual dependency array. This
intentionally permits some duplicate execution when a changed file is already
in a full list. Future improvements should measure duplicate execution before
introducing a separate inventory or rewriting the selector.
