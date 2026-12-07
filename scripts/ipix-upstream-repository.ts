import { readFileSync } from "node:fs";

const slug = /^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/;

function repositorySlug(value: string): string {
  if (
    value.trim() !== value ||
    !slug.test(value) ||
    /\/(?:\.|\.\.)$/.test(value) ||
    /\.git$/i.test(value)
  )
    throw new Error("Expected a GitHub owner/repository");
  return value.toLowerCase();
}

/** The configured remote must match the repository recorded on trusted main. */
export function resolveUpstreamRepository(
  configured: string,
  recorded: string,
) {
  const upstream = repositorySlug(
    configured === "" ? "CopilotKit/openbot" : configured,
  );
  if (typeof recorded !== "string" || recorded.trim() !== recorded)
    throw new Error("Invalid recorded upstream repository");
  const recordedSlug = /^https:\/\/github\.com\//i.test(recorded)
    ? recorded.replace(/^https:\/\/github\.com\//i, "").replace(/\.git$/i, "")
    : recorded;
  if (upstream !== repositorySlug(recordedSlug))
    throw new Error(
      "Recorded upstream repository differs from configured upstream",
    );
  return upstream;
}

if (import.meta.main) {
  const recorded = JSON.parse(readFileSync(".openbot-upstream.json", "utf8"));
  resolveUpstreamRepository(
    process.env.UPSTREAM_REPOSITORY ?? "",
    recorded.upstreamRepository,
  );
}
