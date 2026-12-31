import { expect, test } from "bun:test";
import { nvidiaQARequest } from "./qa-nvidia";

// Output length limits in model tokens, not credentials: the nosemgrep lines below say so to Codacy.
const conflictingBudget = 10;
const thinkingBudget = 4096;
const priorThinkingBudget = 20;
const toolBudget = 4096;
const reasoningOutputBudget = 16384;

test("tool profile preserves schema and continuation without conflicting budgets", () => {
  const body = {
    model: "fixture",
    messages: [{ role: "tool", tool_call_id: "call_1", content: "{}" }],
    tools: [{ type: "function" }],
    // nosemgrep: codacy.yaml.security.hard-coded-tokens
    max_completion_tokens: conflictingBudget,
    reasoning_effort: "high",
    reasoning_budget: priorThinkingBudget,
    stream: true,
  };
  const result = nvidiaQARequest(body, false);
  expect<Record<string, unknown>>(result).toEqual({
    model: body.model,
    messages: body.messages,
    tools: body.tools,
    stream: true,
    // nosemgrep: codacy.yaml.security.hard-coded-tokens
    max_tokens: toolBudget,
    temperature: 1,
    top_p: 0.95,
    chat_template_kwargs: { enable_thinking: false },
  });
  expect(body.max_completion_tokens).toBe(conflictingBudget);
});
test("reasoning profile leaves output headroom", () => {
  expect<Record<string, unknown>>(
    nvidiaQARequest({ stream: true }, true),
  ).toEqual({
    stream: true,
    // nosemgrep: codacy.yaml.security.hard-coded-tokens
    max_tokens: reasoningOutputBudget,
    temperature: 1,
    top_p: 0.95,
    chat_template_kwargs: { enable_thinking: true },
    reasoning_budget: thinkingBudget,
  });
});
