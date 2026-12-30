# IPI-1552 — Native Planner registration: patch and provenance record

Status: patch prepared and tested locally; **no signed iPix image has been published**. Nothing here is activated anywhere.

## Baseline and patch
- Upstream: OpenBot v1.3.1, commit `78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5` (`agent-mastra/` at that tag).
- Patch against it: `ipi-1552-native-planner-registry.patch`, regenerated from that tag; applied to the four upstream files it reproduces them exactly (touches `agent-mastra/src/mastra/index.ts`, `package.json`, `bun.lock`, and adds `agent-mastra/src/mastra/provider-env.ts`, which v1.3.1 does not have). SHA-256 of the patch file is recorded in the pull request, not here, because it changes with every commit.
- `index.ts`: extracts the existing model resolver as `runModel` (same behaviour), registers a second agent `production-planner` only when `IPIX_PLANNER_ENABLED` is `true` (default: `openbot` alone, because OpenBot's New Bot form connects to a Mastra server that runs one agent) and adds its gate to the middleware. It also imports `./provider-env` (the provider endpoint settings, IPI-1514, a new file in the patch) and carries the connected-Bot credential check from PR #94 (`CONNECTED_BOT_TOKEN`, Bearer parsing, refused when it equals the managed token). New Planner code lives in `agent-mastra/src/mastra/ipix/`; the provider settings are the one new file outside it.
- `package.json` / `bun.lock`: replaces the `*` ranges with exact versions (`@mastra/core` 1.91.0, `mastra` 1.44.1, `@mastra/client-js` 1.66.1, both AI SDK providers), declares `zod` 4.6.7 and `@mastra/deployer` 1.91.0 exactly, and adds `packageManager` `bun@1.4.5`. The lockfile includes the managed Mastra runtime upgrade.

## Vendor image checked (not modified)
- Managed Mastra image `ghcr.io/copilotkit/openbot-agent-mastra@sha256:95d4d03c9df2f4334ca72c7cf17bb48ee3b29562e94a76d0577e8464f9369ddc`.
- Keyless SLSA provenance verified with cosign against the CopilotKit/OpenBot GitHub Actions identity. The repository's key-based check does not apply to this image (it is certificate-signed).
- Vendor-mode smoke test (`scripts/ipix-mastra-docker-smoke.sh <image> --vendor-runtime`) passes for the OpenAI and Anthropic providers: roster is `openbot` only.

## iPix image
- `agent-mastra/Dockerfile` builds; the smoke test covers both rosters: the default run expects `openbot` alone, and the run with `IPIX_PLANNER_ENABLED=true` expects `openbot, production-planner` with the Planner stream refused (403) without a grant. This is a local, unsigned build.
- **Gap:** this repository has no workflow that publishes or signs an iPix-owned Mastra image. The existing `images.yml` and `publish-release.yml` publish a whole release from a release branch and would need a reviewed release pull request; `config/openbot-runtime.json` also pins the vendor Mastra image. Publishing and signing a derivative therefore needs a separate decision (publisher identity, registry, and how the pin is changed). Until then the vendor image stays the only signed Mastra artifact.

## Not covered
Customer identity (IPI-1504), tenant isolation (IPI-1492), approval and persistence (IPI-1495), staging deployment.

## Adapted upstream examples (reference commits)
- CopilotKit/OpenBot `examples/business-intelligence` (eval harness): last change to that path `135f4403f2cbcc67a6ce9b5fa78458848cedf9ce`.
- mastra-ai/mastra `templates/template-genui-data-explorer`: last change to that path `2c961e5c1350bb77675e1f59d0b84b91ae918dd5`.
