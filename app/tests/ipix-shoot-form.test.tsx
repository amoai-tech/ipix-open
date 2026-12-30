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
const { draftFormCall } = await load("draft-form.ts");

/**
 * The shoot plan form a producer edits in the chat (IPI-1508), through OpenBot's real components:
 * the planner's answer is drawn, a person changes it and sends it, and what reaches the planner is
 * the same request with only their changes.
 */
beforeAll(() => GlobalRegistrator.register());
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

test("a producer changes the drafted plan in the chat, and only their changes reach the planner", async () => {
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
  const message = sent[0];
  // What the person sees they said: words, and only what changed.
  expect(message).toBe(
    [
      "Update draft 1:",
      "Location: Medellín → Cartagena",
      "Creative direction → Moody.",
      "At night.",
      "Number of images: 40 → 24",
      "Crew size: empty → 4",
      "Channels: remove TikTok (video)",
      "Channels: add Pinterest",
    ].join("\n"),
  );

  const conversation = [...first, ...drew("ui_1", form)];
  const next = step([...conversation, user(message)]);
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
    user(message),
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

  // The first form was for draft 1: sent now, it would undo draft 2, so the model is asked.
  expect(step([...second, user(message)])).toBeUndefined();
});

test("a choice and an emptied field are sent as the planner knows them", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const message =
    "Update draft 1:\nTalent: 2 models → empty\nStudio type: empty → Rental";
  const { talent: _, ...rest } = ASKED;
  expect(step([...first, user(message)])?.input).toEqual({
    ...rest,
    studioType: "rental",
  });
});

test("the model answers whenever the form is not what is being asked about", async () => {
  const first = [asked, ...(await drafted("plan_1", ASKED))];
  const form = formFor(first);
  // Once drawn, the model says the rest.
  expect(step([...first, ...drew("ui_1", form)])).toBeUndefined();
  expect(step([...first, user("Make it cheaper")])).toBeUndefined();
  expect(
    step([...first, user("Update draft 1:\nMake it cheaper")]),
  ).toBeUndefined();
  // Where interfaces are off, or the planner is not granted, nothing is called.
  expect(step(first, [{ name: DRAFT }])).toBeUndefined();
  expect(
    step(
      [...first, user("Update draft 1:\nLocation: Medellín → Cali")],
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
