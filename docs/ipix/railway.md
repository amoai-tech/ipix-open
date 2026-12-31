# iPix Railway deployment

Use the existing pilot service and current `config/openbot-runtime.json` release pin. The signed vendor image and native `/init` entrypoint remain authoritative. Do not restore old release pins or enable production automatic deployment.

## Security and verification

The native supervisor initializes services with elevated privileges, then launches the API as `apiuser`, engine as `engineuser`, browser as `pwuser` and embedded PostgreSQL as `postgres`. Do not override the container user without upstream compatibility proof. Tenant configuration is read-only to the API, not to root.

Run `bash scripts/check-ipix-railway-image.sh`. The existing release provenance CI job verifies the signed image, builds the derivative and checks API privilege dropping and configuration permissions. This is image-level evidence, not live process or authentication certification.

References: https://github.com/just-containers/s6-overlay#dropping-privileges and https://docs.railway.com/builds/dockerfiles.

## Deployment gate

Verify merged-commit CI, backup recovery and staging first. Run `bash scripts/check-ipix-railway-image.sh` from a clean checkout of the exact merged SHA and record its successful result before deployment; PR-only provenance CI does not certify the merged revision. Require separate production deployment approval. Preserve the existing volume and runtime credentials. Verify health, release identity, actual service process users, Google sign-in, conversation persistence and tenant isolation. Never restore over production without separate approval.

### Staging and artifact evidence

Obtain explicit approval before using the existing `ipix-open-staging` service in the staging environment of the iPix Railway project; stop if approval is absent. Verify its separate volume is mounted at `/var/lib/postgresql`, and verify synthetic accounts and non-production credentials before starting it. Record the reviewed source SHA, vendor digest and release identity. For Git-sourced builds, require the Railway deployment SHA to match the reviewed source SHA; stop release approval if it differs or cannot be verified. For registry-image deployments, verify the recorded source SHA through the checked artifact provenance and the deployed registry digest instead; a Railway Git deployment SHA is not required for an image-sourced service. A source build is not proof of identical image digest. For artifact certification, publish the exact checked derivative to an approved registry without rebuilding it, record its registry manifest digest and source SHA, and deploy that immutable digest. Verify the deployed artifact digest against the checked registry digest (not the vendor base digest or local image ID). If Railway does not expose an artifact digest, record that limitation rather than claim equality; missing or mismatched digest evidence blocks artifact certification and production approval. Registry access and any service source change require separate approval. See https://docs.railway.com/services and https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images. Require staging health, sign-in, persistence and isolation before production approval, including readback of the same synthetic conversation after approved service replacement with the separate volume retained.

### Approvals after OpenBot v1.4.5

OpenBot v1.4 adds **Skip approvals**: a member can let a Bot send, post and change things without a
card. The team edition has it off until an admin turns it on; the personal edition has it on offer from
the start ([approvals](../approvals.md#skip-approvals)). On staging and production, open **Admin →
Approvals** and check that **Let members use Skip approvals** is off.

It cannot approve or save iPix records: the Bot's tools for iPix data only read, and the database
refuses a Bot's token for every write (`supabase/tests/app_token.sql` and `booking_functions.sql`). It does matter for Gmail, Slack and any other
connected app.

### Recovery gate

Use Railway native volume backups (https://docs.railway.com/volumes/backups). Record the backup timestamp and retain matching encryption and authentication keys securely in the existing secret store. Restore only to a separate service; remove inherited production integrations and verify isolation before starting a compatible database-only runtime. Check migration history, database integrity and aggregate counts. Reuse `scripts/ipix-native-recovery.sh` for synthetic migration rehearsal; CI runs it when the runtime changes. It does not certify a production snapshot. Never restore in place without separate authorization. Record recovery evidence and the potential loss of writes after the backup.

Check these before each upgrade, on staging and on production:

- **Room for a new backup.** Railway keeps 10 manual backups for each volume and refuses the next one.
  A manual backup also has to be under half the volume's size
  ([limits](https://docs.railway.com/volumes/backups#volume-backup-limits)). Deleting an old backup
  cannot be undone and needs the owner's approval.
- **A schedule.** A service with its own volume starts with none
  ([schedules](https://docs.railway.com/volumes/backups#backup-schedules)). Turn on daily and weekly:
  they expire by themselves and do not count toward the 10. A schedule does not replace the backup made
  just before an upgrade.
- **Room on the volume.** The rehearsal prints how much the upgrade adds (`SIZE`).
- **No restored copy left running.** Railway's **Restore into new service** starts the same code with the
  same variables ([Railway's warning](https://docs.railway.com/volumes/backups#restore-into-a-new-service)).
  A running copy repeats the original's scheduled work and calls the AI provider with its key. Remove
  the integrations before its first start, and the copy once the check is recorded.

### Certified private iPix Mastra image (IPI-1550)

The independently published specialist Mastra image is pinned in
`config/ipix/mastra-release.json` (image digest, exact publishing source SHA,
Core, CLI and Bun). This **does not change** `config/openbot-runtime.json`,
which keeps the separate signed upstream OpenBot-managed image. The iPix
pin records the exact reviewed image; it is not a Railway configuration update.

Before promoting the **existing staging Mastra service** image, run:

```bash
bash scripts/verify-ipix-mastra-release.sh
```

Once a Railway image reference is available, compare that exact candidate or
deployed value, not a value copied from the pin:

```bash
bash scripts/verify-ipix-mastra-release.sh --deployed-image "$RAILWAY_IMAGE"
```

The script verifies GitHub keyless provenance for the exact image digest,
GitHub publishing workflow, source commit on main and frozen runtime versions.
It rejects missing or incorrect evidence. The upstream OpenBot manifest
and image verification remain independent and unchanged.

**Before deployment:** confirm the separately approved fresh backup and
recovery/rollback requirements above. Record the existing Railway image digest
and explicitly target staging, never the CLI's linked production service.
**After deployment:** obtain the actual image reference from Railway and run
the comparison again. Verify private network, authenticated streaming,
cancellation, memory, tenant isolation and logs separately. Re-pinning alone
does not change running services or prove live identity and authorization.
Image rollback cannot reverse database migrations; check Planner compatibility
and database history before any rollback.

### Native Mastra Bot connection (IPI-1552)

In staging, open Bots, choose New Bot, Bring your own agent, then Mastra. Use the private Mastra base address and keep the Bot private. The Key field sends an Authorization header; its format is `Bearer <approved connection credential>`. The existing managed header remains supported. Never paste a Railway variable reference as the actual Key or expose credentials in screenshots, logs or PRs.

**Security release gate:** Configure a distinct `CONNECTED_BOT_TOKEN` in the private Mastra service and enter `Bearer <CONNECTED_BOT_TOKEN value>` in the encrypted Bot Key field. Never enter `MANAGED_AGENT_TOKEN` there: it remains the managed-header and model-route renewal credential. Missing credentials fail closed on their respective paths; identical configured tokens disable Bearer authentication. Neither credential authorizes customer data access; the Planner identity gate remains mandatory. Keep customer access disabled until IPI-1504 isolation tests pass. Do not enable trusted ingress as a workaround.

Verify missing, malformed, invalid and conflicting headers are rejected, then verify native agent discovery and authenticated streaming using isolated staging data. Reference: https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md#mastra.

Credential incident/rotation procedure (staging only): disable the connected Bot and stop new runs if exposure is suspected; review access and gateway renewal logs without printing secrets. Obtain separate rotation approval, generate a replacement in the approved secret store, update only the affected credential: for the connected token update Mastra and the encrypted Bot Key; for the managed token update Mastra and the OpenBot service reference together. Verify health, new-token acceptance, old-token rejection and gateway renewal before re-enabling the Bot. Revoke affected run passes where supported; otherwise keep access disabled until their verified expiry. Never reuse an exposed token for rollback. Record the incident and verification evidence without secret values. This procedure is documented only; no rotation is authorized or performed.

### Run the Production Assistant on Mastra (IPI-1493)

`config/ipix/agents.yaml` ships a second Production Assistant, `production-assistant`, which runs on the
Mastra service under the cost rule below. It is left out until both services are configured, in this order:

1. On the Mastra service, set `IPIX_PRODUCTION_ASSISTANT_ENABLED=true`. OpenBot connects a Bot only
   to a service that lists a single agent, so a request with a Bot's own key is shown the general
   agent alone. New and already connected Bots keep working.
2. On OpenBot, set `MANAGED_AGENT_AG_UI_URL` to the Mastra service's private address and redeploy.
   OpenBot sends `MANAGED_AGENT_TOKEN`, so both services need the same one and no key is typed.

3. As an OpenBot admin, give this Bot the `ipix-brands` tools `draft_shoot_plan` and
   `show_brand_profile`, as in [openbot-supabase-sign-in.md](openbot-supabase-sign-in.md). Without
   them it says it can't draft yet.

To go back, clear `MANAGED_AGENT_AG_UI_URL` and redeploy: the Bot is left out again.

- OpenBot gives each person a private copy of `general-assistant`, also named Production Assistant.
  Changing the package never changes a copy already given out, so those copies still answer outside the
  cost rule until they are deleted. The new Bot's title is "Photoshoot planning".
- `OPENBOT_OWN_GENERAL_ASSISTANT=false` stops new copies but takes nobody's own away. We found no
  OpenBot v1.4.5 setting that updates copies already given out, so a rule every assistant must follow goes in the iPix tool's
  own description and field text, which every copy reads.
- Which one answered shows in OpenBot's log: `reread-run` says `bot_kind` `built_in` for a copy and
  `connected` for this Bot. On staging on 31 Dec 2026 a copy made 7 and 19
  tool calls for two shoot requests, and its first draft failed both times for want of a currency; this
  Bot made 5 for one, with no failed draft. The prompts may have differed, so this is a baseline.
- The chat's model choice does not reach this Bot. It answers on the Mastra service's `BOT_MODEL`.

### The shoot plan form in the chat (IPI-1508)

Each `draft_shoot_plan` answer appears in the chat as a form, below the conversation: change a field and
press **Update draft**. The form also holds how many products and models were asked for. The chat then says only what changed ("Number of images: 40 → 24"), the planner
drafts again, and the new draft appears below, with its changes at the top. The draft before it stays
where it was, marked as replaced and without its buttons. A chat can hold several shoots: each brand
and shoot title has its own form and its own draft numbers, the chat's second shoot says
"Shoot 2 draft 1", and a shoot with no title is one of its own. So a change asked for in words, not in the form, opens a second form when the shoot has no title.

- **Save this shoot** appears once the planner says the plan can be saved (IPI-1611). It waits while the
  form holds a change that is not drafted yet. Until then the form says what the plan still needs, and has
  a field for each. It only asks: OpenBot then shows its own approval card,
  and **Allow once** there saves the shoot. The form then says it is saved and loses its buttons. There
  is no link, other page or second sign-in.
- The Mastra service writes the form, the planner request and the save request itself, not the model, so no field is lost
  or made up on the way. Fields the form does not show are carried along.
- It is drawn with OpenBot's own components, through the `render_ui` tool every Bot is offered. Where
  that is off (`OPENBOT_GENERATIVE_UI=false`), the Bot answers in words as before.
- The cost rule below covers the form too.

### Costs a connected Bot may show (IPI-1493)

The Mastra service reads each answer before OpenBot gets it. An amount of money passes only when the
person gave it or the latest `draft_shoot_plan` answer worked it out. Otherwise the answer stops there
and asks for what the planner needs, in the chat; what came before it stays. Cards, charts, files and messages are held to the
same rule, and it cannot be switched off.
- It covers every Bot on this Mastra service, the Production Planner included, and the Production
  Assistant once it is switched to this service (below). The `general-assistant` one runs on the engine
  packed inside the OpenBot image: there the rule is only an instruction, and a model can break it.
- The app must be added to OpenBot as `ipix-brands`. A planner answer from any other name counts for
  nothing.
- An answer appears a line at a time, and a card or file once it is whole.
- Prices found by web research are stopped too, sources or not.
- A bare number is recognised as money after a cost word ("fee: 1,500") or as a rate ("1500 a day"),
  from 100 up, or lower as "at 15 per image" or "at 15 each". A time ("at 7 each morning") or a
  pace ("shoot at 30 per hour") below 100 is not a rate. Spanish cost words and pesos count too, and
  so does "allow 1500 for the crew". So does a number alone after a label ("Insurance: 200"), unless the label names a quantity ("Shot count:
  120"). Other wording with no currency, such as "add another 600", can still get through.
- Some numbers could be read two ways. "Catering: 1300" (a call time or a cost) and "Fee: 2,027" are
  stopped; write a time as "13:00". A number that starts with 0 ("Crew: 0730") is read as a
  time and passes, unless a cost word comes before it ("Fee: 0500").
- One line, one planner answer, or everything the person typed is read up to 200,000 characters. A
  longer line is stopped, and a cost given beyond that does not count as given.
