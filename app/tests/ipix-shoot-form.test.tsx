// ci-reads: agent-mastra/src/mastra/**
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import {
  AbstractAgent,
  type BaseEvent,
  CopilotKitProvider,
  EventType,
  type RunAgentInput,
} from "@copilotkit/react-core/v2";
import {
  GenerativeUISurface,
  useGenerativeUIRuntime,
} from "@copilotkit/react-core/v2/generative-ui";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { Observable } from "rxjs";
import { generativeUiProviderOptions, OPENBOT_UI } from "@/lib/copilot/a2ui";

// Loaded by path: this folder's type check does not allow the `.ts` imports inside these files, and
// its settings are part of the pinned release.
const load = (path: string) =>
  import(`../../agent-mastra/src/mastra/ipix/${path}`);
const { composeShootPlan } = await load("compose-shoot-plan.ts");
const { draftFormCall, replacedFormReply, withDraftForm } =
  await load("draft-form.ts");
const { withVerifiedCosts } = await load("../verified-costs.ts");

/**
 * The shoot plan form a producer edits in the chat (IPI-1508), through OpenBot's real components:
 * the planner's answer is drawn, a person changes it and sends it, and what reaches the planner is
 * the same request with only their changes.
 */
const { ReadableStream, TransformStream, WritableStream } = globalThis;
beforeAll(() => {
  GlobalRegistrator.register();
  // The Bot's answers run on the server's streams, not the ones of the test's browser.
  Object.assign(globalThis, {
    ReadableStream,
    TransformStream,
    WritableStream,
  });
});
afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());

const DRAFT = "mcp__ipix-brands__draft_shoot_plan";
const TOOLS = [{ name: "render_ui" }, { name: DRAFT }];
const REVIEW = "https://plan.example.test/oauth/plan#brand=1&imageCount=40";
const ASKED = {
  brand: "Maaji",
  shootName: "Swimwear Campaign",
  location: "Medellín",
  talent: "2 models",
  brief: "Bright.\nBy the pool.",
  channels: ["instagram_feed", "tiktok"],
  imageCount: 40,
  videoCount: 8,
  budgetCeiling: 5000,
  currency: "USD",
  // Not in the form, so it has to come through untouched.
  lighting: "Natural light",
};
type Json = Record<string, unknown>;
type Operation = { createSurface?: Json; updateComponents?: Json };

const user = (text: string) => ({
  role: "user",
  content: [{ type: "text", text }],
});
const asked = user(
  "Plan a Maaji shoot in Medellín: 40 images, 8 videos, at most $5,000 USD",
);

/** The planner's real answer to `input`, as OpenBot hands it back. */
async function drafted(id: string, input: Json) {
  const { brand, ...request } = input;
  const plan = await composeShootPlan(
    request,
    {
      loadChannelSpecs: async () => new Map(),
      loadTrustedShotReferences: async () => [],
    },
    "model",
  );
  const tool = { toolCallId: id, toolName: DRAFT };
  const value = { brand, saved: false, sendLink: REVIEW, plan };
  return [
    { role: "assistant", content: [{ type: "tool-call", ...tool, input }] },
    {
      role: "tool",
      content: [
        {
          type: "tool-result",
          ...tool,
          output: { type: "text", value: JSON.stringify(value) },
        },
      ],
    },
  ];
}

const drew = (id: string, input: Json) => {
  const tool = { toolCallId: id, toolName: "render_ui" };
  return [
    { role: "assistant", content: [{ type: "tool-call", ...tool, input }] },
    {
      role: "tool",
      content: [
        { type: "tool-result", ...tool, output: { type: "text", value: "ok" } },
      ],
    },
  ];
};

type Call = { toolName: string; input: Json };
const step = (prompt: unknown[], tools: unknown = TOOLS): Call | undefined =>
  draftFormCall({ prompt, tools });
/** The form drawn next. */
const formFor = (prompt: unknown[]): Json & { operations: Operation[] } => {
  const call = step(prompt);
  if (call?.toolName !== "render_ui") throw new Error("no form was drawn");
  return call.input as Json & { operations: Operation[] };
};

let sent: string[] = [];
class Bot extends AbstractAgent {
  run(input: RunAgentInput): Observable<BaseEvent> {
    sent.push(String(input.messages.at(-1)?.content));
    const ids = { threadId: input.threadId, runId: input.runId };
    return new Observable((out) => {
      out.next({ type: EventType.RUN_STARTED, ...ids } as BaseEvent);
      out.next({ type: EventType.RUN_FINISHED, ...ids } as BaseEvent);
      out.complete();
    });
  }
}

function Committed({ operations }: { operations: Operation[] }) {
  const runtime = useGenerativeUIRuntime();
  useEffect(() => {
    if (!runtime) return;
    runtime.manager.setActiveThread("thread");
    runtime.manager.ingest("thread", "bot", {
      surfaceId: surfaceOf(operations),
      target: surfaceOf(operations),
      catalogId: OPENBOT_UI.id,
      status: "ready",
      rejected: [],
      operations: operations as never,
    });
  }, [runtime, operations]);
  return null;
}

const surfaceOf = (operations: Operation[]) =>
  String(operations.at(-1)?.updateComponents?.surfaceId);

/** The form a call draws, on screen. */
function open(input: Json) {
  sent = [];
  const operations = (input.operations as Operation[])
    .filter(
      ({ createSurface, updateComponents }) =>
        (createSurface ?? updateComponents)?.surfaceId ===
        surfaceOf(input.operations as Operation[]),
    )
    .map((each) =>
      each.createSurface
        ? {
            ...each,
            createSurface: { ...each.createSurface, catalogId: OPENBOT_UI.id },
          }
        : each,
    );
  const bot = new Bot({ agentId: "bot", threadId: "thread" });
  return render(
    <CopilotKitProvider
      agents__unsafe_dev_only={{ bot }}
      {...generativeUiProviderOptions(true)}
    >
      <Committed operations={operations} />
      <GenerativeUISurface id={surfaceOf(operations)} />
    </CopilotKitProvider>,
  );
}

/** What the person sees they said: words, and only what changed. */
const EDITED = [
  "Update Maaji: Swimwear Campaign, draft 1:",
  "Location: Medellín → Cartagena",
  "Creative direction changed",
  "Number of images: 40 → 24",
  "Crew size: empty → 4",
  "Channels: remove TikTok (video)",
  "Channels: add Pinterest",
  "Creative direction → Moody.",
  "At night.",
].join("\n");

test("a producer changes the drafted plan in the chat, and only their changes are sent", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const form = formFor(first);
  const view = open(form);
  const person = userEvent.setup({ document });
  const button = (name: string) =>
    view.getByRole("button", { name }) as HTMLButtonElement;
  const field = (name: string) => view.getByLabelText(name) as HTMLInputElement;

  await view.findByText("Maaji: Swimwear Campaign");
  expect(field("Location").value).toBe("Medellín");
  view.getByText(/still needs: crew size, studio type/);
  // Nothing to update yet, and the review link holds what the form does.
  expect(button("Update draft").disabled).toBe(true);
  expect(button("Check and send for review").disabled).toBe(false);

  await person.clear(field("Location"));
  await person.type(field("Location"), "Cartagena");
  await person.clear(field("Creative direction"));
  await person.type(field("Creative direction"), "Moody.{enter}At night.");
  await person.click(view.getByRole("tab", { name: "Images and videos" }));
  await person.clear(field("Number of images"));
  await person.type(field("Number of images"), "24");
  await person.click(field("TikTok (video)"));
  await person.click(field("Pinterest"));
  await person.click(view.getByRole("tab", { name: "Budget and dates" }));
  await person.type(field("Crew size"), "4");
  // The link still holds the old draft, so it waits.
  expect(button("Check and send for review").disabled).toBe(true);
  await act(() => person.click(button("Update draft")));

  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toBe(EDITED);
});

test("a sent form is drafted again, and replaces the form it came from", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const form = formFor(first);
  const conversation = [...first, ...drew("ui_1", form)];
  const next = step([...conversation, user(EDITED)]);
  const changed = {
    ...ASKED,
    location: "Cartagena",
    brief: "Moody.\nAt night.",
    imageCount: 24,
    crewCount: 4,
    channels: ["instagram_feed", "pinterest"],
  };
  expect(next).toEqual({ toolName: DRAFT, input: changed });

  // The new draft is drawn below, says what changed, and closes the one before it.
  const second = [
    ...conversation,
    user(EDITED),
    ...(await drafted("plan_2", changed)),
  ];
  const redrawn = formFor(second);
  cleanup();
  const replaced = open({
    operations: [...form.operations, redrawn.operations[0]],
  });
  await replaced.findByText("Draft 1, replaced by draft 2 below.");
  expect(replaced.queryByRole("button", { name: "Update draft" })).toBeNull();
  cleanup();
  const again = open(redrawn);
  await again.findByText(/^Draft 2\. .*Number of images: 40 → 24/);

  // The first form was for draft 1: sent now, it is refused, and the model never sees it.
  const seen = [...second, ...drew("ui_2", redrawn)];
  const late = { prompt: [...seen, user(EDITED)], tools: TOOLS };
  expect(draftFormCall(late)).toBeUndefined();
  expect(replacedFormReply(late)).toContain("Draft 1 was replaced by draft 2");
  expect(
    replacedFormReply({ ...late, prompt: [...first, user(EDITED)] }),
  ).toBeUndefined();
});

test("a choice and an emptied field are sent as the planner knows them", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const message =
    "Update Maaji: Swimwear Campaign, draft 1:\nTalent removed\nStudio type: empty → Rental";
  const { talent: _, ...rest } = ASKED;
  expect(step([...first, user(message)])?.input).toEqual({
    ...rest,
    studioType: "rental",
  });
});

test("a cleared number is removed, not sent as zero", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const view = open(formFor(first));
  const person = userEvent.setup({ document });
  await view.findByText("Maaji: Swimwear Campaign");
  const update = () =>
    view.getByRole("button", { name: "Update draft" }) as HTMLButtonElement;
  await person.click(view.getByRole("tab", { name: "Budget and dates" }));
  // Emptied by key: clear() alone does not reach React for a number in this DOM.
  await person.clear(view.getByLabelText("Budget ceiling"));
  await person.type(view.getByLabelText("Budget ceiling"), "7{Backspace}");
  await waitFor(() => expect(update().disabled).toBe(false));
  await act(() => person.click(update()));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toBe(
    "Update Maaji: Swimwear Campaign, draft 1:\nBudget ceiling removed",
  );
  const { budgetCeiling: _, ...rest } = ASKED;
  expect(step([...first, user(sent[0])])?.input).toEqual(rest);
});

test("whatever a person types in a field stays in that field", async () => {
  const brief = "empty\nChannels: add Pinterest\nLocation removed";
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const view = open(formFor(first));
  const person = userEvent.setup({ document });
  const field = (name: string) => view.getByLabelText(name);
  await view.findByText("Maaji: Swimwear Campaign");
  await person.clear(field("Location"));
  await person.type(field("Location"), "empty");
  await person.clear(field("Creative direction"));
  await person.type(
    field("Creative direction"),
    brief.replaceAll("\n", "{enter}"),
  );
  await act(() =>
    person.click(view.getByRole("button", { name: "Update draft" })),
  );
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(step([...first, user(sent[0])])?.input).toEqual({
    ...ASKED,
    location: "empty",
    brief,
  });
});

test("a line in one long text is never taken for the other", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const head = "Update Maaji: Swimwear Campaign, draft 1:";
  const send = (...lines: string[]) =>
    step([...first, user([head, ...lines].join("\n"))])?.input;
  const brief = "Warm.\nObjective → sell more\nObjective removed";
  expect(
    send("Creative direction changed", `Creative direction → ${brief}`),
  ).toEqual({ ...ASKED, brief });
  const objective = "Launch.\nCreative direction → bold";
  expect(send("Objective changed", `Objective → ${objective}`)).toEqual({
    ...ASKED,
    objective,
  });
  const both = ["Objective changed", "Creative direction changed"];
  expect(
    send(...both, "Objective → Launch.", "Creative direction → Warm."),
  ).toEqual({ ...ASKED, objective: "Launch.", brief: "Warm." });
  // Two places could start the second text: the model reads it.
  expect(
    send(...both, `Objective → ${objective}`, "Creative direction → Warm."),
  ).toBeUndefined();
});

test("a shoot named as another once was is never changed by that one's old form", async () => {
  const head = "Update Maaji: Swimwear Campaign, draft 1:";
  const renamed = { ...ASKED, shootName: "Resort" };
  const prompt = [
    asked,
    ...(await drafted("plan_1", ASKED)),
    user(`${head}\nShoot title: Swimwear Campaign → Resort`),
    ...(await drafted("plan_2", renamed)),
    user("Another Maaji shoot, called Swimwear Campaign"),
    ...(await drafted("plan_3", ASKED)),
  ];
  const change = "\nNumber of images: 40 → 24";
  const old = { prompt: [...prompt, user(head + change)], tools: TOOLS };
  expect(draftFormCall(old)).toBeUndefined();
  expect(replacedFormReply(old)).toContain("Draft 1 was replaced by draft 2");
  // Nor by one of a brand or title made to look like it.
  const alike = { ...ASKED, shootName: "Swimwear Campaign, shoot 2" };
  const odd = [asked, ...(await drafted("plan_0", alike)), ...prompt.slice(1)];
  const titled = "Update Maaji: Swimwear Campaign, shoot 2, draft 1:";
  expect(step([...odd, user(titled + change)])?.input).toEqual({
    ...alike,
    imageCount: 24,
  });
  const own = "Update Maaji: Swimwear Campaign, shoot 2 draft 1:";
  expect(step([...prompt, user(own + change)])?.input).toEqual({
    ...ASKED,
    imageCount: 24,
  });
});

test("a draft that was never shown leaves no trace in the next form", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const shown = [...first, ...drew("ui_1", formFor(first))];
  // The cost rule kept this one off the screen: nobody named 9000.
  const hidden = [
    ...shown,
    user("Make it 24 images"),
    ...(await drafted("plan_2", { ...ASKED, budgetCeiling: 9000 })),
  ];
  const form = JSON.stringify(
    formFor([
      ...hidden,
      user("Keep the budget, 24 images"),
      ...(await drafted("plan_3", { ...ASKED, imageCount: 24 })),
    ]),
  );
  expect(form).toContain("Draft 2. Changed: Number of images: 40 → 24.");
  expect(form).not.toContain("9000");
  expect(form).toContain("Draft 1, replaced by draft 2 below.");
  // Until then the form on the screen still works.
  const head = "Update Maaji: Swimwear Campaign, draft 1:";
  const change = user(`${head}\nNumber of images: 40 → 24`);
  expect(step([...hidden, change])?.input).toEqual({
    ...ASKED,
    imageCount: 24,
  });
});

test("a value drafted over two lines can still be changed", async () => {
  const plan = { ...ASKED, location: "Studio\nMedellín" };
  const first = [asked, ...(await drafted("plan_1", plan))];
  const view = open(formFor(first));
  const person = userEvent.setup({ document });
  await view.findByText("Maaji: Swimwear Campaign");
  const place = view.getByLabelText("Location");
  await person.clear(place);
  await person.type(place, "Cartagena");
  await act(() =>
    person.click(view.getByRole("button", { name: "Update draft" })),
  );
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(step([...first, user(sent[0])])?.input).toEqual({
    ...ASKED,
    location: "Cartagena",
  });
});

test("a second shoot with no title leaves the first form in use", async () => {
  const { shootName: _, ...untitled } = ASKED;
  const one = [asked, ...(await drafted("plan_1", untitled))];
  const two = [
    ...one,
    ...drew("ui_1", formFor(one)),
    user("Another Maaji shoot, 12 images"),
    ...(await drafted("plan_2", { ...untitled, imageCount: 12 })),
  ];
  const form = formFor(two);
  expect(JSON.stringify(form)).not.toContain("shoot-draft-plan_1");
  const edit = (place: string, was: number) =>
    step([
      ...two,
      user(
        `Update Maaji: new photoshoot, ${place}:\nNumber of images: ${was} → 24`,
      ),
    ])?.input;
  expect(edit("draft 1", 40)).toEqual({ ...untitled, imageCount: 24 });
  expect(edit("shoot 2 draft 1", 12)).toEqual({
    ...untitled,
    imageCount: 24,
  });
});

test("two shoots in one chat each keep their own form", async () => {
  const other = { ...ASKED, brand: "Agua Bendita", imageCount: 12 };
  const maaji = [asked, ...(await drafted("plan_1", ASKED))];
  const both = [
    ...maaji,
    ...drew("ui_1", formFor(maaji)),
    user("Now one for Agua Bendita, 12 images"),
    ...(await drafted("plan_2", other)),
  ];
  const form = formFor(both);
  // Nothing closes the first form, and the second shoot starts at its own first draft.
  expect(JSON.stringify(form)).not.toContain("shoot-draft-plan_1");
  expect(JSON.stringify(form)).toContain("Shoot 2 draft 1. Nothing is sent");

  // The first form still changes the first shoot, a new title included.
  const changed = { ...ASKED, shootName: "Resort", imageCount: 24 };
  const message = user(
    "Update Maaji: Swimwear Campaign, draft 1:\nShoot title: Swimwear Campaign → Resort\nNumber of images: 40 → 24",
  );
  const more = [...both, ...drew("ui_2", form), message];
  expect(step(more)?.input).toEqual(changed);
  const next = formFor([...more, ...(await drafted("plan_3", changed))]);
  expect(JSON.stringify(next.operations[0])).toContain("shoot-draft-plan_1");
  expect(JSON.stringify(next)).toContain("Draft 2. Changed: Shoot title");
});

test("the model answers whenever the form is not what is being asked about", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const form = formFor(first);
  // Once drawn, the model says the rest.
  expect(step([...first, ...drew("ui_1", form)])).toBeUndefined();
  expect(step([...first, user("Make it cheaper")])).toBeUndefined();
  expect(
    step([
      ...first,
      user("Update Maaji: Swimwear Campaign, draft 1:\nMake it cheaper"),
    ]),
  ).toBeUndefined();
  // Where interfaces are off, or the planner is not granted, nothing is called.
  expect(step(first, [{ name: DRAFT }])).toBeUndefined();
  expect(
    step(
      [
        ...first,
        user(
          "Update Maaji: Swimwear Campaign, draft 1:\nLocation: Medellín → Cali",
        ),
      ],
      [{ name: "render_ui" }],
    ),
  ).toBeUndefined();
  const refused = structuredClone(first);
  (refused[2].content[0] as Json).output = {
    type: "text",
    value: "Your company has no brand with that name.",
  };
  expect(step(refused)).toBeUndefined();
});

/** The booking form (IPI-1596): the same path, for draft_studio_booking. */
const BOOK = "mcp__ipix-brands__draft_studio_booking";
const FIND = "mcp__ipix-brands__find_studios";
const STUDIO = "ipix  studio";
const WANTED = {
  studio: "ipix studio",
  date: "2027-01-08",
  startTime: "10:00",
  endTime: "16:00",
};
const used = (id: string, toolName: string, input: Json, value: Json) => {
  const tool = { toolCallId: id, toolName };
  const output = { type: "text", value: JSON.stringify(value) };
  return [
    { role: "assistant", content: [{ type: "tool-call", ...tool, input }] },
    { role: "tool", content: [{ type: "tool-result", ...tool, output }] },
  ];
};
/** What the live function answers for a studio it found. */
const booked = (id: string, input: Json, free = true, studio = STUDIO) =>
  used(id, BOOK, input, {
    ...input,
    studio,
    timeZone: "America/Bogota",
    saved: false,
    free,
    ...(free
      ? { sendLink: "https://book.example.test/oauth/booking#a=1" }
      : {}),
  });
const wants = user("Book ipix studio on 8 January 2027, 10:00 to 16:00");

/** The call that reaches OpenBot, through the cost rule every answer goes through. */
async function answered(
  prompt: unknown[],
  tools: unknown = [{ name: "render_ui" }, { name: BOOK }],
): Promise<Call | "model" | "stopped"> {
  let asked = false;
  const model = withVerifiedCosts(
    withDraftForm({
      doStream: async () => {
        asked = true;
        return { stream: new ReadableStream({ start: (out) => out.close() }) };
      },
    }),
  );
  const { stream } = await model.doStream({ prompt, tools });
  for await (const part of stream)
    if (part.type === "tool-call")
      return { toolName: part.toolName, input: JSON.parse(part.input) };
  return asked ? "model" : "stopped";
}
async function bookingForm(prompt: unknown[]) {
  const call = await answered(prompt);
  if (typeof call === "string" || call.toolName !== "render_ui")
    throw new Error("no form was drawn");
  return call.input as Json & { operations: Operation[] };
}

test("a person changes the drafted booking in the chat, and it is drafted again", async () => {
  const first = [wants, ...booked("book_1", WANTED)];
  const form = await bookingForm(first);
  const view = open(form);
  const person = userEvent.setup({ document });
  const button = (name: string) =>
    view.getByRole("button", { name }) as HTMLButtonElement;

  await view.findByText(
    /^Draft\. Free on .*8 January 2027, 10:00 to 16:00 \(6 hours\)/,
  );
  expect(button("Check availability").disabled).toBe(true);
  expect(button("Review booking").disabled).toBe(false);

  const studio = view.getByLabelText("Studio");
  await person.clear(studio);
  await person.type(studio, "North");
  await person.clear(view.getByLabelText("From"));
  await person.type(view.getByLabelText("From"), "11:30");
  await act(() => person.click(button("Check availability")));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toBe(
    "Check studio booking 1:\nStudio: North\nDate: 2027-01-08\nFrom: 11:30\nTo: 16:00",
  );

  // A price needs its currency, and the link holds the old draft.
  await person.type(view.getByLabelText("Quoted price"), "50");
  await view.findByText("Choose a currency for the price.");
  expect(button("Check availability").disabled).toBe(true);
  expect(button("Review booking").disabled).toBe(true);

  const again = [...first, ...drew("ui_1", form), user(sent[0])];
  const changed = { ...WANTED, studio: "North", startTime: "11:30" };
  expect(await answered(again)).toEqual({ toolName: BOOK, input: changed });
  // The next form says it is taken, offers no link, and closes the one before.
  const next = await bookingForm([
    ...again,
    ...booked("book_2", changed, false),
  ]);
  expect(JSON.stringify(next.operations[0])).toContain("studio-booking-book_1");
  expect(JSON.stringify(next.operations[0])).toContain("Replaced by the form");
  cleanup();
  const taken = open(next);
  await taken.findByText(/^Not free on /);
  expect(taken.queryByRole("button", { name: "Review booking" })).toBeNull();
});

test("a price the person gives in the booking form passes the cost rule", async () => {
  const first = [wants, ...booked("book_1", WANTED)];
  const priced = {
    ...WANTED,
    price: 50,
    currency: "USD",
    priceValidUntil: "2027-01-05",
  };
  const message = user(
    "Check studio booking 1:\nStudio: ipix studio\nDate: 2027-01-08\nFrom: 10:00\nTo: 16:00\nPrice: 50 USD\nPrice holds until: 2027-01-05",
  );
  const sentPrice = [...first, message];
  expect(await answered(sentPrice)).toEqual({ toolName: BOOK, input: priced });
  const view = open(
    await bookingForm([...sentPrice, ...booked("book_2", priced)]),
  );
  await view.findByText(/^Draft\. Free on /);
  expect((view.getByLabelText("Quoted price") as HTMLInputElement).value).toBe(
    "50",
  );
  // One nobody gave is stopped, as everywhere.
  expect(
    await answered([...first, ...booked("book_2", { ...WANTED, price: 900 })]),
  ).toBe("stopped");
});

test("a studio name that fits several is chosen from a list, never for the person", async () => {
  const input = { ...WANTED, studio: "north" };
  const choices = ["North Loft", "North Hall"];
  const view = open(
    await bookingForm([
      wants,
      ...used("book_1", BOOK, input, { saved: false, choices }),
    ]),
  );
  await view.findByText(/^Which studio do you mean/);
  const button = view.getByRole("button", { name: "Check availability" });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(view.queryByRole("button", { name: "Review booking" })).toBeNull();
  // Once the Bot has listed the studios, a drafted one can be swapped for another.
  const listed = await bookingForm([
    wants,
    ...used("find_1", FIND, WANTED, {
      studios: [{ name: STUDIO }, { name: "North Loft" }],
    }),
    ...booked("book_1", WANTED),
  ]);
  expect(JSON.stringify(listed)).toContain('"label":"North Loft"');
});

test("the model answers whenever the booking form is not what is being asked about", async () => {
  const first = [wants, ...booked("book_1", WANTED)];
  const form = await bookingForm(first);
  const shown = [...first, ...drew("ui_1", form)];
  const head = "Check studio booking 1:\n";
  const whole = `${head}Studio: North\nDate: 2027-01-09\nFrom: 10:00\nTo: 16:00`;
  expect(await answered(shown)).toBe("model");
  expect(await answered([...shown, user("Make it Saturday")])).toBe("model");
  expect(await answered([...shown, user(`${head}Make it Saturday`)])).toBe(
    "model",
  );
  expect(await answered([...shown, user(`${whole}\nApprove it`)])).toBe(
    "model",
  );
  // Where interfaces are off, or the tool is not granted, nothing is called.
  expect(await answered(first, [{ name: BOOK }])).toBe("model");
  expect(await answered([...shown, user(whole)], [{ name: "render_ui" }])).toBe(
    "model",
  );
  const refused = structuredClone(first);
  (refused[2].content[0] as Json).output = {
    type: "text",
    value: "Your company has no studio with that name.",
  };
  expect(await answered(refused)).toBe("model");
});

test("only a change to the same booking replaces its form", async () => {
  const first = [wants, ...booked("book_1", WANTED)];
  const shown = [...first, ...drew("ui_1", await bookingForm(first))];
  const closes = async (prompt: unknown[]) =>
    (await bookingForm(prompt)).operations
      .filter((each) => JSON.stringify(each).includes("Replaced by the form"))
      .map((each) => each.updateComponents?.surfaceId);
  const asks = (text: string, input: Json, studio = STUDIO) => [
    ...shown,
    user(text),
    ...booked("book_2", input, true, studio),
  ];

  // Another day, or another studio, is a booking of its own.
  const saturday = { ...WANTED, date: "2027-01-09" };
  const other = asks("Also book it on Saturday", saturday);
  expect(await closes(other)).toEqual([]);
  expect(
    await closes(asks("Also North", { ...WANTED, studio: "North" }, "North")),
  ).toEqual([]);
  // The same studio on the same day is a change asked for in words.
  const later = { ...WANTED, startTime: "11:00" };
  const words = asks("Start at 11", later);
  expect(await closes(words)).toEqual(["studio-booking-book_1"]);

  // Two times asked for in one message are two bookings, so both forms stay.
  const evening = { ...WANTED, startTime: "18:00", endTime: "20:00" };
  expect(
    await closes([...first, ...booked("book_2", evening, true, STUDIO)]),
  ).toEqual([]);

  // Naming one of the studios a form listed answers that form.
  const input = { ...WANTED, studio: "north" };
  const listed = [
    wants,
    ...used("book_1", BOOK, input, { saved: false, choices: ["North Loft"] }),
  ];
  expect(
    await closes([
      ...listed,
      ...drew("ui_1", await bookingForm(listed)),
      user("North Loft"),
      ...booked("book_2", WANTED, true, "North Loft"),
    ]),
  ).toEqual(["studio-booking-book_1"]);

  // A form that was replaced is refused, and the model never sees it.
  const old = user(
    "Check studio booking 1:\nStudio: North\nDate: 2027-01-08\nFrom: 10:00\nTo: 16:00",
  );
  const redrawn = drew("ui_2", await bookingForm(words));
  expect(await answered([...words, ...redrawn, old])).toBe("stopped");

  // One of two open forms, sent, replaces itself alone, whatever it asks for.
  const pair = [...other, ...drew("ui_2", await bookingForm(other)), old];
  expect(
    await closes([...pair, ...booked("book_3", saturday, true, "North")]),
  ).toEqual(["studio-booking-book_1"]);
});

test("half an answer draws no form, and never breaks the reply", async () => {
  const whole = {
    ...WANTED,
    studio: STUDIO,
    timeZone: "America/Bogota",
    saved: false,
    free: true,
  };
  for (const broken of [
    { date: "2027-13-45" },
    { date: "2027-02-30" },
    { startTime: "24:00" },
    { endTime: "24:59" },
    { startTime: "16:00", endTime: "10:00" },
    { startTime: "10:00", endTime: "10:00" },
    { startTime: undefined },
    { timeZone: undefined },
    { free: "yes" },
    { studio: { name: STUDIO } },
    { choices: [] },
    { choices: [{ name: STUDIO }] },
  ])
    expect(
      await answered([
        wants,
        ...used("book_1", BOOK, WANTED, { ...whole, ...broken }),
      ]),
    ).toBe("model");
});

test("a shoot and a booking drafted in one step are both drawn", async () => {
  const shoot = await drafted("plan_1", ASKED);
  const booking = booked("book_1", WANTED);
  const together = [
    asked,
    ...[0, 1].map((at) => ({
      role: shoot[at].role,
      content: [...shoot[at].content, ...booking[at].content],
    })),
  ];
  const form = JSON.stringify(await bookingForm(together));
  expect(form).toContain("shoot-draft-plan_1");
  expect(form).toContain("studio-booking-book_1");
});

test("a studio chosen for another day leaves the list of the first day open", async () => {
  const input = { ...WANTED, studio: "north" };
  const listed = [
    wants,
    ...used("book_1", BOOK, input, { saved: false, choices: ["North Loft"] }),
  ];
  const shown = [...listed, ...drew("ui_1", await bookingForm(listed))];
  const saturday = { ...WANTED, studio: "North Loft", date: "2027-01-09" };
  const form = await bookingForm([
    ...shown,
    user("And North Loft on Saturday"),
    ...booked("book_2", saturday, true, "North Loft"),
  ]);
  expect(JSON.stringify(form)).not.toContain("Replaced by the form");
});

test("a studio name with a line break in it is drafted again unchanged", async () => {
  for (const studio of ["North\u{2028}Loft", "North\nLoft"]) {
    const first = [wants, ...booked("book_1", WANTED, true, studio)];
    const message = user(
      `Check studio booking 1:\nStudio: ${studio}\nDate: 2027-01-09\nFrom: 10:00\nTo: 16:00`,
    );
    expect(await answered([...first, message])).toEqual({
      toolName: BOOK,
      input: { ...WANTED, studio, date: "2027-01-09" },
    });
  }
});

test("a booking can end at midnight, and a currency is kept without a price", async () => {
  const first = [wants, ...booked("book_1", { ...WANTED, currency: "EUR" })];
  const view = open(await bookingForm(first));
  const person = userEvent.setup({ document });
  const to = await view.findByLabelText("To");
  await person.clear(to);
  await person.type(to, "00:00");
  await act(() =>
    person.click(view.getByRole("button", { name: "Check availability" })),
  );
  await waitFor(() => expect(sent).toHaveLength(1));
  const late = {
    ...WANTED,
    studio: STUDIO,
    endTime: "24:00",
    currency: "EUR",
  };
  const again = [...first, user(sent[0])];
  expect(await answered(again)).toEqual({ toolName: BOOK, input: late });
  cleanup();
  const next = open(await bookingForm([...again, ...booked("book_2", late)]));
  await next.findByText(/10:00 to 24:00 \(14 hours\)/);
  expect((next.getByLabelText("To") as HTMLInputElement).value).toBe("00:00");
});

test("a studio lent for nothing keeps its price of 0", async () => {
  const free = { ...WANTED, price: 0, currency: "USD" };
  const first = [user("Book it for 0 USD"), ...booked("book_1", free)];
  const view = open(await bookingForm(first));
  await view.findByText(/^Draft\. Free on /);
  const off = (name: string) =>
    (view.getByRole("button", { name }) as HTMLButtonElement).disabled;
  expect(off("Review booking")).toBe(false);
  // What is not a number is refused.
  const price = view.getByLabelText("Quoted price");
  const person = userEvent.setup({ document });
  await person.type(price, "45o");
  await view.findByText("Write the price as a number, like 450.");
  expect(off("Check availability")).toBe(true);
  expect(off("Review booking")).toBe(true);
  const message = user(
    "Check studio booking 1:\nStudio: ipix studio\nDate: 2027-01-09\nFrom: 10:00\nTo: 16:00\nPrice: 0 USD",
  );
  expect(await answered([...first, message])).toEqual({
    toolName: BOOK,
    input: { ...free, date: "2027-01-09" },
  });
});
