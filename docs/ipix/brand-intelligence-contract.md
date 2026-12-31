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

1. OpenBot/native UI reads the draft snapshot and shows the exact claims, missing claims, scores and evidence.
2. A genuine human decision calls `approve` or `reject` with the exact `draft_hash`.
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
