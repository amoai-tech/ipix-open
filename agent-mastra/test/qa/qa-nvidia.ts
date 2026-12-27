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
    max_tokens: thinking ? 16384 : 4096,
    // Follow the model card's recommended sampling and the hosted example's
    // thinking mode; the non-thinking tool profile produced no native tool call.
    temperature: 1,
    top_p: 0.95,
    chat_template_kwargs: { enable_thinking: thinking },
    ...(thinking ? { reasoning_budget: 4096 } : {}),
  };
}
