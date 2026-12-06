import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolveUpstreamRepository } from "./ipix-upstream-repository";
import { parseVersion } from "./release-version";

type Release = { tag_name: string; draft: boolean; prerelease: boolean };
type Pull = { headRefName: string; title: string; url?: string };
type Run = { displayTitle: string; status: string };
export function upgradeDecision(
  current: string,
  release: Release,
  pulls: Pull[],
  runs: Run[],
) {
  if (
    typeof release.draft !== "boolean" ||
    typeof release.prerelease !== "boolean" ||
    release.draft ||
    release.prerelease
  )
    return "unstable";
  if (!/^v\d+\.\d+\.\d+$/.test(release.tag_name))
    throw new Error("Expected a stable vMAJOR.MINOR.PATCH tag");
  const from = parseVersion(current);
  const to = parseVersion(release.tag_name.slice(1));
  if (from.pre !== undefined || to.pre !== undefined)
    throw new Error("Only stable source upgrades are supported");
  const comparison =
    [to.major - from.major, to.minor - from.minor, to.patch - from.patch].find(
      (delta) => delta !== 0,
    ) ?? 0;
  if (comparison <= 0) return "current";
  if (
    pulls.some(
      (p) =>
        p.headRefName.startsWith("upgrade/upstream-") ||
        /Integrate upstream|Upgrade .*OpenBot/i.test(p.title),
    )
  )
    return "open-pr";
  if (runs.some((r) => r.status !== "completed")) return "active-run";
  if (
    runs.some((r) => r.displayTitle === `OpenBot upgrade ${release.tag_name}`)
  )
    return "already-attempted";
  return "dispatch";
}

const command = (cmd: string, args: string[]) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();

if (import.meta.main) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (repo !== "amoai-tech/ipix-open")
    throw new Error("Unexpected iPix repository");
  const recorded = JSON.parse(readFileSync(".openbot-upstream.json", "utf8"));
  const upstream = resolveUpstreamRepository(
    process.env.UPSTREAM_REPOSITORY ?? "",
    recorded.upstreamRepository,
  );
  const workflow = "upstream-upgrade.yml";
  const current = JSON.parse(readFileSync("package.json", "utf8")).version;
  const release: Release = JSON.parse(
    command("gh", ["api", `repos/${upstream}/releases/latest`]),
  );
  const pulls: Pull[] = JSON.parse(
    command("gh", [
      "pr",
      "list",
      "-R",
      repo,
      "--state",
      "open",
      "--limit",
      "1000",
      "--json",
      "headRefName,title,url",
    ]),
  );
  // Native workflow-run history is also the retry ledger. A prior attempt of the
  // same release needs a deliberate manual dispatch, not daily retries.
  const runs: Run[] = JSON.parse(
    command("gh", [
      "run",
      "list",
      "-R",
      repo,
      "--workflow",
      workflow,
      "--limit",
      "100",
      "--json",
      "displayTitle,status",
    ]),
  );
  const decision = upgradeDecision(current, release, pulls, runs);
  console.log(`OpenBot ${current} -> ${release.tag_name}: ${decision}`);
  if (decision === "dispatch") {
    const tag = `refs/tags/${release.tag_name}`;
    const refs = command("git", [
      "ls-remote",
      "--exit-code",
      `https://github.com/${upstream}.git`,
      tag,
      `${tag}^{}`,
    ])
      .split("\n")
      .map((line) => line.split(/\s+/));
    const sha =
      refs.find(([, ref]) => ref === `${tag}^{}`)?.[0] ??
      refs.find(([, ref]) => ref === tag)?.[0];
    if (!sha || !/^[0-9a-f]{40}$/.test(sha))
      throw new Error("Could not verify upstream tag");
    command("gh", [
      "workflow",
      "run",
      workflow,
      "-R",
      repo,
      "--ref",
      "main",
      "-f",
      `tag=${release.tag_name}`,
      "-f",
      `commit=${sha}`,
    ]);
    console.log(
      `Dispatched ${release.tag_name}; review the resulting upgrade workflow.`,
    );
  }
}
