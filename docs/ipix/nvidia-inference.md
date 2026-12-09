# NVIDIA inference — recover the iPix Production Assistant

IPI-1535 · Operator runbook, staged configuration only. This PR does not change a
live service, replace the shared model default, or deploy a private Mastra
Planner.

## 1. Why and what changes

The pilot reported exhausted OpenAI API credits. A bounded standalone NVIDIA
smoke on 2026-12-07 returned HTTP 200 for generation, streaming, tool calling,
tool continuation and a basic Responses API object. This is provider evidence,
not authenticated OpenBot evidence.

The existing OpenBot v1.2.12 native OpenAI-compatible route is the first choice.
No new SDK, adapter, agent, gateway, database or permissions are required for
the existing built-in Production Assistant. The same deployment's other built-in
Bots and router are affected, not only the Production Assistant. Voice, image,
embeddings and the future private Planner are separate; do not redirect them.

## 2. Configure staging, not production

1. Verify the exact deployed release against [the signed runtime pin](../../config/openbot-runtime.json).
   Confirm the staging service is connected to the approved source and has its own
   database and volume. Do not share or reset the pilot database.
2. Confirm the existing `NVIDIA_API_KEY` variable is configured for that service.
   Never print a value, retrieve a secret into chat or paste a key into GitHub.
   In a secure password manager record the previous OpenAI credential/reference,
   the previous five model/routing settings (including absence), any model
   allowlist and the deployment revision. If rollback credentials cannot be
   restored, stop. Do not use the OpenAI key against NVIDIA, or the NVIDIA key
   against OpenAI.
3. Before staging any changes, inspect the credential dependency graph in the
   Railway dashboard and the deployed release's configuration. Identify all
   direct and transitive references to `OPENAI_API_KEY`, including
   `VOICE_API_KEY`, transcription, image, embeddings and any other non-chat
   consumers. For each enabled non-chat consumer, pin its supported independent
   credential to the preserved OpenAI reference (or retain its existing
   independent provider). Do not copy the literal key into the PR or a log.
   If any consumer cannot be isolated, or its credential source cannot be
   verified, stop before applying the NVIDIA profile. Record the reviewed
   reference changes and their previous values securely for rollback.
4. **Hard stop before cutover:** use the exact deployed release's native
   model/credential resolution to verify every affected built-in Bot, router,
   startup model probe and fallback resolves the NVIDIA model and NVIDIA key
   reference, including the tenant package's `default_model` and
   `credential_secret_ref` and any persisted admin, Bot or conversation
   selections. Verify with source inspection or isolated synthetic runtime
   using non-sensitive fixtures and redacted diagnostics, not by sending the
   old key to NVIDIA. If the shared package default `gpt-5.6-terra` or stored
   OpenAI credential can win on any path, do not apply this fragment. First
   submit a reviewed environment-specific package/credential override using
   the native loader, and repeat the gate. Unknown precedence is a failure
   of this gate, not permission to try production.
5. In Railway, merge only the six settings in
   [nvidia-railway-variables.json](../../config/ipix/deployment/nvidia-railway-variables.json)
   into the existing service variables. Use individual variable edits or merge
   into the existing Raw Editor document; never replace the complete variable
   map with this fragment. `OPENAI_API_KEY` is a same-service Railway reference,
   not the literal secret. Confirm the reference resolves in the intended service
   without displaying the resolved key. If sealed variables prevent a safe
   reference or backup, stop and ask the credential owner.
6. Review the staged patch before applying it. The intended routing variables are
   `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `COPILOTKIT_OPENAI_API`,
   `BOT_PROVIDER`, `BOT_MODEL` and `ROUTER_MODEL`, plus only the explicitly
   reviewed independent credential references from step 3. No unrelated secret, auth,
   database, volume, domain or deploy setting should change. Apply only to
   authorized staging.
7. The native `BOT_MODEL` is the operator default for built-in Bots while the
   model is listed. The router is explicitly the same NVIDIA model. Keep
   `config/ipix/model.yaml` unchanged so ordinary builds cannot switch provider
   unexpectedly. In Admin → AI providers inspect the allowed models, the actual
   default, stored Bot/conversation picks and personal provider connections
   (if enabled). Restrict the staging smoke to the approved model using the
   native allowlist. If the effective model is not the NVIDIA model, stop:
   verify precedence against the deployed release, do not invent a second
   model loader or silently rewrite persisted preferences. No automatic
   billable fallback is authorized.

## 3. Validate before any production approval

- Record the exact staged revision and terminal successful deployment; check
  /health and anonymous authorization denial.
- Sign in to staging with an existing authorized QA account. Verify the
  Production Assistant and Brand Knowledge appear with unchanged IDs and grants.
- In a new synthetic conversation, choose the approved NVIDIA model and ask:
  "Draft a 12-shot summer linen campaign. Use only fictional products and mark
  estimates. Do not publish, book, or save anything."
- Confirm live CopilotKit streaming, a coherent draft, a follow-up refinement,
  Stop/retry, and a supported read-only tool where granted. Test the untagged
  router too. Use safe provider-side or sanitized runtime evidence to confirm
  the actual model and destination. If model telemetry is unavailable, report
  routing as NOT VERIFIED rather than inferring it from the answer.
- Verify a failed/missing model or credential does not send inference to
  OpenAI, does not reveal credentials and gives a safe error. Verify no
  customer data is sent during synthetic QA. Confirm no authorization
  expansion, and no unexpected writes.
- Record exact revision, sanitized evidence and applicable CI in IPI-1535.
  The direct smoke previously used `chat_template_kwargs.enable_thinking=false`;
  native OpenBot may send different parameters. Do not assume these provider
  tests certify the native stream or tool lifecycle. Stop on null content,
  unsupported tool protocol, timeout or wrong provider.
- The private Planner, tenant data access and exact-revision saves remain
  separate IPI-1493/1494/1495 gates. Do not mark them passed from built-in tests.

## 4. Production cutover and rollback

Production is a separate explicit approval, after successful staging tests,
security/data-transfer entitlement review, and independent release verification.
A GitHub merge does not authorize changing Railway variables. Stage the same
six settings on the intended pilot service only after repeating the pre-cutover
credential and model gates, and review any independent credential reference
changes before approval.
Verify the approved production revision and authenticated synthetic user journey
after deployment; do not reuse a staging session or customer data.

If the new configuration fails, stop affected inference. Restore the prior
credential/reference and all five routing settings together (remove keys
that were absent), the independent credential references changed during cutover,
and the previous native model allowlist if changed. Restore together, not in
separate deploys.
Confirm the endpoint and credential match before deploying any rollback.
An exhausted OpenAI account is not a working fallback: obtain separate
approval before restoring billable OpenAI inference. Do not automatically
roll back the runtime image or database schema, reset volumes or restore
customer data for a model configuration failure. The pinned release has
separate incompatible migration rollback rules; follow that release's
reviewed recovery procedure if a version rollback is ever needed.

## 5. Evidence and references

Run the deterministic configuration regression:

    bun test tests/ipix-nvidia-profile.test.ts tests/ipix-tenant-package.test.ts

These tests check the tracked opt-in settings, unchanged shared default and
roster, not deployed inference. Routine CI requires no NVIDIA key.

- REFERENCE ONLY: https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/configuration.md#openai-compatible-endpoints
  — verify native base URL, Chat Completions selector and model overrides
  against the installed signed release; destination is the tracked Railway
  settings fragment, not new provider code.
- REFERENCE ONLY: https://github.com/CopilotKit/OpenBot/blob/91145953e00c36cc91876de6c168b05c11f79d33/docs/configuration.md#the-model-list
  — validate default, admin allowlist and actual per-run model in staging.
- ADAPT: https://docs.railway.com/variables#referencing-variables-in-the-same-service
  — use the same-service reference in the fragment and review the staged
  changes; never expose the resolved value.
- REFERENCE ONLY: https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference
  — verify model, endpoint and streaming protocol with synthetic input.
- [IPI-1535](https://linear.app/amo100/issue/IPI-1535) owns live evidence;
  native routing, deployment, Codex tool lifecycle and production approval
  must be reported separately from standalone NVIDIA compatibility.

Execution coordination: the owner explicitly authorized a one-task exception
to the not-yet-approved shared task queue for IPI-1535 only on 2026-12-07.
This does not change queue policy, waive CI or authorize a merge or production
mutation.
