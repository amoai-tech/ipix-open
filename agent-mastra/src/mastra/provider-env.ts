/**
 * Normalize empty OpenAI and Anthropic Compose overrides before Mastra loads its
 * bundled SDK clients. These are the two provider factories this harness imports.
 * Do not clear unrelated environment variables; if another factory is added,
 * reproduce its startup behavior and extend this explicit list as needed.
 */
if (
  process.env.OPENAI_BASE_URL !== undefined &&
  !process.env.OPENAI_BASE_URL.trim()
) {
  delete process.env.OPENAI_BASE_URL;
}
if (
  process.env.ANTHROPIC_BASE_URL !== undefined &&
  !process.env.ANTHROPIC_BASE_URL.trim()
) {
  delete process.env.ANTHROPIC_BASE_URL;
}
