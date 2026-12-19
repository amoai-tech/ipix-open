// Hosted NVIDIA Build QA only; never apply to the shared model gateway.
export function nvidiaQARequest(
  body: Record<string, unknown>,
  thinking: boolean,
) {
  const result = { ...body };
  for (const key of [
    "max_completion_tokens",
    "reasoning_effort",
    "reasoning_budget",
    "chat_template_kwargs",
  ]) {
    delete result[key];
  }
  return {
    ...result,
    max_tokens: thinking ? 8192 : 4096,
    temperature: thinking ? 1 : 0,
    top_p: thinking ? 0.95 : 1,
    chat_template_kwargs: { enable_thinking: thinking },
    ...(thinking ? { reasoning_budget: 4096 } : {}),
  };
}
