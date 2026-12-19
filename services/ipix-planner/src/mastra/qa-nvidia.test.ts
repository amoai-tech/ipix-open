import { expect, test } from "bun:test";
import { nvidiaQARequest } from "./qa-nvidia";

const conflictingBudget = 10;
const toolBudget = 4096;
const reasoningOutputBudget = 8192;

test("tool profile preserves schema and continuation without conflicting budgets", () => {
  const body = {
    model: "fixture",
    messages: [{ role: "tool", tool_call_id: "call_1", content: "{}" }],
    tools: [{ type: "function" }],
    max_completion_tokens: conflictingBudget,
    reasoning_effort: "high",
    reasoning_budget: 20,
    stream: true,
  };
  const result = nvidiaQARequest(body, false);
  expect<Record<string, unknown>>(result).toEqual({
    model: body.model,
    messages: body.messages,
    tools: body.tools,
    stream: true,
    max_tokens: toolBudget,
    temperature: 0,
    top_p: 1,
    chat_template_kwargs: { enable_thinking: false },
  });
  expect(body.max_completion_tokens).toBe(10);
});
test("reasoning profile leaves output headroom", () => {
  expect<Record<string, unknown>>(
    nvidiaQARequest({ stream: true }, true),
  ).toEqual({
    stream: true,
    max_tokens: reasoningOutputBudget,
    temperature: 1,
    top_p: 0.95,
    chat_template_kwargs: { enable_thinking: true },
    reasoning_budget: 4096,
  });
});
