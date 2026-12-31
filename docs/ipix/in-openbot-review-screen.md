# Review and approve a shoot plan inside OpenBot (design)

IPI-1508. **Not chosen (31 Dec 2026).** OpenBot's own approval card does this without a second sign-in, see
[Save a shoot from the chat](openbot-supabase-sign-in.md#save-a-shoot-from-the-chat-on-openbots-approval-card-switched-off)
(IPI-1611). The rest of this page is the earlier design, kept for the reasons it was considered.

## Goal

A person reads a proposed shoot plan and approves or rejects it without leaving OpenBot.

## Why not OpenBot's approval card, as first judged

The facts below still hold. The conclusion does not: see **Found since** at the end of this section.

[Approvals](../approvals.md) can make an action ask every time (**Always ask**). The app being called
is not told that a person answered: it receives the same app token either way. The database refuses
decisions and saves from an app token (`20261224224545_block_app_token_writes.sql`), and accepting them
would leave OpenBot's setting as the only thing between a Bot and its own approval.

OpenBot's [activity export](../configuration.md#opentelemetry-export) looked like that way and is not.
We built it (IPI-1611), a test saved a different plan with a leftover approval, and we removed it.
Read on 31 Dec 2026 in the server programs of v1.3.1 and v1.4.5, which are the same here:

- OpenBot keeps a fingerprint of the approved action's exact values, but leaves it out of the exported
  record, which names the person, the Bot and the tool.
- The call to a custom connector carries only the app's own sign-in token, the tool's name and its
  arguments: no approval ID, no tool call ID and no fingerprint. So a record cannot be matched to a call.
- The export is an audit copy. It never holds an action up and can drop records.

**Found since (31 Dec 2026):** OpenBot's own database does hold the exact values, and commits that an
approval is being used before it calls the app. iPix now asks there, see
[Save a shoot from the chat](openbot-supabase-sign-in.md#save-a-shoot-from-the-chat-on-openbots-approval-card-switched-off).
Move to an ID or fingerprint sent with the call as soon as an OpenBot release has one.

## Why the OpenBot sign-in cannot be reused

Checked on 30 Dec 2026 against the code and settings named here.

- OpenBot's session is its own cookie. Its server is the released image, so iPix cannot add an
  endpoint there that holds the person's Supabase session.
- Every Supabase token OpenBot or an app connection holds came through the OAuth server and carries
  `client_id`. The database refuses sending, approving and saving with such a token.

So a screen inside OpenBot still needs one Supabase sign-in from the browser, lasting as long as the
access token (one hour by default). "No second sign-in" would mean accepting app tokens, which would
let a Bot's connection approve its own plan.

## Design

A screen in the OpenBot web app, `/shoots/review?approval=<id>`, added the way
[iPix screens](native-screens.md) are:

- It draws the same page the consent service draws: `renderReview` in
  `services/ipix-consent/review.ts` takes an element and a function that returns a token.
- It signs the person in to Supabase from the browser, so the database sees **the person**, with no
  app token. Database functions, row security and the exact-revision check do not change.
- Sending, approving and saving stay the calls the review page makes today. No new write path.
- Nothing in the chat links to this screen: the chat form's **Save this shoot** button asks on OpenBot's card.

## Risks to settle first

| Risk | Why it matters | To check |
| --- | --- | --- |
| A token on OpenBot's origin | Any script running there could approve. Artifact pages are sandboxed without `allow-same-origin`; other places that draw Bot-made content are not checked | Read every renderer of Bot-made content. Keep the token in memory only |
| A Bot driving the person's own browser | It could press **Approve**, here or on today's page | What OpenBot asks before a click in the person's browser |
| First sign-in | One extra click the first time; a silent one is unproven | Whether staging OpenBot signs in with Supabase ([sign-in](openbot-supabase-sign-in.md), proven on one workstation only) |
| Google sign-in | Its return address must be on Supabase's allow list, on the project shared with production | Needs approval. Password sign-in needs no change |
| OpenBot upgrades | A new route touches `routeTree.gen.ts` and the screen guide | The steps in [iPix screens](native-screens.md#upgrade-openbot) |

The route also needs its screen guide entry and a passage in the docs.

## Order

1. Settle the first two risks. Stop if a Bot can reach the token or the button.
2. Build the screen read only: it shows the plan and its costs.
3. Add **Approve and save**, **Change this plan** and **Reject**.
4. Switch the chat link. Keep the old page as a fallback.

## Done when, on staging

- Approve saves exactly one shoot, also after a double press or a reload.
- Reject saves nothing. A superseded or expired plan cannot be approved.
- Company B cannot open or decide Company A's plan.
- A Bot cannot approve, in chat or in a routine.
- Chrome, Safari and a phone.
