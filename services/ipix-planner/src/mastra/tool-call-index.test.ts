import { expect, test } from "bun:test";
import {
  normalizeChatCompletionChunk,
  withDefaultToolCallIndexes,
} from "./tool-call-index";

const chunk = {
  id: "fixture",
  object: "chat.completion.chunk",
  created: 1,
  model: "compatible",
  choices: [
    {
      index: 0,
      delta: {
        tool_calls: [
          {
            id: "call_1",
            type: "function",
            function: { name: "composeShootPlan", arguments: "{}" },
          },
        ],
      },
      finish_reason: null,
    },
  ],
};

test("fills a missing tool-call index without changing a chunk that has one", () => {
  const normalized = normalizeChatCompletionChunk(chunk) as {
    choices: Array<{
      delta: { tool_calls: Array<{ index?: number }> };
    }>;
  };
  expect(normalized.choices[0].delta.tool_calls[0].index).toBe(0);
  const indexed = {
    ...chunk,
    choices: [
      {
        ...chunk.choices[0],
        delta: {
          tool_calls: [
            {
              index: 0,
              ...chunk.choices[0].delta.tool_calls[0],
            },
          ],
        },
      },
    ],
  };
  expect(normalizeChatCompletionChunk(indexed)).toBe(indexed);
});

test("repairs a streamed tool-call chunk split across reads", async () => {
  const sse = `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
  const bytes = new TextEncoder().encode(sse);
  const inner = Object.assign(
    async () => {
      let offset = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (offset >= bytes.length) {
            controller.close();
            return;
          }
          const end = Math.min(offset + 7, bytes.length);
          controller.enqueue(bytes.slice(offset, end));
          offset = end;
        },
      });
      return new Response(body, {
        headers: { "content-type": "text/event-stream" },
      });
    },
    { preconnect: fetch.preconnect },
  );
  const response = await withDefaultToolCallIndexes(
    inner as unknown as typeof fetch,
  )("http://fixture/v1/chat/completions", {});
  const lines = (await response.text())
    .split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]");
  const repaired = JSON.parse(lines[0].slice("data: ".length));
  expect(repaired.choices[0].delta.tool_calls[0].index).toBe(0);
});
