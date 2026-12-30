# IPI-1552 — Native Planner registration: patch and provenance record

Status: patch prepared and tested locally; **no signed iPix image has been published**. Nothing here is activated anywhere.

## Baseline and patch
- Upstream: OpenBot v1.3.1, commit `78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5` (`agent-mastra/` at that tag).
- Patch against it: `ipi-1552-native-planner-registry.patch`, generated with `git diff --binary --full-index <baseline> HEAD -- agent-mastra`. It reconstructs the complete tracked `agent-mastra/` subtree (49 changed files), including Dockerfile, dependency pins, registry, provider settings, request options, verified costs, reasoning compatibility, all iPix modules and their tests, QA helpers and TypeScript configuration. The patch is scoped to this subtree; it is not a whole-distribution patch. SHA-256: `95a78af1324ebabe2fae0807b109c593be903f1eaf03e1678139f1df9b8e4b1a`.
- `index.ts` registers the optional Production Planner and Production Assistant, preserves the connected-Bot credential gate, and imports the included provider, request-option and verified-cost modules. The default roster remains `openbot` alone. No runtime behavior is changed by regenerating this record.
- Reconstruction verification uses the recorded baseline and compares the resulting subtree with the reviewed source. See `scripts/ipix-mastra-patch.test.ts`. Native Git reference: https://git-scm.com/docs/git-apply.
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
