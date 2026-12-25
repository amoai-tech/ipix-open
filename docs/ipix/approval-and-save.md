# Approving and saving a shoot (IPI-1495)

**Status: proposal. Nothing here is built. It needs approval because it adds one thing an app may write.**

## The problem

- An app sign-in (any token with `client_id`) cannot approve or save: `decide_shoot_plan_revision` and
  `save_approved_shoot` refuse it. OpenBot signs in that way. This stays.
- Nothing submits a plan for approval. `stage_shoot_plan_revision` is for `service_role` only and no
  code calls it.

## Proposal

1. **Submit:** a tool `propose_shoot_plan` in the existing MCP function. It checks the signed-in person
   as `show_brand_profile` does, validates the plan, and stages it as that person with the function's
   own secret key. It returns the approval page address. It cannot approve or save.
2. **Decide and save:** a page `/approve?id=…` in the existing consent service. The person signs in
   there with Supabase. That token has no `client_id`, so the existing functions accept it:
   `get_shoot_plan_approval`, `decide_shoot_plan_revision`, `save_approved_shoot`.

No change to the approval functions, grants or row level security. No new service or database.

```mermaid
sequenceDiagram
  participant P as Person
  participant B as OpenBot and Planner
  participant F as MCP function
  participant A as Approval page
  participant D as Supabase
  P->>B: Plan a shoot
  B->>F: propose_shoot_plan (app token)
  F->>D: stage revision (secret key, verified person)
  F-->>B: approval page address
  P->>A: sign in, read every line, approve
  A->>D: decide, then save (person's own token)
  P->>B: Show my saved shoot
```

## Other options

| Option | Why not |
| --- | --- |
| Approve inside an OpenBot chat card | The card's answer carries no first-party Supabase sign-in, so a server would have to act for the person with a secret key. Revisit if OpenBot offers a verifiable approval. |
| Let app tokens call decide or save | An AI could then approve its own plan. |
| Planner holds the Supabase secret key | The Planner does not verify who is asking. |

## Security

| Risk | Control |
| --- | --- |
| AI approves its own plan | Decide and save refuse app tokens (existing) |
| Plan altered on its way to staging | The person approves the stored plan; save checks its hash and revision (existing) |
| Submitting for another company | Staging rechecks the person is an owner or editor of the brand (existing) |
| Secret key misuse | Used for one call, `stage_shoot_plan_revision`, with the person taken from the verified token, never from tool input |
| Flood of proposals | Set `p_expires_at`; rate limit is not designed yet |
| Approval link shared | The page needs sign-in and brand membership; viewers can read, not decide |
| Page script injection | Render plan text as text only; keep the page's content security policy |

Brand profile approval (IPI-1518) is not on `main` or the hosted database: its pull request, #47, was
closed without merging. It is out of scope here. If that code is reused, note that it let an app token
approve a profile; commit `0df6c90c5` on its branch has the block and its test.

## Budgets (changes to #108)

- Today, the Planner checks the budget ceiling in `completionGaps` (`plan-schema.ts`). Database-level
  rejection of totals over the ceiling for **every** budget, itemized or not, is required (pending #108).
- The proposed approval page lists each cost. Human approval confirms the exact revision, not an
  exception to the budget ceiling. Preserve the ceiling check and verify database enforcement before
  enabling approval and save.

## Files

| File | Change |
| --- | --- |
| `supabase/functions/mcp/propose.ts` | New tool |
| `services/ipix-consent/server.ts`, new `approve.ts` | The page |
| `supabase/functions/mcp/tool.ts` or new | `show_saved_shoot`, read only |
| #108 migration and `plan-schema.ts` | Budget rules above |

## Accept when

| Case | Result |
| --- | --- |
| 5,000 USD plan, 5,000 limit | Saved once |
| 5,500 USD plan, itemized or estimated | Refused |
| Plan changed after approval | Needs a new approval |
| Approve pressed twice, or save retried | One shoot |
| Rejected | No shoot |
| App token calls decide or save | Refused |
| Other company, viewer, removed or banned person | Refused |

## Not settled

- How the Planner passes its full plan to the tool through OpenBot needs a small prototype first.
