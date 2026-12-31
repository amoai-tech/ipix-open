/**
 * What draft_studio_booking answered with, as a form in the chat (IPI-1596).
 *
 * Like the shoot plan's (draft-form.ts), this code writes both calls, not the model: the answer to a
 * form, and a sent form to the next draft. The form only drafts. Sending, approving and recording the
 * studio's answer stay on the booking pages, which sign the person in themselves.
 */
import {
  called,
  isObject,
  type Json,
  list,
  plannerAnswer,
  textOf,
  typed,
} from "../verified-costs.ts";
import type { Call } from "./draft-form-view.ts";
import { PLAN_FIELDS } from "./plan-fields.ts";

type Component = Json & { id: string; component: string };
/** `turn` counts what the person had said when it was drafted. */
type Booking = Call & { name: string; id: string; answer: Json; turn: number };

const DRAFT = /^(?:mcp__)?ipix[-_]brands__draft_studio_booking$/;
const FIND = /^(?:mcp__)?ipix[-_]brands__find_studios$/;

/** Numbers the bookings of a conversation, so a sent form names the one it changes. */
const heading = (number: number) => `Check studio booking ${number}:`;
const surfaceOf = ({ id }: Booking) => `studio-booking-${id}`;
const written = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

const DAY = /^\d{4}-\d\d-\d\d$/;
const START = /^([01]\d|2[0-3]):[0-5]\d$/;
const END = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
/** Whether a day exists: the 30th of February would be read as the 2nd of March. */
const isDay = (date: string) => {
  const day = DAY.test(date) ? new Date(date) : undefined;
  return !!day?.getTime() && day.toISOString().startsWith(date);
};

/** Whether an answer holds all the form says. A form of half of one could say a studio is free. */
function drawable(answer: Json): boolean {
  if (answer.saved !== false) return false;
  if (answer.choices !== undefined)
    return (
      Array.isArray(answer.choices) &&
      answer.choices.length > 0 &&
      answer.choices.every((each) => typeof each === "string")
    );
  const { studio, timeZone, free, date, startTime, endTime } = answer;
  return (
    [studio, timeZone].every((each) => typeof each === "string" && each) &&
    typeof free === "boolean" &&
    isDay(written(date)) &&
    START.test(written(startTime)) &&
    END.test(written(endTime)) &&
    written(startTime) < written(endTime)
  );
}

/** Follows which surfaces were closed: `close` is the only thing that updates one it did not create. */
function redraw(closed: Set<unknown>, input: Json) {
  const created = new Set<unknown>();
  for (const { createSurface, updateComponents } of list(input.operations)) {
    if (isObject(createSurface)) {
      created.add(createSurface.surfaceId);
    } else if (
      isObject(updateComponents) &&
      !created.has(updateComponents.surfaceId)
    )
      closed.add(updateComponents.surfaceId);
  }
}

/** Every booking drafted in the conversation, the forms already closed, and the studio names the tools gave. */
function readBookings(messages: Json[]) {
  const calls = new Map<unknown, Call & { name: string }>();
  const bookings: Booking[] = [];
  const closed = new Set<unknown>();
  let studios: string[] = [];
  let turn = 0;
  for (const { role, content } of messages) {
    if (role === "user") turn++;
    for (const part of list(content)) {
      if (part.type === "tool-call") {
        const { name, input } = called(part.toolName, part.input);
        if (isObject(input) && (DRAFT.test(name) || FIND.test(name)))
          calls.set(part.toolCallId, {
            toolName: String(part.toolName),
            name,
            input,
          });
        if (name === "render_ui" && isObject(input)) redraw(closed, input);
      }
      const call = calls.get(part.toolCallId);
      if (part.type !== "tool-result" || !call) continue;
      const answer = plannerAnswer(part.output);
      if (answer && FIND.test(call.name))
        studios = list(answer.studios).map(({ name }) => String(name));
      // A refusal, a failure or half an answer is the model's to explain.
      if (answer && DRAFT.test(call.name) && drawable(answer))
        bookings.push({ ...call, id: String(part.toolCallId), answer, turn });
    }
  }
  return { bookings, closed, studios, turn };
}

/** The draft a sent form asks for, or nothing when it is not wholly understood. */
function requested(text: string): Json | undefined {
  // `s`: a studio's saved name can hold a line break.
  const sent =
    /^Check studio booking \d+:\nStudio: (.+)\nDate: (\d{4}-\d\d-\d\d)\nFrom: (\d\d:\d\d)\nTo: (\d\d:\d\d)(?:\nPrice: (\d+(?:\.\d+)?) ([A-Z]{3})|\nCurrency: ([A-Z]{3}))?(?:\nPrice holds until: (\d{4}-\d\d-\d\d))?$/s.exec(
      text,
    );
  if (!sent) return undefined;
  const [, studio, date, startTime, endTime, price, paidIn, alone, until] =
    sent;
  const currency = paidIn ?? alone;
  return {
    studio,
    date,
    startTime,
    // A time input shows the end of the day as 00:00.
    endTime: endTime === "00:00" ? "24:00" : endTime,
    ...(price ? { price: Number(price) } : {}),
    ...(currency ? { currency } : {}),
    ...(until ? { priceValidUntil: until } : {}),
  };
}

const calc = (expression: string, args: Json) => ({
  "@call": "calc",
  args: { expression, ...args },
});

const note = (id: string, text: unknown): Component => ({
  id,
  component: "Text",
  size: "sm",
  color: "secondary",
  text,
});

const dayOf = (date: unknown) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(new Date(String(date)));

/** "6 hours", "1 hour 30 minutes". Both times are on one day, by the studio's own clock. */
function lengthOf(from: unknown, to: unknown): string {
  const [start, end] = [from, to].map((time) => {
    const [hours, minutes] = written(time).split(":").map(Number);
    return hours * 60 + minutes;
  });
  const said = (count: number, unit: string) =>
    count ? [`${count} ${unit}${count === 1 ? "" : "s"}`] : [];
  return [
    ...said(Math.floor((end - start) / 60), "hour"),
    ...said((end - start) % 60, "minute"),
  ].join(" ");
}

function statusOf({ answer }: Booking): string {
  if (Array.isArray(answer.choices))
    return answer.more
      ? "More studios fit that name than are listed. Choose one, or ask with more of its name."
      : "Which studio do you mean? Choose one, then check availability.";
  const when = `${dayOf(answer.date)}, ${written(answer.startTime)} to ${written(answer.endTime)} (${lengthOf(answer.startTime, answer.endTime)}), ${written(answer.timeZone)} time`;
  return answer.free
    ? `Draft. Free on ${when}. Nothing is sent, booked or held yet.`
    : `Not free on ${when}. Try another time or studio.`;
}

function draw(booking: Booking, number: number, known: string[]): Json[] {
  const { answer, input: asked } = booking;
  const choices = Array.isArray(answer.choices)
    ? answer.choices.map(String)
    : undefined;
  const studio = choices ? "" : written(answer.studio);
  const names = choices ?? (known.includes(studio) ? known : []);
  const values = {
    studio,
    date: written(asked.date),
    startTime: written(asked.startTime),
    // A time input cannot show 24:00.
    endTime: asked.endTime === "24:00" ? "00:00" : written(asked.endTime),
    price: written(asked.price),
    currency: written(asked.currency),
    priceValidUntil: written(asked.priceValidUntil),
  };
  const fields = Object.keys(values);
  const args = Object.fromEntries([
    ["heading", heading(number)],
    ...fields.map((name) => [name, { "@path": `/${name}` }]),
    ...Object.entries(values).map(([name, was]) => [`was_${name}`, was]),
  ]);
  const priced = "'' + price != ''";
  const changed = fields
    .map((name) => `'' + ${name} != was_${name}`)
    .join(" || ");
  const empty = ["studio", "date", "startTime", "endTime"]
    .map((name) => `'' + ${name} == ''`)
    .join(" || ");
  const unpriced = `(${priced} && '' + currency == '')`;
  const message = [
    "heading",
    "'\nStudio: ' + studio",
    "'\nDate: ' + date",
    "'\nFrom: ' + startTime",
    "'\nTo: ' + endTime",
    `(${priced} ? '\nPrice: ' + price + ' ' + currency : '' + currency == '' ? '' : '\nCurrency: ' + currency)`,
    "('' + priceValidUntil == '' ? '' : '\nPrice holds until: ' + priceValidUntil)",
  ].join(" + ");
  const field = (id: string, label: string, component: string, more = {}) => ({
    id,
    label,
    component,
    value: { "@path": `/${id}` },
    ...more,
  });
  const choice = (each: string) => ({ value: each, label: each });
  const checks = [
    {
      condition: {
        "@call": "regex",
        args: {
          value: { "@path": "/price" },
          pattern: "^(\\d+(\\.\\d{1,2})?)?$",
        },
      },
      message: "Write the price as a number, like 450.",
    },
  ];
  const link = typeof answer.sendLink === "string" ? answer.sendLink : "";
  const rows = [
    ["date", "startTime", "endTime"],
    ["price", "currency", "priceValidUntil"],
  ];
  const components: Component[] = [
    {
      id: "root",
      component: "Form",
      onSubmit: {
        event: {
          name: "check_studio_booking",
          userMessage: calc(message, args),
        },
      },
      // The buttons come first: OpenBot folds a form this tall on a phone, and would hide them below.
      children: [
        "title",
        "status",
        "actions",
        "studio",
        ...rows.map((_, row) => `row${row}`),
        "needs",
      ],
    },
    {
      id: "title",
      component: "Title",
      text: studio ? `Book ${studio}` : "Book a studio",
    },
    note("status", statusOf(booking)),
    names.length > 1 || choices
      ? field("studio", "Studio", "Select", {
          placeholder: "Choose a studio",
          options: names.map(choice),
        })
      : field("studio", "Studio", "TextField"),
    ...rows.map((children, row) => ({
      id: `row${row}`,
      component: "Grid",
      columns: 3,
      children,
    })),
    field("date", "Date", "DateTimeInput", { enableDate: true }),
    field("startTime", "From", "DateTimeInput", { enableTime: true }),
    field("endTime", "To", "DateTimeInput", { enableTime: true }),
    // Not the number variant: OpenBot keeps a number that was cleared as 0, and 0 is a price here.
    field("price", "Quoted price", "TextField", { checks }),
    field("currency", "Currency", "Select", {
      placeholder: "Not chosen",
      clearable: true,
      options: PLAN_FIELDS.currency.choices.map(([each]) => choice(each)),
    }),
    field("priceValidUntil", "Price holds until", "DateTimeInput", {
      enableDate: true,
    }),
    note(
      "needs",
      calc(
        `${unpriced} ? 'Choose a currency for the price.' : (${empty}) ? 'A studio, a date and both times are needed.' : 'The price is the one the studio quoted you. You can add it on the next page.'`,
        args,
      ),
    ),
    {
      id: "actions",
      component: "Row",
      wrap: "wrap",
      children: ["check", ...(link ? ["send"] : [])],
    },
    {
      id: "check",
      component: "Button",
      label: "Check availability",
      ...(link ? {} : { variant: "primary" }),
      submit: true,
      checks,
      disabled: calc(`!(${changed}) || ${empty} || ${unpriced}`, args),
    },
    // The link holds this draft, so it waits while the form holds something else.
    ...(link
      ? [
          {
            id: "send",
            component: "Button",
            label: "Review booking",
            variant: "primary",
            href: link,
            disabled: calc(changed, args),
          },
        ]
      : []),
  ];
  const surfaceId = surfaceOf(booking);
  return [
    { version: "1.0", createSurface: { surfaceId, dataModel: values } },
    { version: "1.0", updateComponents: { surfaceId, components } },
  ];
}

/** Marks a form as replaced by a newer draft, and takes its buttons away. */
const close = (booking: Booking): Json => ({
  version: "1.0",
  updateComponents: {
    surfaceId: surfaceOf(booking),
    components: [
      note("status", "Replaced by the form below."),
      { id: "actions", component: "Row", children: [] },
    ],
  },
});

/** What the person said last, the booking whose form they sent, if any, and all that is known. */
function readChat(messages: Json[]) {
  const read = readBookings(messages);
  const said = messages.findLast(({ role }) => role === "user");
  const text = typed(textOf(said?.content)).trim();
  const from = read.bookings.find((_, index) =>
    text.startsWith(`${heading(index + 1)}\n`),
  );
  return { ...read, said, text, from };
}

/** What a form already replaced is answered with: it could undo what came after it. */
export function replacedBookingReply(
  messages: Json[],
  offered: Set<unknown>,
): string | undefined {
  const { closed, from, said } = readChat(messages);
  if (!offered.has("render_ui") || messages.at(-1) !== said) return undefined;
  return from && closed.has(surfaceOf(from))
    ? "That booking form was replaced by a newer one, so nothing was changed. Please make the change in the newer form."
    : undefined;
}

/**
 * Whether `next` is a change to `booking` asked for in words: the same studio on the same day, or
 * the studio chosen from its list for that day. Another studio or day is a booking of its own, so
 * its form stays.
 */
const changes = (next: Booking, booking: Booking) =>
  Array.isArray(booking.answer.choices)
    ? booking.answer.choices.includes(next.answer.studio) &&
      booking.input.date === next.answer.date
    : booking.answer.studio === next.answer.studio &&
      booking.answer.date === next.answer.date;

/** The call this step makes without asking the model, when it is one of the form's two. */
export function bookingFormCall(
  messages: Json[],
  offered: Set<unknown>,
): Call | undefined {
  const last = messages.at(-1);
  if (!last || !offered.has("render_ui")) return undefined;
  const { bookings, closed, studios, turn, said, text, from } =
    readChat(messages);

  if (last.role === "tool") {
    const answered = new Set(
      list(last.content).map(({ toolCallId }) => toolCallId),
    );
    const drawn = bookings.filter(({ id }) => answered.has(id));
    if (!drawn.length) return undefined;
    const replaced = bookings.filter(
      (booking) =>
        booking.turn < turn &&
        !closed.has(surfaceOf(booking)) &&
        (from
          ? booking === from
          : drawn.some((next) => changes(next, booking))),
    );
    return {
      toolName: "render_ui",
      input: {
        target: "chat",
        operations: [
          ...replaced.map(close),
          ...drawn.flatMap((booking) =>
            draw(booking, bookings.indexOf(booking) + 1, studios),
          ),
        ],
      },
    };
  }

  const request =
    from && !closed.has(surfaceOf(from)) ? requested(text) : undefined;
  if (last !== said || !from || !request || !offered.has(from.toolName))
    return undefined;
  const { toolName, name } = from;
  return {
    toolName,
    input:
      toolName === "call_found_tool" ? { name, arguments: request } : request,
  };
}
