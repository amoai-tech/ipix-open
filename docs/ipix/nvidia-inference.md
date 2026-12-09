# OpenAI + NVIDIA — native provider choice

IPI-1535. Operator runbook; opt-in personal AI connections only.
Do not replace the deployment-wide OpenAI endpoint with NVIDIA. This PR
does not restore live credentials or certify shared organization-funded access.

## 1. Recover OpenAI

The production admin screen showed NVIDIA's catalogue but actual chat was
refused for its API key. Catalogue discovery is not inference proof.
The previous six-variable NVIDIA replacement profile is superseded.

Before any live change, review the exact patch and securely recover the last
working OpenAI settings from Railway history or the existing password manager.
Restore the previous OPENAI_API_KEY reference, OPENAI_BASE_URL,
COPILOTKIT_OPENAI_API, BOT_PROVIDER, BOT_MODEL and ROUTER_MODEL together
(including removing previously absent settings). Do not guess prior values.
Keep NVIDIA_API_KEY separate. Check direct and transitive credential
references for voice, image, embeddings and other consumers, restoring their
independent configuration. Stop if the prior credential or effective stored
credential precedence is unknown. Never send either key to the other provider.
No automatic fallback. Verify health and an authenticated synthetic OpenAI run.

## 2. Opt in on isolated staging

The pinned v1.2.12 documentation supports OPENBOT_PERSONAL_AI=keys for a
person's own API key or OpenAI-compatible address. It preserves the deployment
default for people without a personal connection. Personal connections may
take precedence; do not assume shared OpenAI remains selectable afterward.

Verify the exact signed release, separate database and volume, valid licence,
and working OpenAI default. Review user-configured endpoints and external
data transfer risks. Require authorization for the test scope; restrict
network access to approved destinations where supported. Use synthetic input.
If policy cannot prevent unauthorized transfer, stop before enabling personal
AI for customers.

Merge only the one key in
[nvidia-railway-variables.json](../../config/ipix/deployment/nvidia-railway-variables.json)
into staging variables; do not replace the map. The profile does not set a
global endpoint, model, router or credential.

In Settings → AI providers, use Your AI / Connect another AI. Select
Any OpenAI-compatible endpoint and enter:

- Address: https://integrate.api.nvidia.com/v1
- Model: nvidia/nemotron-3.5-lightning-30b-a3b
- Key: an authorized QA NVIDIA key entered securely by its owner.

Never expose keys, reuse internal gateway tokens, or distribute the
organization's NVIDIA key among personal accounts. Verify independent
credential storage and native Chat Completions support for this connection.
If unknown, stop; do not change the global protocol as a workaround.

## 3. Verify both providers

- Confirm OpenAI works in an isolated QA account before adding NVIDIA.
- Test the native picker after adding NVIDIA. Ask for a fictional linen
  campaign, stream the response, refine it, and test a granted read-only tool
  plus tool-result continuation.
- Verify actual endpoint, model and matching credential via sanitized runtime
  evidence. Prefer synthetic credential tests before real keys. The earlier
  direct NVIDIA smoke passed, but native chat was refused.
- Switch back to OpenAI using the picker if available, then back to NVIDIA.
  If OpenAI disappears, test documented personal precedence and a separately
  connected personal OpenAI key with owner authorization. Disconnecting
  NVIDIA may restore the shared default but is not seamless switching proof.
- Verify a second authorized account without a personal connection retains
  OpenAI and cannot use/read the first account's key. Verify rejection,
  Stop/retry, timeout, and no unexpected fallback or customer-data transfer.
- Confirm voice, image and embedding settings remain unchanged.
- Record exact revision, successful usage (not refused runs) and sanitized
  evidence in Linear. Keep private Planner and tenant/approval gates separate.

## 4. Shared provider decision and release

Personal API keys are not organization-funded shared connections. Both
v1.2.12 and v1.2.14 docs describe the shared default as server configuration.
Verify native shared connection availability on self-hosted iPix first.
If unavailable, evaluate an existing approved multi-provider gateway in a
separate scope; do not build one or a custom picker in this PR.

v1.2.13 improves the picker; v1.2.14 is newer. Neither proves shared credentials
work on self-hosted iPix. Handle upgrades separately with backup and migrations.

Production requires separate approval of the exact patch, security review
and successful staging evidence. Restore the previously recorded
OPENBOT_PERSONAL_AI setting to disable the opt-in if needed. Review persisted
personal connection behavior on rollback; never delete credentials or
customer data automatically. No image/database rollback for a model issue.

## 5. Evidence and references

Run: bun test tests/ipix-nvidia-profile.test.ts tests/ipix-tenant-package.test.ts tests/ipix-default-package.test.ts

Static tests protect the opt-in profile and unchanged shared package;
they do not prove live provider selection, security or inference.

- https://github.com/CopilotKit/OpenBot/blob/v1.2.12/docs/configuration.md#each-persons-own-ai
  — REFERENCE native opt-in, personal key isolation and default precedence.
- https://github.com/CopilotKit/OpenBot/blob/v1.2.12/docs/configuration.md#openai-compatible-endpoints
  — REFERENCE why a global endpoint is not a second provider.
- https://github.com/CopilotKit/OpenBot/blob/v1.2.12/app/src/lib/ai-connection/providers.ts
  — REFERENCE native compatible endpoint option; no custom UI.
- https://github.com/CopilotKit/OpenBot/blob/v1.2.12/app/src/lib/ai-connection/can-connect.ts
  — REFERENCE server-controlled availability.
- https://github.com/CopilotKit/OpenBot/blob/v1.2.12/docs/configuration.md#the-model-list
  — REFERENCE picker and allowlist; verify actual selection in staging.
- https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference
  — REFERENCE model and protocol.
- https://docs.railway.com/variables
  — ADAPT one opt-in setting, review exact patch and rollback.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.13
  — REFERENCE improved picker; separate upgrade.
- https://github.com/CopilotKit/OpenBot/releases/tag/v1.2.14
  — REFERENCE newer runtime; separate upgrade.
- https://linear.app/amo100/issue/IPI-1535 — acceptance evidence.

Owner-authorized PR revision only. No fabricated claim, CI bypass, merge or
live configuration mutation.
