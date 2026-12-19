// Hosted NVIDIA Build QA only; never apply to the shared model gateway.
export function nvidiaQARequest(
  body: Record<string, unknown>,
  thinking: boolean,
) {
  const result = { ...body };
  delete result.max_completion_tokens;
  delete result.reasoning_effort;
  delete result.reasoning_budget;
  delete result.chat_template_kwargs;
  return {
    ...result,
    max_tokens: thinking ? 8192 : 4096,
    // Keep the tool-calling QA profile deterministic for a bounded live run.
    temperature: thinking ? 1 : 0,
    top_p: thinking ? 0.95 : 1,
    chat_template_kwargs: { enable_thinking: thinking },
    ...(thinking ? { reasoning_budget: 4096 } : {}),
  };
}
