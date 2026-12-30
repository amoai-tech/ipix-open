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
  value === undefined || value === null ? "" : String(value);

/** Follows which surfaces are open: `close` is the only thing that updates one it did not create. */
function redraw(open: Set<unknown>, input: Json) {
  const created = new Set<unknown>();
  for (const { createSurface, updateComponents } of list(input.operations)) {
    if (isObject(createSurface)) {
      created.add(createSurface.surfaceId);
      open.add(createSurface.surfaceId);
    } else if (
      isObject(updateComponents) &&
      !created.has(updateComponents.surfaceId)
    )
      open.delete(updateComponents.surfaceId);
  }
}

/** Every booking drafted in the conversation, the forms still open, and the studio names the tools gave. */
function readBookings(messages: Json[]) {
  const calls = new Map<unknown, Call & { name: string }>();
  const bookings: Booking[] = [];
  const open = new Set<unknown>();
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
        if (name === "render_ui" && isObject(input)) redraw(open, input);
      }
      const call = calls.get(part.toolCallId);
      if (part.type !== "tool-result" || !call) continue;
      const answer = plannerAnswer(part.output);
      if (answer && FIND.test(call.name))
        studios = list(answer.studios).map(({ name }) => String(name));
      // A refusal or a failure is the model's to explain.
      if (answer?.saved === false && DRAFT.test(call.name))
        bookings.push({ ...call, id: String(part.toolCallId), answer, turn });
    }
  }
  return { bookings, open, studios, turn };
}

/** The draft a sent form asks for, or nothing when it is not wholly understood. */
function requested(text: string): Json | undefined {
  const sent =
    /^Check studio booking \d+:\nStudio: (.+)\nDate: (\d{4}-\d\d-\d\d)\nFrom: (\d\d:\d\d)\nTo: (\d\d:\d\d)(?:\nPrice: (\d+(?:\.\d+)?) ([A-Z]{3}))?(?:\nPrice holds until: (\d{4}-\d\d-\d\d))?$/.exec(
      text,
    );
  if (!sent) return undefined;
  const [, studio, date, startTime, endTime, price, currency, until] = sent;
  return {
    studio,
    date,
    startTime,
    endTime,
    ...(price ? { price: Number(price), currency } : {}),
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
    endTime: written(asked.endTime),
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
  const incomplete = `(${["studio", "date", "startTime", "endTime"]
    .map((name) => `'' + ${name} == ''`)
    .join(" || ")} || (${priced} && '' + currency == ''))`;
  const message = [
    "heading",
    "'\nStudio: ' + studio",
    "'\nDate: ' + date",
    "'\nFrom: ' + startTime",
    "'\nTo: ' + endTime",
    `(${priced} ? '\nPrice: ' + price + ' ' + currency : '')`,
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
    // A time input cannot show 24:00, the end of the day.
    values.endTime === "24:00"
      ? field("endTime", "To", "TextField")
      : field("endTime", "To", "DateTimeInput", { enableTime: true }),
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
        `${priced} && '' + currency == '' ? 'Choose a currency for the price.' : 'The price is the one the studio quoted you. You can add it on the next page.'`,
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
      disabled: calc(`!(${changed}) || ${incomplete}`, args),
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

/** The call this step makes without asking the model, when it is one of the form's two. */
export function bookingFormCall(
  messages: Json[],
  offered: Set<unknown>,
): Call | undefined {
  const last = messages.at(-1);
  const { bookings, open, studios, turn } = readBookings(messages);
  if (!last || !bookings.length || !offered.has("render_ui")) return undefined;
  const said = messages.findLast(({ role }) => role === "user");
  const text = typed(textOf(said?.content)).trim();
  const from = bookings.find((_, index) =>
    text.startsWith(`${heading(index + 1)}\n`),
  );

  if (last.role === "tool") {
    const answered = new Set(
      list(last.content).map(({ toolCallId }) => toolCallId),
    );
    const drawn = bookings.flatMap((booking, index) =>
      answered.has(booking.id) ? draw(booking, index + 1, studios) : [],
    );
    if (!drawn.length) return undefined;
    // A sent form replaces itself. A change asked for in words, or sent from a form already
    // replaced, replaces every form of an earlier turn: which one was meant is not known.
    const replaced =
      from && open.has(surfaceOf(from))
        ? [from]
        : bookings.filter(
            (booking) => booking.turn < turn && open.has(surfaceOf(booking)),
          );
    return {
      toolName: "render_ui",
      input: {
        target: "chat",
        operations: [...replaced.map(close), ...drawn],
      },
    };
  }

  const request = from ? requested(text) : undefined;
  if (last !== said || !from || !request || !offered.has(from.toolName))
    return undefined;
  const { toolName, name } = from;
  return {
    toolName,
    input:
      toolName === "call_found_tool" ? { name, arguments: request } : request,
  };
}
