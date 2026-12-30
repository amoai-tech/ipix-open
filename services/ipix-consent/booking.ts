// The person checks, sends, approves and closes one studio booking (IPI-1596). An assistant only fills
// the form in through a link; the database refuses an assistant's sign-in for everything pressed here.
import type { AuthConfig } from "./client";
import { LOST, Refusal, signInLink, supabaseAs } from "./person";
import { element } from "./view";

export const BOOKING_PATH = "/oauth/booking";
export const BOOKING_REVIEW_PATH = "/oauth/booking/review";
export const STUDIOS_PATH = "/oauth/studios";

const DRAFT_KEY = "ipix-studio-booking";
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"];
export const TIME = "([01][0-9]|2[0-3]):[0-5][0-9]|24:00";

const WORDS: Record<string, string> = {
  FORBIDDEN: "Only an owner or editor of your company can do this.",
  NOT_FOUND: "This does not exist, or belongs to another company.",
  INVALID_INPUT:
    "Something here is not valid. Check the dates, times and price.",
  UNAVAILABLE:
    "The studio is not free then. Nothing was held. Choose another time.",
  START_PASSED: "The start time has passed, so this can no longer be approved.",
  PRICE_EXPIRED:
    "The studio's price has expired. Ask for a new quote and make a new request.",
  ACTIVE_RESERVATION:
    "There is a hold or booking in that time. Cancel it first.",
  NO_ACTIVE_HOLD: "The hold has ended, so there is nothing to answer.",
  ALREADY_DECIDED: "This request has already been decided.",
  IDEMPOTENCY_CONFLICT: "This has already been recorded.",
  SUPERSEDED_REVISION: "Someone changed this. Check it and try again.",
  STALE_REVISION: "Someone changed this. Check it and try again.",
  NOT_ALLOWED: "This cannot be booked for its shoot any more.",
  NAME_TAKEN: "Your company already has a studio with that name.",
};

/** A line screen readers hear change, and how to show what went wrong in it. */
export function statusLine(root: HTMLElement, title: string, next: string) {
  const status = element("p", "Loading…");
  status.setAttribute("role", "status");
  status.tabIndex = -1;
  const body = element("div");
  root.replaceChildren(element("h1", title), status, body);
  const explain = (error: unknown) => {
    if (!(error instanceof Refusal)) {
      status.textContent = LOST;
      return;
    }
    status.textContent =
      WORDS[error.code] ??
      (["UNAUTHENTICATED", "OTHER_ACCOUNT"].includes(error.code)
        ? error.message
        : `This was refused (${error.code}).`);
    if (error.code === "UNAUTHENTICATED") {
      status.append(" ", signInLink(next));
    }
  };
  return { status, body, explain };
}

export function field(
  label: string,
  id: string,
  value = "",
  settings: Partial<
    Pick<
      HTMLInputElement,
      | "type"
      | "min"
      | "max"
      | "step"
      | "maxLength"
      | "pattern"
      | "placeholder"
      | "title"
    >
  > = {},
) {
  const input = Object.assign(element("input"), settings);
  input.required = true;
  input.id = input.name = id;
  input.value = value;
  return { input, node: labelled(label, input) };
}

export function labelled(label: string, input: HTMLElement) {
  const caption = element("label", label);
  caption.htmlFor = input.id;
  const node = element("div");
  node.append(caption, input);
  return node;
}

export const timeField = (label: string, id: string, value = "") =>
  field(label, id, value, {
    pattern: TIME,
    placeholder: "09:00",
    title: "24-hour time, such as 09:00 or 17:30",
  });

export function button(label: string, press: () => void) {
  const node = element("button", label);
  node.type = "button";
  node.addEventListener("click", press);
  return node;
}

export const linkTo = (label: string, href: string) =>
  Object.assign(element("a", label), { href });

export const moment = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: "full",
    timeStyle: "short",
    timeZone,
  }).format(new Date(instant));

/** The end of a whole day, as that day: "19 January, 23:59" rather than midnight on the 20th. */
export const lastMoment = (instant: string, timeZone: string) =>
  moment(new Date(Date.parse(instant) - 1).toISOString(), timeZone);

type Space = {
  resourceId: string;
  name: string;
  timeZone: string;
  startsAt: string;
  endsAt: string;
  free: boolean;
};
type Supabase = ReturnType<typeof supabaseAs>;

/** The database turns a studio's own date and times into instants, so the browser never does. */
export async function spacesAt(
  supabase: Supabase,
  date: string,
  starts = "00:00",
  ends = "24:00",
): Promise<Space[]> {
  const answer = await supabase("rpc/find_booking_spaces", {
    p_date: date,
    p_starts: starts,
    p_ends: ends,
  });
  return answer.spaces;
}

export async function spaceAt(
  supabase: Supabase,
  resourceId: string,
  ...when: [date: string, starts?: string, ends?: string]
) {
  const spaces = await spacesAt(supabase, ...when);
  const space = spaces.find((each) => each.resourceId === resourceId);
  if (!space) throw new Refusal("NOT_FOUND");
  return space;
}

type Draft = {
  values: Record<string, string>;
  /** The last request sent and its key: the same one sent again is the same request. */
  sent?: { body: string; key: string };
};
type Page = Pick<Window, "sessionStorage" | "history"> & {
  location: Pick<Location, "hash" | "pathname" | "assign">;
};

/** A link from chat carries the booking after "#", which browsers never send to a server. */
function openDraft(page: Page): Draft & { linked?: boolean } {
  const kept: Draft = JSON.parse(
    page.sessionStorage.getItem(DRAFT_KEY) ?? '{"values":{}}',
  );
  if (page.location.hash.length < 2) return kept;
  const values = Object.fromEntries(
    new URLSearchParams(page.location.hash.slice(1)),
  );
  const draft = { values, sent: kept.sent };
  page.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  page.history.replaceState(null, "", page.location.pathname);
  return { ...draft, linked: true };
}

export async function renderBookingForm(
  root: HTMLElement,
  config: AuthConfig,
  getToken: () => string | null,
  page: Page,
) {
  const draft = openDraft(page);
  const { status, body, explain } = statusLine(
    root,
    "Request a studio",
    BOOKING_PATH,
  );
  const supabase = supabaseAs(config, getToken);
  let studios: { resourceId: string; name: string; timeZone: string }[];
  let waiting: {
    requestId: string;
    resourceName: string;
    timeZone: string;
    startsAt: string;
  }[];
  try {
    const [listed, pending] = await Promise.all([
      supabase("rpc/list_booking_spaces", {}),
      supabase("rpc/list_pending_booking_requests", {}),
    ]);
    studios = listed.spaces;
    waiting = pending.requests;
  } catch (error) {
    explain(error);
    return;
  }
  if (!studios.length) {
    status.textContent = "Your company has no studios yet.";
    body.append(linkTo("Add a studio", STUDIOS_PATH));
    return;
  }

  const { values } = draft;
  const choose = (
    label: string,
    id: string,
    options: (readonly [string, string])[],
  ) => {
    const input = element("select");
    input.id = input.name = id;
    input.required = true;
    for (const [value, text] of [["", "Choose"] as const, ...options]) {
      input.append(Object.assign(element("option", text), { value }));
    }
    // One this account cannot see is left for the person to choose.
    if (options.some(([value]) => value === values[id])) {
      input.value = values[id] ?? "";
    }
    return { input, node: labelled(label, input) };
  };
  const fields = [
    choose(
      "Studio",
      "studio",
      studios.map(
        ({ resourceId, name, timeZone }) =>
          [resourceId, `${name} (${timeZone})`] as const,
      ),
    ),
    field("Date", "date", values.date, { type: "date" }),
    timeField("Starts, studio time", "start", values.start),
    timeField("Ends, studio time", "end", values.end),
    field("Price the studio quoted, total", "price", values.price, {
      type: "number",
      min: "0",
      max: "1000000",
      step: "0.01",
    }),
    choose(
      "Currency",
      "currency",
      CURRENCIES.map((each) => [each, each] as const),
    ),
    field("Last day the quote is valid", "priceUntil", values.priceUntil, {
      type: "date",
    }),
  ];
  const send = element("button", "Send for approval");
  send.type = "submit";
  const form = element("form");
  form.append(...fields.map(({ node }) => node), send);
  const read = () =>
    Object.fromEntries(fields.map(({ input }) => [input.id, input.value]));
  const keep = () => {
    draft.values = read();
    page.sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ values: draft.values, sent: draft.sent }),
    );
  };
  form.addEventListener("input", keep);

  async function submit() {
    const now = read() as Record<
      "studio" | "date" | "start" | "end" | "price" | "currency" | "priceUntil",
      string
    >;
    const content = JSON.stringify(now);
    if (draft.sent?.body !== content) {
      draft.sent = { body: content, key: crypto.randomUUID() };
    }
    keep();
    const [space, quote] = await Promise.all([
      spaceAt(supabase, now.studio, now.date, now.start, now.end),
      spaceAt(supabase, now.studio, now.priceUntil),
    ]);
    if (!space.free) throw new Refusal("UNAVAILABLE");
    const sent = await supabase("rpc/submit_booking_request", {
      p_resource_id: now.studio,
      p_starts_at: space.startsAt,
      p_ends_at: space.endsAt,
      p_price_minor: Math.round(Number(now.price) * 100),
      p_currency: now.currency,
      p_price_expires_at: quote.endsAt,
      p_idempotency_key: draft.sent.key,
    });
    page.sessionStorage.removeItem(DRAFT_KEY);
    page.location.assign(
      `${BOOKING_REVIEW_PATH}?${new URLSearchParams({ request: sent.requestId })}`,
    );
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    send.disabled = form.inert = true;
    status.textContent = "Sending…";
    await submit().catch((error) => {
      explain(error);
      send.disabled = form.inert = false;
      status.focus();
    });
  });

  status.textContent = draft.linked
    ? "The assistant filled this in. Check every field before you send it."
    : "Sending holds nothing yet: you approve it on the next page.";
  body.append(form);
  if (waiting.length) {
    const list = element("ul");
    for (const each of waiting) {
      const item = element("li");
      item.append(
        linkTo(
          `${each.resourceName}: ${moment(each.startsAt, each.timeZone)}`,
          `${BOOKING_REVIEW_PATH}?${new URLSearchParams({ request: each.requestId })}`,
        ),
      );
      list.append(item);
    }
    body.append(element("h2", "Waiting for approval"), list);
  }
  body.append(linkTo("Studios and opening hours", STUDIOS_PATH));
}

type Booking = {
  requestId: string;
  revision: number;
  proposalHash: string;
  status: string;
  holdUntil: string | null;
  resourceName: string;
  timeZone: string;
  startsAt: string;
  endsAt: string;
  priceMinor: number;
  currency: string;
  priceExpiresAt: string;
};

const STATUS: Record<string, string> = {
  pending: "Waiting for approval. Nothing is held yet.",
  confirmed: "Confirmed. The studio accepted this booking.",
  rejected: "Rejected or cancelled. Nothing is held.",
  released: "Not booked. The studio declined, and the time is free again.",
  expired: "The hold ran out before the studio answered. Make a new request.",
};

/** One stored request, exactly as it would be approved, and what can be done with it now. */
export async function renderBookingReview(
  root: HTMLElement,
  config: AuthConfig,
  getToken: () => string | null,
  location: Pick<Location, "pathname" | "search">,
) {
  const { status, body, explain } = statusLine(
    root,
    "Studio booking",
    `${location.pathname}${location.search}`,
  );
  const supabase = supabaseAs(config, getToken);
  const id = new URLSearchParams(location.search).get("request");

  let shown = "";
  let now = "";
  const load = async () => {
    const booking: Booking = await supabase("rpc/get_booking_request", {
      p_request_id: id,
    });
    // Drawn again only when something changed, so a failed answer keeps what was typed.
    if (JSON.stringify(booking) !== shown) show(booking);
    shown = JSON.stringify(booking);
  };

  /** Always ends on what the database holds now, also after a lost answer. */
  async function act(command: string, data: Record<string, unknown>) {
    body.inert = true;
    status.textContent = "Saving…";
    const before = shown;
    let failure: unknown;
    await supabase(`rpc/${command}`, data).catch((error) => {
      failure = error;
    });
    await load().catch((error) => {
      failure ??= error;
    });
    // An answer that was lost after it took effect is not a failure: the page shows the result.
    if (failure && (failure instanceof Refusal || shown === before)) {
      explain(failure);
      if (shown !== before) status.append(` ${now}`);
    }
    body.inert = false;
    status.focus();
  }

  function show(booking: Booking) {
    const { timeZone, revision, status: state } = booking;
    const of = { p_request_id: booking.requestId, p_revision: revision };
    const key = `${booking.requestId}:${revision}`;
    const decide = (decision: "approved" | "rejected") => () =>
      void act("decide_booking_request", {
        ...of,
        p_proposal_hash: booking.proposalHash,
        p_decision: decision,
        p_idempotency_key: `${key}:${decision}`,
      });
    status.textContent = now =
      state === "held" && booking.holdUntil
        ? `Held until ${moment(booking.holdUntil, timeZone)}, studio time. Ask the studio, then record its answer.`
        : (STATUS[state] ?? state);
    const rows = element("dl");
    for (const [term, value] of [
      ["Studio", booking.resourceName],
      ["Starts", moment(booking.startsAt, timeZone)],
      ["Ends", moment(booking.endsAt, timeZone)],
      ["Time zone", timeZone],
      [
        "Price",
        new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: booking.currency,
        }).format(booking.priceMinor / 100),
      ],
      ["Quote valid until", lastMoment(booking.priceExpiresAt, timeZone)],
    ] as const) {
      rows.append(element("dt", term), element("dd", value));
    }
    body.replaceChildren(rows);
    if (state === "pending") {
      body.append(
        button("Approve and hold", decide("approved")),
        button("Reject", decide("rejected")),
      );
    }
    if (state === "held") {
      const proof = field("How the studio answered", "evidence", "", {
        maxLength: 500,
        placeholder: "Email from Ana, 5 January",
      });
      const answer = (response: "accepted" | "declined") => () => {
        if (!proof.input.reportValidity()) return;
        void act("record_booking_response", {
          ...of,
          p_response: response,
          p_evidence_ref: proof.input.value,
          p_idempotency_key: `${key}:${response}`,
        });
      };
      const form = element("form");
      form.addEventListener("submit", (event) => event.preventDefault());
      form.append(
        proof.node,
        button("Studio accepted", answer("accepted")),
        button("Studio declined", answer("declined")),
        button("Cancel the hold", decide("rejected")),
      );
      body.append(form);
    }
    if (state === "confirmed") {
      body.append(
        button("Cancel this booking", () => {
          if (
            window.confirm(
              "Cancel this booking? iPix does not tell the studio: do that yourself.",
            )
          ) {
            decide("rejected")();
          }
        }),
      );
    }
    body.append(linkTo("New studio request", BOOKING_PATH));
  }

  await load().catch(explain);
}
