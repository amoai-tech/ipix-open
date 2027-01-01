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
/** Resolves once the mocked decision request is waiting for the test to let it finish. */
let waiting = Promise.resolve();
let markWaiting = () => {};
const resetWaiting = () => {
  waiting = new Promise<void>((resolve) => {
    markWaiting = resolve;
  });
};

/** A change to one shoot, as the inbox holds it: `item` is the shoot now, `args` what would be sent. */
function request(
  id: string,
  call: string,
  item: Values,
  args: Values,
  toolRef = "shoot-desk/update_shoot",
) {
  const [serverId, ...tool] = toolRef.split("/");
  return {
    id,
    status: "pending",
    createdAt: "2026-12-31T09:00:00Z",
    action: {
      actorId: "me",
      botId: "assistant",
      toolRef,
      effect: "write",
      scope: serverId,
      threadId: "thread",
      runId: `run-${id}`,
      toolCallId: call,
      actionDigest: `digest-${id}`,
      args,
      target: {
        serverId,
        toolName: tool.join("/"),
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
    const pendingRequest = requests.find(
      ({ id }) => path === approvalDecisionPath(id),
    );
    if (pendingRequest) {
      const sent =
        input instanceof Request ? await input.text() : String(init?.body);
      const { decision } = JSON.parse(sent) as { decision: string };
      decided.push({ path, decision });
      await new Promise<void>((resolve) => {
        saved = resolve;
        markWaiting();
      });
      const answer = {
        ...pendingRequest,
        status: decision === "deny" ? "denied" : "approved",
        decision,
        decidedAt: "2026-12-31T09:01:00Z",
      };
      requests = requests.map((one) => (one === pendingRequest ? answer : one));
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
  resetWaiting();
  const shown = within(await card());
  fireEvent.click(shown.getByRole("radio", { name: choice }));
  const press = shown.getByRole<HTMLButtonElement>("button", { name: choice });
  fireEvent.click(press);
  await waitFor(() => expect(press.disabled).toBe(true));
  await waiting;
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
  toolRef = "shoot-desk/update_shoot",
) {
  requests = [request("one", "call", item, args, toolRef)];
  if (surface === "conversation") {
    draw(<InlineApproval fallback={null} toolCallId="call" />);
    return card();
  }
  const view = draw(<WaitingForYou agentId="assistant" />);
  await view.findAllByRole("definition");
  return view.container;
}

for (const surface of surfaces)
  test(`${surface} does not show a reply as replacing the message it answers`, async () => {
    const shown = await shownOn(
      surface,
      { text: "<p>Original message</p>" },
      { thread_id: "thread-1", body: "Thanks" },
      "composio-slack/SLACK_SEND_MESSAGE",
    );
    expect(
      rows(shown).filter((row) =>
        /^(Text|Body) \((current|requested)\):/.test(row),
      ),
    ).toEqual([]);
    if (surface === "conversation")
      expect(texts(shown)).toEqual(["What it would send: Thanks"]);
    else
      expect(rows(shown).sort()).toEqual(
        ["Body: Thanks", "Thread ID: thread-1"].sort(),
      );
  });

for (const surface of surfaces)
  test(`${surface} does not show a same-name reply as replacing the message it answers`, async () => {
    const shown = await shownOn(
      surface,
      { text: "Original message" },
      { channel: "#studio", text: "Thanks" },
      "composio-slack/SLACK_SEND_MESSAGE",
    );
    expect(
      rows(shown).filter((row) => /^Text \((current|requested)\):/.test(row)),
    ).toEqual([]);
    if (surface === "conversation")
      expect(texts(shown)).toEqual(["What it would send: Thanks"]);
    else
      expect(rows(shown).sort()).toEqual(
        ["Channel: #studio", "Text: Thanks"].sort(),
      );
  });

const replacementTools = [
  "composio-gmail/GMAIL_DRAFTS_MODIFY",
  "composio-gmail/updateDraft",
  "composio-acme/ACME_SYNC",
] as const;
for (const surface of surfaces)
  for (const toolRef of replacementTools)
    test(`${surface} shows old and new for a replacing action named ${toolRef}`, async () => {
      const shown = await shownOn(
        surface,
        { text: "Original" },
        { body: "Updated" },
        toolRef,
      );
      expect(rows(shown).sort()).toEqual([
        "Body (requested): Updated",
        "Text (current): Original",
      ]);
    });

for (const surface of surfaces)
  test(`${surface} shows changed text even when its value matches another current field`, async () => {
    const shown = await shownOn(
      surface,
      { text: "Old", comment: "Same" },
      { body: "Same" },
    );
    expect(rows(shown)).toEqual(
      expect.arrayContaining(["Text (current): Old", "Body (requested): Same"]),
    );
  });

for (const surface of surfaces)
  test(`${surface} omits an unrelated text field the request does not carry`, async () => {
    const shown = await shownOn(
      surface,
      { body: "Meet at 9", html: "<p>Old body</p>" },
      { body: "Meet at 10" },
    );
    expect(rows(shown).sort()).toEqual([
      "Body (current): Meet at 9",
      "Body (requested): Meet at 10",
    ]);
  });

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
  test(`${surface} keeps a current default value that would be replaced`, async () => {
    const shown = await shownOn(
      surface,
      { calendar_id: "primary", owner_id: "me", extra: { note: "Paris" } },
      { calendar_id: "work", owner_id: "u2", extra: {}, user_id: "me" },
    );
    expect(rows(shown).sort()).toEqual(
      [
        "Calendar ID (current): primary",
        "Calendar ID (requested): work",
        "Owner ID (current): me",
        "Owner ID (requested): u2",
        "Extra (current): Note: Paris",
        "Extra (requested): (none)",
      ].sort(),
    );
  });

for (const surface of surfaces)
  test(`${surface} shows changed non-text values the same way for a sending action`, async () => {
    const shown = await shownOn(
      surface,
      { subject: "Old" },
      { draft_id: "r-1", subject: "New" },
      "composio-gmail/GMAIL_SEND_DRAFT",
    );
    expect(rows(shown).sort()).toEqual(
      [
        "Draft ID: r-1",
        "Subject (current): Old",
        "Subject (requested): New",
      ].sort(),
    );
  });

for (const surface of surfaces)
  test(`${surface} does not call the same text under another name a change`, async () => {
    const shown = await shownOn(
      surface,
      { text: "Meet at 9" },
      { body: "Meet at 9" },
    );
    if (surface === "conversation")
      expect(texts(shown)).toEqual(["What it would send: Meet at 9"]);
    else
      expect(
        rows(shown).filter((row) => /\(current\)|\(requested\)/.test(row)),
      ).toEqual([]);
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

/*
 * A text the request would replace is shown exactly as it is and as asked for, on both surfaces. Drawn
 * as words, each of these looked unchanged, empty, or lost the address it leads to.
 */
for (const surface of surfaces)
  for (const [what, before, after, requested = after] of [
    ["rewritten", "Meet at 9", "Meet at 10"],
    ["cleared", "Meet at 9", "", "(none)"],
    ["cut by the server", "Meet at 9", "…"],
    ["left with only markup", "Meet at 9", "<p></p>"],
    ["marked up another way", "<p>Meet at 9</p>", "<b>Meet at 9</b>"],
    [
      "given another picture",
      '<img src="https://a.example/1.png">',
      '<img src="https://b.example/1.png">',
    ],
    [
      "given another link behind the same words",
      '<a href="https://a.example">Pay</a>',
      '<a href="https://b.example">Pay</a>',
    ],
    [
      "given another link and other words",
      '<a href="https://a.example">Pay</a>',
      '<a href="https://b.example">Pay now</a>',
    ],
    [
      "given another Markdown link",
      "[Pay](https://a.example)",
      "[Pay](https://b.example)",
    ],
    [
      "given another address and other words",
      "Pay <https://a.example>",
      "Pay now <https://b.example>",
    ],
    [
      "given another Slack link and other words",
      "<https://a.example|Pay>",
      "<https://b.example|Pay now>",
    ],
  ] as const)
    test(`${surface} shows both texts exactly when one is ${what}`, async () => {
      const shown = await shownOn(surface, { body: before }, { body: after });
      expect(rows(shown)).toEqual([
        `Body (current): ${before}`,
        `Body (requested): ${requested}`,
      ]);
      // Said once: never the words again below, or the old text as a preview of what is sent.
      expect(within(shown).queryAllByRole("blockquote")).toEqual([]);
    });

// The server describes a Gmail draft's words as `text`; the app's own action takes them as `body`.
for (const surface of surfaces)
  for (const [what, body, requested] of [
    ["rewritten", "Meet at 10", "Meet at 10"],
    ["cleared", "", "(none)"],
    ["cut by the server", "…", "…"],
  ] as const)
    test(`${surface} shows both texts when one is ${what} under another name`, async () => {
      const item = { subject: "Fitting", text: "Meet at 9" };
      const shown = await shownOn(surface, item, { draft_id: "r-1", body });
      expect(rows(shown).sort()).toEqual(
        [
          "Subject: Fitting",
          "Draft ID: r-1",
          "Text (current): Meet at 9",
          `Body (requested): ${requested}`,
        ].sort(),
      );
      expect(within(shown).queryAllByRole("blockquote")).toEqual([]);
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
