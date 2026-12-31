import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { InlineApproval } from "@/components/approvals/inline-approval";
import { WaitingForYou } from "@/components/approvals/waiting";
import { queryClient } from "@/query-client";
import { approvalDecisionPath, approvalInboxResponse } from "./approvals-api";
import { answerBotsList } from "./bots-api";
import { settleReactWork } from "./settle-react-work";

/*
 * IPI-1556, upstream CopilotKit/OpenBot#4410: an approval dropped the proposed value when it shared a
 * label with the item's current value, so a person allowed a change they could not see. Both places
 * that show one are held to it: the card in the conversation, and the row on the Bot's page.
 */

const realFetch = globalThis.fetch;
type Values = Record<string, unknown>;
let requests: ReturnType<typeof request>[] = [];
let decided: { path: string; decision: string }[] = [];
/** Lets the server answer the decisions it was sent. */
let saved = () => {};

/** A change to one shoot, as the inbox holds it: `item` is the shoot now, `args` what would be sent. */
function request(id: string, call: string, item: Values, args: Values) {
  return {
    id,
    status: "pending",
    createdAt: "2026-12-31T09:00:00Z",
    action: {
      actorId: "me",
      botId: "assistant",
      toolRef: "shoot-desk/update_shoot",
      effect: "write",
      scope: "shoot-desk",
      threadId: "thread",
      runId: `run-${id}`,
      toolCallId: call,
      actionDigest: `digest-${id}`,
      args,
      target: {
        serverId: "shoot-desk",
        toolName: "update_shoot",
        effect: "write",
        item,
      },
      policy: { behaviour: "ask", source: "safety", reason: "Asks first." },
    },
  };
}

beforeAll(() => {
  GlobalRegistrator.register({ url: "http://localhost/" });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const path = new URL(url, "http://localhost").pathname;
    const waiting = requests.find(
      ({ id }) => path === approvalDecisionPath(id),
    );
    if (waiting) {
      const sent =
        input instanceof Request ? await input.text() : String(init?.body);
      const { decision } = JSON.parse(sent) as { decision: string };
      decided.push({ path, decision });
      await new Promise<void>((resolve) => {
        saved = resolve;
      });
      const answer = {
        ...waiting,
        status: decision === "deny" ? "denied" : "approved",
        decision,
        decidedAt: "2026-12-31T09:01:00Z",
      };
      requests = requests.map((one) => (one === waiting ? answer : one));
      return Response.json(answer);
    }
    return (
      approvalInboxResponse(path, { requests }) ??
      answerBotsList(input, init, {
        visible: [{ id: "assistant", name: "General Assistant" }],
      }) ??
      Response.json({ error: "not served" }, { status: 404 })
    );
  }) as typeof fetch;
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  requests = [];
  decided = [];
});

afterAll(async () => {
  await settleReactWork();
  globalThis.fetch = realFetch;
  GlobalRegistrator.unregister();
});

const draw = (node: ReactNode) =>
  render(
    <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>,
  );
/** The page, read from its body: happy-dom is registered after the imports. */
const page = () => within(document.body);
const card = () =>
  page().findByRole("region", { name: "Waiting for your approval" });
/** Choose an answer and press its button, then again while the first answer is on its way. */
async function answer(choice: "Allow once" | "Deny") {
  const shown = within(await card());
  fireEvent.click(shown.getByRole("radio", { name: choice }));
  const press = shown.getByRole<HTMLButtonElement>("button", { name: choice });
  fireEvent.click(press);
  await waitFor(() => expect(press.disabled).toBe(true));
  fireEvent.click(press);
  saved();
  await waitFor(() =>
    expect(requests.map(({ status }) => status)).not.toContain("pending"),
  );
  await settleReactWork();
}
/** Each row as "label: value", so a value under the wrong label fails. */
const rows = (within_: HTMLElement) =>
  within(within_)
    .getAllByRole("definition")
    .map(
      (row) => `${row.previousElementSibling?.textContent}: ${row.textContent}`,
    );

const now = {
  name: "Spring lookbook",
  budget: "$2,000",
  studio: "Studio A",
  shots: 12,
  insured: true,
  start: { dateTime: "2027-01-05T09:00", timeZone: "America/Toronto" },
};
const next = {
  name: "Winter lookbook",
  budget: "$5,000",
  studio: "Studio A",
  shots: 0,
  insured: false,
  start: { dateTime: "2027-01-05T09:00", timeZone: "Europe/London" },
  notes: "Bring the coats",
};
const said = [
  "Name (current): Spring lookbook",
  "Name (requested): Winter lookbook",
  "Budget (current): $2,000",
  "Budget (requested): $5,000",
  "Studio: Studio A",
  "Shots (current): 12",
  "Shots (requested): 0",
  "Insured (current): Yes",
  "Insured (requested): No",
  "Start (current): Date time: 2027-01-05T09:00\nTime zone: America/Toronto",
  "Start (requested): Date time: 2027-01-05T09:00\nTime zone: Europe/London",
  "Notes: Bring the coats",
].sort();

test("the card in the conversation shows a changed value as it is and as it would be", async () => {
  requests = [request("one", "call", now, next)];
  draw(<InlineApproval fallback={null} toolCallId="call" />);
  expect(rows(await card()).sort()).toEqual(said);
});

test("the row on the Bot's page shows the same", async () => {
  requests = [request("one", "call", now, next)];
  const view = draw(<WaitingForYou agentId="assistant" />);
  await view.findAllByRole("definition");
  expect(rows(view.container).sort()).toEqual(said);
});

test("two arguments under one label are both shown, and one said twice is shown once", async () => {
  requests = [
    request(
      "one",
      "call",
      {},
      { file_id: "A", fileId: "B", bot_id: "C", botId: "C" },
    ),
  ];
  draw(<InlineApproval fallback={null} toolCallId="call" />);
  expect(rows(await card())).toEqual(["File ID: A", "File ID: B", "Bot ID: C"]);
});

test("a revised request replaces the values, and Deny answers that request alone, once", async () => {
  requests = [request("first", "call", now, next)];
  draw(<InlineApproval fallback={null} toolCallId="call" />);
  await card();
  requests = [request("second", "call", now, { ...next, budget: "$7,500" })];
  await act(async () => {
    await queryClient.invalidateQueries();
  });
  await waitFor(async () =>
    expect(rows(await card())).toContain("Budget (requested): $7,500"),
  );
  expect(rows(await card())).not.toContain("Budget (requested): $5,000");
  await answer("Deny");
  expect(decided).toEqual([
    { path: approvalDecisionPath("second"), decision: "deny" },
  ]);
});

test("Allow once pressed twice is one answer, for the request that was shown", async () => {
  requests = [request("one", "call", now, next)];
  draw(<InlineApproval fallback={null} toolCallId="call" />);
  await card();
  await answer("Allow once");
  expect(decided).toEqual([
    { path: approvalDecisionPath("one"), decision: "allow_once" },
  ]);
});

const clearCurrent = {
  studio: "Studio A",
  location: "Medellin",
  tags: ["summer"],
  budget: "$500",
  notes: "Bring coats",
};
const clearNext = {
  studio: "",
  location: null,
  tags: [],
  cc: null,
  bcc: "",
  recipients: [],
  optional: "  \t",
  notes: "  ",
};
const clearRows = [
  "Studio (current): Studio A",
  "Studio (requested): (none)",
  "Location (current): Medellin",
  "Location (requested): (none)",
  "Tags (current): summer",
  "Tags (requested): (none)",
  "Budget: $500",
  "Notes (current): Bring coats",
  "Notes (requested): (none)",
].sort();

test("conversation shows explicit empty values but not omitted changes", async () => {
  requests = [request("one", "call", clearCurrent, clearNext)];
  draw(<InlineApproval fallback={null} toolCallId="call" />);
  expect(rows(await card()).sort()).toEqual(clearRows);
});

test("waiting approvals show explicit empty values but not omitted changes", async () => {
  requests = [request("one", "call", clearCurrent, clearNext)];
  const view = draw(<WaitingForYou agentId="assistant" />);
  await view.findAllByRole("definition");
  expect(rows(view.container).sort()).toEqual(clearRows);
});

for (const surface of ["conversation", "waiting"] as const) {
  test(`${surface} distinguishes repeated labels with overlapping values`, async () => {
    requests = [
      request("one", "call", { file_id: "A" }, { file_id: "A", fileId: "B" }),
    ];
    const view =
      surface === "conversation"
        ? draw(<InlineApproval fallback={null} toolCallId="call" />)
        : draw(<WaitingForYou agentId="assistant" />);
    if (surface === "waiting") await view.findAllByRole("definition");
    const target = surface === "conversation" ? await card() : view.container;
    expect(rows(target).sort()).toEqual(
      [
        "File ID (current): A",
        "File ID (requested): A",
        "File ID (requested): B",
      ].sort(),
    );
  });
}

const surfaces = ["conversation", "waiting"] as const;
/** The approval as one of its two places draws it, once its details are there. */
async function shownOn(
  surface: (typeof surfaces)[number],
  item: Values,
  args: Values,
) {
  requests = [request("one", "call", item, args)];
  if (surface === "conversation") {
    draw(<InlineApproval fallback={null} toolCallId="call" />);
    return card();
  }
  const view = draw(<WaitingForYou agentId="assistant" />);
  await view.findAllByRole("definition");
  return view.container;
}

for (const surface of surfaces)
  test(`${surface} shows a change to the person's own default, and to a value with no words`, async () => {
    const shown = await shownOn(
      surface,
      { calendar_id: "work", owner_id: "u2", extra: { note: "Paris" } },
      { calendar_id: "primary", owner_id: "me", extra: {}, user_id: "me" },
    );
    expect(rows(shown).sort()).toEqual(
      [
        "Calendar ID (current): work",
        "Calendar ID (requested): primary",
        "Owner ID (current): u2",
        "Owner ID (requested): me",
        "Extra (current): Note: Paris",
        "Extra (requested): (none)",
      ].sort(),
    );
  });

for (const surface of surfaces)
  test(`${surface} shows a value the server cut as "…", not as "(none)"`, async () => {
    // "…" is what the server puts in place of a value too deep for a card.
    const shown = await shownOn(surface, { plan: "Paris" }, { plan: "…" });
    expect(rows(shown)).toEqual([
      "Plan (current): Paris",
      "Plan (requested): …",
    ]);
  });

/** Each text the card in the conversation quotes, by the name a screen reader hears. */
const texts = (shown: HTMLElement) =>
  within(shown)
    .getAllByRole("blockquote")
    .map(
      (quote) => `${quote.getAttribute("aria-label")}: ${quote.textContent}`,
    );

for (const [what, body, requested] of [
  ["rewritten", "Meet at 10", "Meet at 10"],
  ["cleared", "", "(none)"],
] as const) {
  test(`conversation shows text as it is and as requested when it is ${what}`, async () => {
    const shown = await shownOn(
      "conversation",
      { body: "Meet at 9" },
      { body },
    );
    expect(texts(shown)).toEqual([
      "Body (current): Meet at 9",
      `Body (requested): ${requested}`,
    ]);
  });
  test(`waiting shows text as it is and as requested when it is ${what}`, async () => {
    const shown = await shownOn("waiting", { body: "Meet at 9" }, { body });
    expect(rows(shown)).toEqual([
      "Body (current): Meet at 9",
      `Body (requested): ${requested}`,
    ]);
  });
}

test("conversation says so when a replaced text is only markup", async () => {
  expect(
    texts(
      await shownOn("conversation", { body: "Meet at 9" }, { body: "<p></p>" }),
    ),
  ).toEqual(["Body (current): Meet at 9", "Body (requested): (no text)"]);
});

for (const surface of ["conversation", "waiting"] as const)
  for (const [what, markup] of [
    ["link", (host: string) => `<a href="https://${host}.example">Pay</a>`],
    ["picture", (host: string) => `<img src="https://${host}.example/1.png">`],
  ] as const)
    test(`${surface} shows a ${what} that changed under the same words`, async () => {
      const body = markup("b");
      const shown = await shownOn(surface, { body: markup("a") }, { body });
      expect(rows(shown)).toEqual([
        `Body (current): ${markup("a")}`,
        `Body (requested): ${body}`,
      ]);
    });

for (const surface of surfaces)
  for (const [what, before, after] of [
    [
      "a link and its words",
      '<a href="https://a.example">Pay</a>',
      '<a href="https://b.example">Pay now</a>',
    ],
    ["a Markdown link", "[Pay](https://a.example)", "[Pay](https://b.example)"],
    ["only the markup", "<p>Meet at 9</p>", "<b>Meet at 9</b>"],
  ] as const)
    test(`${surface} shows a change to ${what} in a text`, async () => {
      const shown = await shownOn(surface, { body: before }, { body: after });
      expect(rows(shown)).toEqual([
        `Body (current): ${before}`,
        `Body (requested): ${after}`,
      ]);
    });

test("conversation keeps a preview for a request with no text, and only the text sent when nothing differs", async () => {
  const item = { subject: "Fitting", body: "Meet at 9" };
  expect(
    texts(await shownOn("conversation", item, { draft_id: "r-1" })),
  ).toEqual(["Preview: Meet at 9"]);
  cleanup();
  queryClient.clear();
  expect(
    texts(await shownOn("conversation", item, { body: "Meet at 9" })),
  ).toEqual(["What it would send: Meet at 9"]);
});
