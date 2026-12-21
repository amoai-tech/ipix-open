import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GH_SH } from "./gh";
import { resolveUpstreamRepository } from "./ipix-upstream-repository";
import { parseVersion } from "./release-version";

type Release = { tag_name: string; draft: boolean; prerelease: boolean };
type PublishedRelease = Release & { published_at: string | null };
type Pull = { headRefName: string; title: string; url?: string };
type Run = { displayTitle: string; status: string; attempted?: boolean };
type ApiRun = {
  id: number;
  display_title: string;
  status: string;
  conclusion: string | null;
};

function compareStable(a: string, b: string) {
  const from = parseVersion(b);
  const to = parseVersion(a);
  return (
    [to.major - from.major, to.minor - from.minor, to.patch - from.patch].find(
      (delta) => delta !== 0,
    ) ?? 0
  );
}

// The deployed runtime pin advances independently of the integrated source.
function parseRuntimeVersion(raw: string) {
  const pin: unknown = JSON.parse(raw);
  if (
    !pin ||
    typeof pin !== "object" ||
    !("version" in pin) ||
    typeof pin.version !== "string" ||
    !/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(pin.version)
  ) {
    throw new Error("Expected a stable OpenBot runtime pin");
  }
  return pin.version.slice(1);
}

export function readRuntimeVersion() {
  return parseRuntimeVersion(
    readFileSync("config/openbot-runtime.json", "utf8"),
  );
}

export function greatestStableRelease(releases: PublishedRelease[]) {
  return releases
    .filter(
      (r) =>
        typeof r.draft === "boolean" &&
        typeof r.prerelease === "boolean" &&
        !r.draft &&
        !r.prerelease &&
        typeof r.published_at === "string" &&
        /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(r.tag_name),
    )
    .sort((a, b) => compareStable(b.tag_name.slice(1), a.tag_name.slice(1)))
    .at(0);
}

export function integrationStarted(
  jobs: {
    steps?: {
      name: string;
      started_at?: string | null;
      conclusion?: string | null;
    }[];
  }[],
) {
  return jobs.some((job) =>
    job.steps?.some(
      (step) =>
        (step.name === "Stage the permitted runtime inputs" ||
          step.name ===
            "Integrate in isolated clone and run fork regression commands") &&
        Boolean(step.started_at) &&
        step.conclusion !== "skipped",
    ),
  );
}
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
    runs.some(
      (r) =>
        r.attempted !== false &&
        r.displayTitle === `OpenBot upgrade ${release.tag_name}`,
    )
  )
    return "already-attempted";
  return "dispatch";
}

const command = (cmd: string, args: string[]) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();

export function publicReleasePages(getPage: (_page: number) => unknown) {
  const releases: PublishedRelease[] = [];
  for (let page = 1; ; page++) {
    const batch = getPage(page);
    if (!Array.isArray(batch))
      throw new Error("Invalid upstream releases response");
    releases.push(...batch);
    if (batch.length < 100) return releases;
  }
}

if (import.meta.main) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (repo !== "amoai-tech/ipix-open")
    throw new Error("Unexpected iPix repository");
  const recorded = JSON.parse(readFileSync(".openbot-upstream.json", "utf8"));
  const upstream = resolveUpstreamRepository(
    process.env.UPSTREAM_REPOSITORY ?? "",
    recorded.upstreamRepository,
  );
  const workflow = "upstream-runtime-upgrade.yml";
  const current = readRuntimeVersion();
  // Public upstream reads do not need the fork's workflow token. Keep gh for
  // this repository's PR, workflow-history and dispatch operations only.
  const releases = publicReleasePages((page) =>
    JSON.parse(
      command("curl", [
        "-q",
        "--fail",
        "--silent",
        "--show-error",
        "--location",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--retry",
        "2",
        "--retry-all-errors",
        "--max-time",
        "30",
        `https://api.github.com/repos/${upstream}/releases?per_page=100&page=${page}`,
      ]),
    ),
  );
  const release = greatestStableRelease(releases);
  if (!release) throw new Error("No published stable upstream release found");
  const pulls: Pull[] = JSON.parse(
    command("bash", [
      GH_SH,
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
  // GitHub's retained workflow history is the retry ledger. Paginate rather than
  // forgetting older attempts after 100 runs. Only runs that actually reached integration count as attempts.
  const pages = JSON.parse(
    command("bash", [
      GH_SH,
      "api",
      "--paginate",
      "--slurp",
      `repos/${repo}/actions/workflows/${workflow}/runs?per_page=100`,
    ]),
  ) as { workflow_runs: ApiRun[] }[];
  const runs: Run[] = pages
    .flatMap((page) => page.workflow_runs)
    .map((run) => {
      const relevant =
        run.display_title === `OpenBot upgrade ${release.tag_name}`;
      let attempted = false;
      if (
        relevant &&
        run.status === "completed" &&
        run.conclusion !== "skipped"
      ) {
        const jobs = JSON.parse(
          command("bash", [
            GH_SH,
            "api",
            "--paginate",
            "--slurp",
            `repos/${repo}/actions/runs/${run.id}/jobs?filter=all&per_page=100`,
          ]),
        ) as { jobs: Parameters<typeof integrationStarted>[0] }[];
        attempted = integrationStarted(jobs.flatMap((page) => page.jobs));
      }
      return { displayTitle: run.display_title, status: run.status, attempted };
    });
  const decision = upgradeDecision(current, release, pulls, runs);
  console.log(`OpenBot ${current} -> ${release.tag_name}: ${decision}`);
  if (decision === "dispatch") {
    const tag = `refs/tags/${release.tag_name}`;
    const refs = command("bash", [
      join(import.meta.dir, "retry.sh"),
      "git",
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
    command("bash", [
      GH_SH,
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
