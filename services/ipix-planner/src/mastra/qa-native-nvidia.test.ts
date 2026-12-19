import { expect, test } from "bun:test";
import { Agent } from "@mastra/core/agent";

test("native NVIDIA router sends the registered model to the hosted endpoint", async () => {
  const original = globalThis.fetch;
  const oldKey = process.env.NVIDIA_API_KEY;
  const fixtureKey = "nvapi-" + "local-fixture";
  process.env.NVIDIA_API_KEY = fixtureKey;
  let calls = 0;
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      expect(request.url).toBe(
        "https://integrate.api.nvidia.com/v1/chat/completions",
      );
      expect(request.headers.get("authorization")).toBe(`Bearer ${fixtureKey}`);
      const body = await request.json();
      expect(body.model).toBe("nvidia/nemotron-3.5-lightning-30b-a3b");
      calls++;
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
    });
    const result = await agent.generate("Draft a fictional shoot", {
      maxSteps: 1,
    });
    expect(result.text).toBe("Synthetic shoot");
    expect(calls).toBe(1);
  } finally {
    globalThis.fetch = original;
    if (oldKey === undefined) delete process.env.NVIDIA_API_KEY;
    else process.env.NVIDIA_API_KEY = oldKey;
  }
});
