import { expect, test } from "bun:test";
import { createOpenAI } from "@ai-sdk/openai";
import { Mastra } from "@mastra/core/mastra";
import { createHonoServer } from "@mastra/deployer/server";
import {
  createProductionPlanner,
  PLANNER_PATH,
  type PlannerGrant,
  plannerId,
} from "./planner";

// Deterministic eval, modelled on OpenBot's examples/business-intelligence harness: a scripted
// OpenAI-compatible model (no network, no keys) drives the real server and gate, and the checks read
// what the tool actually returned.
const maaji = (budgetCeiling: number) => ({
  channels: ["shopify", "instagram_feed"],
  shootType: "ecommerce_pdp",
  objective: "Launch a six-look fashion collection",
  productNames: ["Look 1", "Look 2", "Look 3", "Look 4", "Look 5", "Look 6"],
  crewCount: 3,
  studioType: "rental",
  shootDays: 1,
  currency: "USD",
  shootName: "Maaji",
  brief: "Six looks for Shopify and Instagram",
  budgetCeiling,
});

const grant = (calls: { n: number }): PlannerGrant => ({
  actor: "actor-1",
  organization: "org-1",
  resource: "res-1",
  thread: "thr-1",
  readers: {
    loadChannelSpecs: () => {
      calls.n++;
      return Promise.resolve(new Map());
    },
    loadTrustedShotReferences: () =>
      Promise.resolve([
        {
          id: "00000000-0000-4000-8000-000000000001",
          angle: "Front",
          description: "Full outfit",
          channelFit: ["shopify_pdp"],
        },
      ]),
  } as unknown as PlannerGrant["readers"],
});

function scriptedModel(args: unknown) {
  let turn = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      await req.json();
      turn++;
      const first = turn === 1;
      const delta = first
        ? {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: "call_1",
                type: "function",
                function: {
                  name: "composeShootPlan",
                  arguments: JSON.stringify(args),
                },
              },
            ],
          }
        : { role: "assistant", content: "Draft only" };
      const frames = [
        { delta, finish_reason: null },
        { delta: {}, finish_reason: first ? "tool_calls" : "stop" },
      ].map(
        (choice) =>
          `data: ${JSON.stringify({ id: "f", created: 1, model: "f", object: "chat.completion.chunk", choices: [{ index: 0, ...choice }] })}\n\n`,
      );
      return new Response(`${frames.join("")}data: [DONE]\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    },
  });
  return {
    model: createOpenAI({ baseURL: server.url.href, apiKey: "fixture" }).chat(
      "fixture",
    ),
    stop: () => server.stop(true),
    turns: () => turn,
  };
}

async function run(budgetCeiling: number) {
  const calls = { n: 0 };
  const script = scriptedModel(maaji(budgetCeiling));
  try {
    const planner = createProductionPlanner(script.model, () => grant(calls));
    const app = await createHonoServer(
      new Mastra({
        agents: { [plannerId]: planner.agent },
        server: { middleware: [planner.gate] },
      }),
      { tools: {}, browserStream: false },
    );
    const res = await app.request(`${PLANNER_PATH}/stream`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ id: "m1", role: "user", content: "Plan six looks" }],
        memory: { thread: "thr-1", resource: "res-1" },
        runId: "run-1",
      }),
    });
    const text = await res.text();
    const results = text
      .split("\n")
      .filter((l) => l.startsWith("data: {"))
      .map((l) => JSON.parse(l.slice(6)))
      .filter((e) => e.type === "tool-result");
    return {
      status: res.status,
      results,
      reads: calls.n,
      turns: script.turns(),
    };
  } finally {
    await script.stop();
  }
}

test("Maaji six looks: one tool result, figures from the tool, ceiling revision changes only the verdict", async () => {
  const at5000 = await run(5000);
  const at3500 = await run(3500);
  for (const r of [at5000, at3500]) {
    expect(r.status).toBe(200);
    expect(r.results).toHaveLength(1);
    expect(r.turns).toBe(2);
  }
  const plan5000 = at5000.results[0].payload.result;
  const plan3500 = at3500.results[0].payload.result;
  expect(plan5000.budgetResult.currency).toBe("USD");
  expect(plan5000.budgetResult.total).toBe(4590);
  expect(plan3500.budgetResult.total).toBe(4590);
  const parts = ["crew", "studio", "equipment", "post"] as const;
  const sum = (p: typeof plan5000.budgetResult) =>
    parts.reduce((s, k) => s + (p[k] ?? 0), 0);
  expect(sum(plan5000.budgetResult)).toBe(plan5000.budgetResult.total);
  expect(plan5000.missingInputs.join(" | ")).not.toContain("above ceiling");
  expect(plan3500.missingInputs).toContain(
    "Revise estimate above ceiling of 3500 USD",
  );
  expect(plan3500.status).toBe("needs_input");
});
