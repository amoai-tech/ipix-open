# Managed Mastra upgrades (IPI-1514)

Renovate proposes changes; GitHub Actions validates them; people approve merges and separately authorize deployment. This is the managed harness, not the vendor OpenBot image. It does not register the iPix Planner or change production routing.

## How it works

1. **Dependency updates — ADAPT.** Reuse the installed Renovate App and [Open-mde's exact configuration](https://github.com/amoai-tech/Open-mde/blob/d874dada75b6eab8d79fdb19b0f0b8fcc1b1a48f/renovate.json) in `renovate.json`. Keep upstream action SHA pinning, disable inherited auto-merge, enable the dashboard and restrict Bun updates to the managed Mastra package family. Wait three days for routine updates; review urgent security fixes separately. The deny rule precedes the scoped allow rule because Renovate merges all matching rules in order (later settings override earlier ones). Grouping is not proof of compatibility; the lockfile and tests decide. [Bun manager](https://docs.renovatebot.com/modules/manager/bun/), [release age](https://docs.renovatebot.com/key-concepts/minimum-release-age/), [strict validator](https://docs.renovatebot.com/config-validation/).
2. **Compatible runtime — ADAPT.** [Open-mde PR #57](https://github.com/amoai-tech/Open-mde/pull/57/files) → managed package, provider-env.ts and Dockerfile. Update only the owned harness: Core 1.87.0 and CLI 1.41.0; preserve existing direct provider versions. Mastra CLI's installed peer range accepts the chosen Core. Use Bun 1.4.3 and frozen install. The known empty-provider URL failure reproduced in iPix; normalize before imports and preload before the installed CLI. Never copy MDE-specific agents, routing, credentials or tenant flags. [Official Mastra migration guidance](https://mastra.ai/reference/migrations/upgrade-to-v1/overview).
3. **Required CI — ADAPT.** [Open-mde smoke](https://github.com/amoai-tech/Open-mde/blob/d874dada75b6eab8d79fdb19b0f0b8fcc1b1a48f/scripts/mde-mastra-docker-smoke.sh) → iPix smoke, native server only. The CI selector triggers the dedicated Docker job for harness, provider, Renovate and smoke changes; verify fails if that selected job does not pass. No customer data, network, persistent volumes or real keys in the smoke. Existing source tests exercise tool continuation and provider behavior; the smoke tests the exact built runtime, private token denial and expected roster.
4. **Coordinate OpenBot — REFERENCE.** [Official upstream upgrades](https://github.com/CopilotKit/OpenBot/blob/v1.2.11/docs/upstream-upgrades.md). Keep PR #26's trusted integration flow; the CI pin guard rejects a wildcard or a downgrade of the managed package family relative to the PR base. Review any upstream changes to the Renovate configuration or guard itself. Do not automatically resolve merge conflicts or change the official Railway image digest to claim a new managed runtime.
5. **Model evidence and deployment.** Keep the existing model-lock workflow; run live provider compatibility through approved QA credentials and regenerate shared/model-lock.json only from real results, never from a guessed version. Follow IPI-1491/1492/1493 for native service deployment, end-user identity and cross-tenant tests. A shared service token is not end-user authorization. The current Railway Dockerfile does not deploy this standalone harness; do not activate it until approved runtime and database recovery gates pass.

## Verify

- `bun install --frozen-lockfile` (root and agent-mastra, Bun 1.4.3)
- `bun test agent-mastra/src/mastra/index.test.ts scripts/ci-changes.test.ts scripts/ipix-ci-policy.test.ts scripts/ipix-mastra-policy.test.ts scripts/ci-budgets.test.ts api/client-boundary.test.ts`
- `npx --yes --package=renovate@45.15.3 renovate-config-validator --strict --no-global renovate.json`
- `bash scripts/check-ipix-mastra-pins.sh`
- `docker build -f agent-mastra/Dockerfile -t ipix-mastra:ci-smoke .`
- `bash scripts/ipix-mastra-docker-smoke.sh ipix-mastra:ci-smoke`

PASS before merge: exact-revision hosted CI, runtime smoke and model compatibility evidence, review effective Renovate policy, independent human approval. After approved merge verify the App dashboard and first bot PR; no automatic merge. Deployment requires separate evidence. No production data or secrets should be used for local tests.
