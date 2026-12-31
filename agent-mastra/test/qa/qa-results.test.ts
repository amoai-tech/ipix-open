import { expect, test } from "bun:test";
import { composeShootPlan } from "../../src/mastra/ipix/compose-shoot-plan";
import {
  finalDraftText,
  verifyDraftResult,
  verifyMissingDraft,
} from "./qa-results";

const plan = await composeShootPlan(
  { channels: ["shopify"], shootName: "Solara Swim" },
  {
    loadChannelSpecs: () => Promise.resolve(new Map()),
    loadTrustedShotReferences: () => Promise.resolve([]),
  },
);
const events = [
  {
    type: "TOOL_CALL_START",
    toolCallId: "fixture",
    toolCallName: "composeShootPlan",
  },
  {
    type: "TOOL_CALL_RESULT",
    toolCallId: "fixture",
    content: JSON.stringify(plan),
  },
];
const message = {
  role: "tool",
  tool_call_id: "fixture",
  content: JSON.stringify(plan),
};

test("complete structured result matches across transports", () => {
  expect(verifyDraftResult(events, [[message]])).toEqual(plan);
});
test("matching status cannot conceal fabricated budget", () => {
  const altered = {
    ...plan,
    budgetResult: { ...plan.budgetResult, total: 4500 },
  };
  expect(() =>
    verifyDraftResult(events, [
      [{ ...message, content: JSON.stringify(altered) }],
    ]),
  ).toThrow("Structured draft mismatch");
});
test("wrong tool identity and duplicate results are rejected", () => {
  expect(() =>
    verifyDraftResult(events, [[{ ...message, tool_call_id: "wrong" }]]),
  ).toThrow("Structured draft continuation missing");
  expect(() => verifyDraftResult(events, [[message, message]])).toThrow(
    "Duplicate structured draft continuations",
  );
  expect(() => verifyDraftResult([...events, events[1]], [[message]])).toThrow(
    "Duplicate valid structured drafts",
  );
  expect(() =>
    verifyDraftResult(
      [...events, { ...events[1], content: "{}" }],
      [[message]],
    ),
  ).toThrow("Duplicate structured draft results");
  expect(
    verifyDraftResult(
      [
        ...events,
        {
          type: "TOOL_CALL_RESULT",
          toolCallId: "failed-call",
          content: "{}",
        },
      ],
      [[message]],
    ),
  ).toEqual(plan);
  expect(verifyDraftResult(events, [[message], [message]])).toEqual(plan);
});
test("missing-input summary cannot invent budget or products", () => {
  const summary = { status: "needs_input", budgetTotal: null, productRefs: [] };
  expect(() => {
    verifyMissingDraft(plan, JSON.stringify(summary));
  }).not.toThrow();
  expect(() => {
    verifyMissingDraft(plan, JSON.stringify({ ...summary, budgetTotal: 4500 }));
  }).toThrow("Final draft summary mismatch");
  expect(() => {
    verifyMissingDraft(
      plan,
      JSON.stringify({ ...summary, productRefs: ["invented"] }),
    );
  }).toThrow("Final draft summary mismatch");
});

test("complete budget is calculated and preserved across both transports", async () => {
  const complete = await composeShootPlan(
    {
      channels: ["shopify"],
      shootType: "ecommerce_pdp",
      shootName: "Summer denim",
      objective: "Launch a fashion collection",
      crewCount: 3,
      studioType: "rental",
      shootDays: 1,
      currency: "EUR",
      mediaType: "photo",
      location: "Studio A",
      lighting: "Softboxes",
      setBackground: "White",
      talent: "One model",
      crew: "Photographer and stylist",
      studio: "Rental studio",
      equipment: "Camera kit",
      scheduleStartDate: "2027-01-10",
      scheduleEndDate: "2027-01-10",
      rates: {
        crewDayRate: 100,
        studioDayRate: 200,
        equipmentDayRate: 10,
        postPerAsset: 5,
      },
      budgetCeiling: 1000,
    },
    {
      loadChannelSpecs: () => Promise.resolve(new Map()),
      loadTrustedShotReferences: () =>
        Promise.resolve([
          {
            id: "00000000-0000-4000-8000-000000000001",
            angle: "Front",
            description: "Full outfit",
            channelFit: ["shopify_pdp"],
          },
        ]),
    },
  );
  expect(complete.status).toBe("complete");
  expect(complete.budgetResult.total).toBe(590);
  expect(complete.budgetResult.currency).toBe("EUR");
  const content = JSON.stringify(complete);
  expect(
    verifyDraftResult(
      [events[0], { ...events[1], content }],
      [[{ ...message, content }]],
    ),
  ).toEqual(complete);
});

test("final summary ignores pre-tool text but rejects extra final claims", () => {
  const summary = JSON.stringify({
    status: "needs_input",
    budgetTotal: null,
    productRefs: [],
  });
  const fenced = `\`\`\`json\n${summary}\n\`\`\``;
  const final = finalDraftText([
    { type: "TEXT_MESSAGE_CONTENT", delta: "Preparing draft" },
    ...events,
    { type: "TEXT_MESSAGE_CONTENT", delta: fenced },
  ]);
  expect(() => {
    verifyMissingDraft(plan, final);
  }).not.toThrow();
  expect(() => {
    verifyMissingDraft(plan, `${final} invented budget`);
  }).toThrow("Final draft summary mismatch");
});
