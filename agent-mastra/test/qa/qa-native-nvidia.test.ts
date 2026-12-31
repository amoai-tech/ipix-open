import { expect, test } from "bun:test";
import { Agent } from "@mastra/core/agent";
import { StreamErrorRetryProcessor } from "@mastra/core/processors";
import { createProductionPlanner } from "../../src/mastra/ipix/planner";

test("native NVIDIA router sends the registered model to the hosted endpoint", async () => {
  const original = globalThis.fetch;
  const oldKey = process.env.NVIDIA_API_KEY;
  const fixtureKey = "nvapi-" + "local-fixture";
  process.env.NVIDIA_API_KEY = fixtureKey;
  let calls = 0;
  let fail = false;
  let plannerRequest = false;
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      expect(request.url).toBe(
        "https://integrate.api.nvidia.com/v1/chat/completions",
      );
      expect(request.headers.get("authorization")).toBe(`Bearer ${fixtureKey}`);
      const body = await request.json();
      expect(body.model).toBe("nvidia/nemotron-3.5-lightning-30b-a3b");
      if (plannerRequest) {
        const tool = body.tools?.find(
          (entry: { function?: { name: string } }) =>
            entry.function?.name === "composeShootPlan",
        )?.function;
        expect(tool).toBeDefined();
        expect(tool.strict ?? false).toBe(false);
        expect(tool.parameters.required).toEqual(["channels"]);
        expect(tool.parameters.properties.budgetCeiling).toBeDefined();
        expect(tool.parameters.properties.productCategory).toBeDefined();
      }
      calls++;
      if (fail) return new Response("fixture outage", { status: 502 });
      if (body.stream) {
        const chunk = (delta: object, finish_reason: string | null = null) =>
          `data: ${JSON.stringify({ id: "fixture", object: "chat.completion.chunk", created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
        return new Response(
          chunk({ role: "assistant", content: "Synthetic " }) +
            chunk({ content: "shoot" }) +
            chunk({}, "stop") +
            "data: [DONE]\n\n",
          { headers: { "content-type": "text/event-stream" } },
        );
      }
      return Response.json({
        id: "fixture",
        object: "chat.completion",
        created: 1,
        model: body.model,
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "Synthetic shoot" },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
      });
    },
    { preconnect: original.preconnect },
  );
  try {
    const agent = new Agent({
      id: "nvidia-native-qa",
      name: "NVIDIA QA",
      instructions: "Synthetic fashion QA",
      model: "nvidia/nvidia/nemotron-3.5-lightning-30b-a3b",
      maxRetries: 0,
      errorProcessors: [new StreamErrorRetryProcessor({ maxRetries: 0 })],
    });
    const result = await agent.generate("Draft a fictional shoot", {
      maxSteps: 1,
    });
    expect(result.text).toBe("Synthetic shoot");
    expect(calls).toBe(1);
    const streamed = await agent.stream("Draft a fictional shoot", {
      maxSteps: 1,
    });
    const deltas: string[] = [];
    for await (const delta of streamed.textStream) deltas.push(delta);
    expect(deltas).toEqual(["Synthetic ", "shoot"]);
    expect(calls).toBe(2);
    fail = true;
    await expect(
      agent.generate("Synthetic outage", { maxSteps: 1 }),
    ).rejects.toThrow();
    expect(calls).toBe(3);
    fail = false;
    plannerRequest = true;
    const planner = createProductionPlanner(
      "nvidia/nvidia/nemotron-3.5-lightning-30b-a3b",
    );
    await planner.agent.generate("Draft a fictional shoot", { maxSteps: 1 });
    expect(calls).toBe(4);
  } finally {
    globalThis.fetch = original;
    if (oldKey === undefined) delete process.env.NVIDIA_API_KEY;
    else process.env.NVIDIA_API_KEY = oldKey;
  }
});
