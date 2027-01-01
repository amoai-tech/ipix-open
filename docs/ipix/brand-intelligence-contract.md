# Brand Intelligence database contract

**Status:** part of PR #130 / IPI-1518. Local database candidate only; not deployed.

This document fixes the boundary between the Supabase database, the trusted server, OpenBot and Mastra. The database owns the approved truth; OpenBot owns the human review experience; Mastra may research and propose, but it may not approve its own work.

## Tables

| Table | Purpose | Who writes |
| --- | --- | --- |
| `public.brand_intake_drafts` | Immutable, versioned research revisions | Trusted server staging RPC only |
| `public.brand_profile_approvals` | One final human decision per exact revision | Authenticated owner/editor decision RPC only |
| `public.brand_scores` | Current approved score evidence | Approval RPC only |
| `public.brands.ai_profile` | Current approved Brand DNA | Approval RPC only |

All three tables have RLS enabled and no direct table grants for `anon`, `authenticated` or `service_role`. Reads and writes go through the RPCs below.

## RPC caller matrix

| RPC | Allowed caller | Actor source | Contract |
| --- | --- | --- | --- |
| `stage_brand_intelligence_draft` | Trusted server / Mastra staging service | `p_staged_by` supplied by the trusted server from a verified session | `service_role` only. Never call from a browser, prompt or model-selected actor. |
| `get_brand_draft_snapshot` | Authenticated brand member | `auth.uid()` | Current membership checked in the function. |
| `approve_brand_intelligence_draft` | Human owner/editor through OpenBot/native UI | `auth.uid()` + current Auth session | Approval only. Mastra must not call this. |
| `reject_brand_intelligence_draft` | Human owner/editor through OpenBot/native UI | `auth.uid()` + current Auth session | May reject an incomplete candidate. |
| `get_approved_brand_intelligence` | Authenticated brand member | `auth.uid()` | Current membership checked in the function. |

### Trusted staging

`stage_brand_intelligence_draft` is executable only by `service_role`. The trusted server must:

1. Verify the customer session (Supabase JWT), current organization membership, and that the actor is an owner or editor of the brand's organization.
2. Derive `p_staged_by` from that verified identity.
3. Pass only the exact research payload and score rows.

Never accept `p_staged_by` from the browser, a prompt, an AI message or a model tool argument. Never give Mastra an unrestricted service-role credential that can choose the acting customer.

### Human approval

`approve_brand_intelligence_draft` and `reject_brand_intelligence_draft` are executable only by `authenticated`. They require:

- a current Supabase Auth session (`has_current_shoot_session()`);
- an owner or editor role on the brand's organization (`shoot_actor_role`);
- the exact expected draft hash (`draft_hash`);
- the latest undecided revision.

A valid customer JWT alone does not prove a human clicked Approve. The native OpenBot approval record is the human-action evidence. Mastra must never hold a customer JWT or call the approval RPC. If stronger proof is required, add a separate approval-receipt/nonce task; do not weaken this boundary in the database PR.

### Trusted first-party review and decision path (IPI-1587)

A native review screen and a narrow first-party server path now sit in front of the existing RPCs
without changing the authorization boundary. The database still owns every check; the server path is
transport and origin control, not a second approval engine.

- `services/ipix-consent/brand-dna.ts` serves two routes on the consent service:
  - `GET /oauth/brand-dna?brand=<uuid>` -> `get_brand_draft_snapshot(p_brand_id)`.
  - `POST /oauth/brand-dna/decision` with `{ brandId, expectedDraftHash, decision }` ->
    `approve_brand_intelligence_draft` or `reject_brand_intelligence_draft`, forwarding the exact
    `brandId` and 64-hex hash.
- Both routes are off (404) until `BRAND_DNA_ALLOWED_ORIGINS` lists exact origins. They require an
  exact allowed `Origin` (CORS preflight only for that origin, no credentials), and
  `Authorization: Bearer <first-party Supabase access token>`. Tokens carrying `client_id` are
  refused. The service verifies the token with Supabase Auth and forwards that same user token to
  the RPCs; it uses only `SUPABASE_PUBLISHABLE_KEY`, holds no service-role key, calls no staging RPC
  and never accepts an actor, organization, workflow run or alias hash from the request body.
- Membership, current-session, exact-hash, latest-revision and completeness decisions remain the
  database RPCs' (`supabase/schemas/10_brand_intelligence_functions.sql`). The gateway passes
  refusals through: `STALE_DRAFT`, `INCOMPLETE_DRAFT` and `DECISION_FINALIZED` answer 409; a
  foreign brand or no membership reads as `NOT_FOUND`; a viewer may read but not decide
  (`FORBIDDEN`). Same-decision replay stays idempotent: `ALREADY_APPROVED` / `ALREADY_REJECTED`
  answer 200 with the original receipt. An older approved revision can replay as `ALREADY_APPROVED`
  while a newer draft is pending, so a client compares the returned revision and hash with the
  revision it requested.
- Rejection calls only `reject_brand_intelligence_draft`; it writes an approval record with
  `decision = rejected` and leaves `brands.ai_profile` and `brand_scores` unchanged. Approval is
  the only path that writes approved Brand DNA.
- The native screen is `app/src/routes/_authed/_app/brands_.$brandId.review.tsx` with
  `app/src/components/brands/brand-dna-review.tsx` and the typed client in
  `app/src/lib/brand-dna/review.ts`. It shows the exact stored revision and hash, claims with
  citations, scores, confidence only when recorded in the stored payload (the contract has no
  dedicated confidence field; otherwise it says "Confidence: not recorded in this revision"), and
  explicit `missingClaims`. It does not offer editing or generation and never labels a draft as
  approved. `show_brand_profile` now also returns each brand's `id` so Brands can link to the
  review; the app treats `id` as optional for older deployed functions.
- **Blocked, not faked:** the native screen's first-party session and consent-origin transport is
  injected through `BrandDnaTransportContext`, and no bridge is configured yet. Without it the
  screen renders "Secure first-party session bridge not configured" and sends no request. No
  in-browser Supabase sign-in, Supabase URL/publishable key, consent origin in the app config or
  release pin, or direct browser RPC call was added; the app still cannot decide Brand DNA in a
  hosted deployment until a separately approved bridge exists. Generation and editing remain
  missing: they need a trusted staging boundary that derives `p_staged_by` from a verified session
  and turns edits into a new immutable revision; this slice does not add one.

## Explicit missing claims

Research often cannot find a tagline, category or target audience. The contract allows an explicit missing claim at **staging**; it does not allow approval of an incomplete draft.

Shape:

```json
{
  "missingClaims": [
    { "claim": "tagline", "reason": "The website does not publish a tagline." }
  ]
}
```

Rules enforced by `ipix_private.valid_brand_draft`:

- `missingClaims` is optional and, when present, an array of at most three objects.
- Only the required claims `tagline`, `category` and `targetAudience` may be listed.
- Each object needs a non-empty `reason` (1–500 characters); duplicates are rejected.
- A required claim that is absent **must** be listed.
- A required claim that is present **must not** be listed.
- Optional claims cannot be listed; omit them instead.
- Required scores remain mandatory: `visual`, `audience`, `consistency`, `commerce_readiness`.

At approval:

- If `missingClaims` is non-empty, `approve` returns `{"ok": false, "code": "INCOMPLETE_DRAFT"}` and writes nothing.
- `reject` is still allowed, so a human can close an incomplete candidate.
- `get_brand_draft_snapshot` returns the profile including `missingClaims`, so the UI can show what is missing.

Do not invent a value or evidence to make an incomplete draft pass. Do not weaken the validator; use the explicit missing representation or leave the draft unapproved.

## Migration ordering

1. `20261207180045_core_reference_media.sql` (existing media/reference release).
2. `20261226231242_core_brand_intelligence.sql` (this PR).

The timestamps already order them; the release coordinator must apply the media migration first. Do not combine the Brand Intelligence migration with the authentication cutover or an unrelated schema release.

## OpenBot and Mastra integration

1. OpenBot/native UI reads the draft snapshot and shows the exact claims, missing claims, scores and evidence. In this slice the native screen reads only through the trusted first-party gateway, and only when a session bridge is configured; otherwise it says the bridge is not configured.
2. A genuine human decision calls `approve` or `reject` with the exact `draft_hash`, through the first-party gateway above (or directly from a first-party consent page today).
2a. After a decision retry, call `get_approved_brand_intelligence` and compare the returned `revision` and `hash` with the requested draft before treating the retry as current. An older approved revision can return `ALREADY_APPROVED` while a newer revision is current.
3. OpenBot may stage new research only through a trusted server that derives `p_staged_by` from the verified session.
4. Mastra may research and propose a draft, but it must not:
   - hold a customer JWT;
   - hold an unrestricted service-role key;
   - choose the acting customer;
   - call `approve` or `reject`.
5. The approved truth is `brands.ai_profile` plus `brand_scores`; conversation memory is not approved Brand DNA.

## Restart readback

Pre-restart readback is covered by this PR's local smoke. Post-restart readback of approved Brand DNA is owned by IPI-1529/1532 (native integration and hosted release) and must be run there; do not treat the pre-restart test as restart proof.

## Verification

- Local replay: stage a complete draft, approve, read back one profile and score set.
- Stage an incomplete draft with explicit `missingClaims`, attempt approve → `INCOMPLETE_DRAFT`, reject → `REJECTED`.
- Foreign actor, wrong organization, stale hash and opposite decision are denied.
- `service_role` cannot approve/reject; `authenticated` cannot stage; direct table DML is denied.
- Hosted migration only after the media release, with backup, dry-run and a separate authorization.

### IPI-1587 local evidence and gaps

- `services/ipix-consent/brand-dna.test.ts` and `brand-dna-decisions.test.ts` cover the gateway's exact-origin/CORS checks, app-token
  refusal, foreign/viewer decisions, stale and incomplete refusals, idempotent replay, rejection
  without an approved write and that browser body fields cannot choose an actor, organization or
  run. Its fake upstream answers the documented RPC contract; the real database behavior is covered
  by `supabase/tests/identity_http.py` and `supabase/tests/brand_intelligence_fixture.sql`.
- `app/tests/ipix-brand-dna-review.test.tsx` and `ipix-brand-dna-review-decisions.test.tsx` cover the native screen against the typed client:
  bridge-not-configured, exact revision/claims/citations/confidence, missing claims, approve,
  reject, stale reload, incomplete refusal, replay, foreign/viewer and no-session states. The
  `Brands` link is covered in `app/tests/ipix-brands-screen.test.tsx`.
- NOT VERIFIED: hosted or staging runtime, the first-party session bridge, browser rendering of the
  screen with a real session, generation and editing. No hosted migration, deployment or release is
  claimed.
