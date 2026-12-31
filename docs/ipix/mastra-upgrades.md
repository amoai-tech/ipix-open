# Managed Mastra upgrades (IPI-1514)

Renovate proposes changes; GitHub Actions validates them; people approve merges and separately authorize deployment. This is the managed harness, not the vendor OpenBot image. It does not register the iPix Planner or change production routing. This describes the current harness, not the approved target. For future native iPix registration follow [ADR 001](adr/001-migrate-ipix-into-openbot.md): preserve the separate iPix module and minimal registry imports across Renovate and upstream sync; certify the signed extended image and all agent isolation gates before changing the runtime pin.

## How it works

1. **Dependency updates — ADAPT.** Reuse the installed Renovate App and [Open-mde's exact configuration](https://github.com/amoai-tech/Open-mde/blob/d874dada75b6eab8d79fdb19b0f0b8fcc1b1a48f/renovate.json) in `renovate.json`. Keep upstream action SHA pinning, disable inherited auto-merge, enable the dashboard and restrict Bun updates to the managed Mastra package family. Wait three days for routine updates; review urgent security fixes separately. The deny rule precedes the scoped allow rule because Renovate merges all matching rules in order (later settings override earlier ones). Grouping is not proof of compatibility; the lockfile and tests decide. [Bun manager](https://docs.renovatebot.com/modules/manager/bun/), [release age](https://docs.renovatebot.com/key-concepts/minimum-release-age/), [strict validator](https://docs.renovatebot.com/config-validation/).
2. **Compatible runtime — ADAPT.** [Open-mde PR #57](https://github.com/amoai-tech/Open-mde/pull/57/files) → managed package, provider-env.ts and Dockerfile. Update only the owned harness: Core 1.87.0 and CLI 1.41.0; preserve existing direct provider versions. Mastra CLI's installed peer range accepts the chosen Core. Use Bun 1.4.3 and frozen install. The known empty-provider URL failure reproduced in iPix; normalize before imports and preload before the installed CLI. Never copy MDE-specific agents, routing, credentials or tenant flags. [Official Mastra migration guidance](https://mastra.ai/reference/migrations/upgrade-to-v1/overview).
3. **Required CI — ADAPT.** [Open-mde smoke](https://github.com/amoai-tech/Open-mde/blob/d874dada75b6eab8d79fdb19b0f0b8fcc1b1a48f/scripts/mde-mastra-docker-smoke.sh) → iPix smoke, native server only. The CI selector triggers the dedicated Docker job for harness, provider, Renovate and smoke changes; verify fails if that selected job does not pass. No customer data, network, persistent volumes or real keys in the smoke. Existing source tests exercise tool continuation and provider behavior; the smoke tests the exact built runtime, private token denial and expected roster.
4. **Coordinate OpenBot — REFERENCE.** [Official upstream upgrades](https://github.com/CopilotKit/OpenBot/blob/v1.2.11/docs/upstream-upgrades.md). Keep PR #26's trusted integration flow; the CI pin guard rejects a wildcard or a downgrade of the managed package family relative to the PR base. Review any upstream changes to the Renovate configuration or guard itself. Do not automatically resolve merge conflicts or change the official Railway image digest to claim a new managed runtime.
5. **Model evidence and deployment.** Keep the existing model-lock workflow; run live provider compatibility through approved QA credentials and regenerate shared/model-lock.json only from real results, never from a guessed version. Follow IPI-1491/1492/1493 for native service deployment, end-user identity and cross-tenant tests. A shared service token is not end-user authorization. The current Railway Dockerfile does not deploy this standalone harness; do not activate it until approved runtime and database recovery gates pass.

## Live provider evidence

The approved initial test scope is OpenAI and NVIDIA. Use the existing native
`scripts/model-compat.ts` comparison for OpenAI: compare published and source
images, run `guard`, then regenerate the lock with `lock` from actual results.
The native lock builder preserves earlier entries for providers that did not
run; that preservation is not new compatibility proof for those providers.
Do not classify NVIDIA as an OpenAI, Anthropic or Google model-lock result.

For NVIDIA, reuse the existing OpenAI-compatible Chat Completions route with
`BOT_PROVIDER=openai`, a catalog-listed NVIDIA model, and
`OPENAI_BASE_URL=https://integrate.api.nvidia.com/v1`. Supply the approved NVIDIA
credential as the harness's `OPENAI_API_KEY` only for that isolated test
process. Use loopback-only disposable containers and synthetic prompts; keep
credentials local, never in command arguments, logs or committed files.
See [NVIDIA NIM API reference](https://docs.nvidia.com/nim/large-language-models/reference/api-reference).

Initial comparison: 32 OpenAI models passed on each image (64/64 calls,
zero failed or skipped); Core 1.82.0 versus 1.87.0. The native guard passed and
regenerated the lock. Anthropic and Google entries remain unchanged and are
not newly verified. NVIDIA catalog access succeeded but inference returned
HTTP 403; neither image produced the expected response. Restore authorized
NVIDIA inference access before certifying that provider. Do not change
production provider routing as part of this PR.

## NVIDIA compatibility evidence — 2026-12-30

Historical local QA, not release certification: reported source revision
`788a13c40b01ea45c4ccdfe1cf826f6827d22231`, Mastra Core 1.91.0,
CLI 1.44.1, model `nvidia/nemotron-3.5-lightning-30b-a3b`.
The retained local log has SHA-256
`87b21303b07d87d9f8a6914cf757f9bfe33e0e12b60e8d07a746e55f2f4e6c33`.
Eight HTTP 200 responses and passing tool execution, continuation, cancellation,
recovery and guidance assertions were observed. The runner uses a local QA
proxy and synthetic fixtures; this is not deployed-image or tenant-isolation proof.
The log does not independently attest its source revision or installed versions.

Do not import these results into the upstream model lock: the shared source
harness and private iPix image use the same Dockerfile and dependency lock.
The upstream lock records clients per harness, not per provider. NVIDIA QA
cannot refresh OpenAI or other provider records. Six Mastra source files changed
since the reported QA revision. Current-release live compatibility remains
unverified; preserve the native stale-client gate and existing provider records.

## Verify

- `bun install --frozen-lockfile` (root and agent-mastra, Bun 1.4.3)
- `bun test agent-mastra/src/mastra/index.test.ts scripts/ci-changes.test.ts scripts/ipix-ci-policy.test.ts scripts/ipix-mastra-policy.test.ts scripts/ci-budgets.test.ts api/client-boundary.test.ts`
- `npx --yes --package=renovate@45.15.3 renovate-config-validator --strict --no-global renovate.json`
- `bash scripts/check-ipix-mastra-pins.sh`
- `docker build -f agent-mastra/Dockerfile -t ipix-mastra:ci-smoke .`
- `bash scripts/ipix-mastra-docker-smoke.sh ipix-mastra:ci-smoke`

PASS before merge: exact-revision hosted CI, runtime smoke and model compatibility evidence, review effective Renovate policy, independent human approval. After approved merge verify the App dashboard and first bot PR; no automatic merge. Deployment requires separate evidence. No production data or secrets should be used for local tests.

### Independent NVIDIA QA evidence validation

The QA-only provider registration and evidence validator live in
`agent-mastra/test/qa/qa-nvidia-evidence.ts`. The existing live runner reuses
the registered endpoint and model. The validator checks provider identity,
exact expected revision and Core version, live mode, successful exit and
required scenario coverage. It validates record consistency, not provenance:
the existing live runner now emits a scoped JSON record after successful assertions and cleanup, using the clean Git revision and installed Core version. Independent verification of the actual run is still required. The historical log is not promoted to a certification record.
This module does not update the upstream model lock or certify its providers.

### Independent runtime dependencies

Native OpenBot uses `agent-mastra/package.json` and `bun.lock`. The private iPix image selects `ipix-mastra-runtime` with the Docker build argument `MASTRA_DEPENDENCIES`. Both build the same canonical `agent-mastra/src`. Private live QA copies committed source and tests into an ignored workspace using `scripts/prepare-ipix-mastra-qa.sh`, installs the private frozen lock, and verifies both NVIDIA models against that revision and lock. Each model has a 15-request cap. Upstream model certification remains independent.
