/** Normalize empty Compose provider overrides before Mastra loads its bundled SDK clients. */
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
