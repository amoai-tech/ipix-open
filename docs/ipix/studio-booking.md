# Book a studio (IPI-1596, being set up on staging)

A Bot finds a free studio and drafts the request. A signed-in person sends it, approves it and records the
studio's answer. The Bot can do none of those three: the database refuses an app's sign-in.

Example: "Is North free on Friday from 10 to 4?" The Bot answers and gives a link. The link opens a filled-in
form; the person checks it, sends it, approves it, asks the studio, then records "Email from Ana".

## The journey

| Step | Where | What it changes |
|---|---|---|
| Add a studio, its hours and closed days | `/oauth/studios` | The company's studios |
| Ask what is free | Chat: `find_studios` | Nothing |
| Draft a request | Chat: `draft_studio_booking` | Nothing; it answers with a link |
| Send it | `/oauth/booking` | A pending request. Nothing is held |
| Approve or reject | `/oauth/booking/review?request=<id>` | Approving holds the studio for up to 48 hours |
| Record the studio's answer | The same page | Accepted confirms the booking; declined frees the time |

On the Mastra Production Assistant, each draft appears in the chat as a form: change the studio, date, time or
quoted price and press **Check availability** to draft it again. **Review booking** opens the booking page with this
draft filled in, and waits while the form holds a change that is not checked yet. The service draws the form and
sends the changed draft itself, not the model, so no field is made up on the way. A changed form, or a change to the same
studio on the same day asked for in words, replaces the older form; a replaced form is refused. Another studio or
day is a booking of its own. Other Bots answer in words with
the link.

Nobody needs the Bot: the form also works opened on its own.

## Rules worth knowing

- iPix does not contact the studio. The person does, and says where the answer came from.
- Every date and time is by the studio's own clock. The database turns them into instants
  (`find_booking_spaces`), so neither the Bot nor the browser does date math.
- A draft travels after `#` in the link, which browsers never send to a server. The page then removes it from
  the address. The Bot leaves out a price nobody gave.
- A studio is found by name whatever the capitals or extra spaces. For part of a name, or one typed without its
  accents, the Bot shows the studios that fit and asks which one. The saved name never changes.
- "Free" is the answer at that moment. Approving asks again under lock, so two people cannot hold one time.
- A hold ends after 48 hours, when the quote ends or when the booking starts, whichever comes first.
- Opening hours count for 180 days. The studios page says when they run out, more loudly in the last 30 days;
  after that nobody can book the studio until someone saves them again.
- Bookings and closed days go up to a year ahead, and the studios page lists that whole year. Requests nobody
  has decided yet are listed under **Waiting for approval** on `/oauth/booking`, the next 100 by date. They hold
  nothing.
- A changed link gains nothing: the database checks the company, the studio, the time and the price when the
  request is sent, and approval covers only the exact version on the page.
- Prices are in USD, EUR, GBP, CAD or AUD, the same as shoot plans.
- New hours never cancel a booking. The page says how many bookings now fall outside them.
- Owners and editors can change things. Viewers can only look.
- An OpenBot approval card is not a booking approval: "Always allow" can skip it.

## Switch it on

Each step is its own approved change on a hosted project, in this order. Until then nothing is visible.
Steps 1 to 3 were done for staging on 30 Dec 2026. Step 4 is not confirmed yet.

1. Apply migration `20261230142303`.
2. Deploy the consent service with `BOOKING_PAGES=true`.
3. Deploy the `mcp` function with `MCP_BOOKING_FORM_URL` set to the consent service's `/oauth/booking` address.
4. In OpenBot, open the iPix brands app, press **Refresh tools** and grant `find_studios` and
   `draft_studio_booking` to the Bots that should book.

To switch it off, remove the two settings. Bookings already made stay as they are.

## Not built yet

Models, equipment, packages, linking a request to a shoot, changing a sent request (reject it and send a new
one), and setup or cleanup time around a booking. Native Bookings screens are IPI-1597.
