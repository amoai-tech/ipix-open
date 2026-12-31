import { expect, setDefaultTimeout, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pins from "../ipix-mastra-runtime/package.json";
import config from "../renovate.json";

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

const guardSource = new URL("./check-ipix-mastra-pins.sh", import.meta.url);
test("Renovate only opts in the managed Mastra Bun family and the Planner's AG-UI, and disables inherited automerge", () => {
  expect(config.enabledManagers).toEqual(["github-actions", "bun"]);
  expect(config.automerge).toBe(false);
  expect(config.dependencyDashboard.enabled).toBe(true);
  expect(config.packageRules).toHaveLength(4);
  const [actions, deny, allow, planner] = config.packageRules;
  expect(actions).toMatchObject({
    matchManagers: ["github-actions"],
    automerge: false,
  });
  expect(deny).toMatchObject({ matchManagers: ["bun"], enabled: false });
  expect(allow).toMatchObject({
    matchManagers: ["bun"],
    matchFileNames: [
      "ipix-mastra-runtime/package.json",
      "ipix-mastra-runtime/bun.lock",
    ],
    matchPackageNames: ["mastra", "@mastra/**"],
    enabled: true,
    rangeStrategy: "pin",
    ignoreUnstable: true,
    separateMajorMinor: true,
    minimumReleaseAge: "3 days",
    internalChecksFilter: "strict",
    automerge: false,
  });
  // The Planner's own AG-UI pins, reviewed; OpenBot's move with the OpenBot upgrade.
  expect(planner).toMatchObject({
    matchManagers: ["bun"],
    matchFileNames: [
      "services/ipix-planner/package.json",
      "services/ipix-planner/bun.lock",
    ],
    matchPackageNames: ["@ag-ui/**"],
    enabled: true,
    rangeStrategy: "pin",
    ignoreUnstable: true,
    minimumReleaseAge: "3 days",
    automerge: false,
  });
});

test("pin guard accepts compatible forward pins but rejects wildcards and downgrades", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ipix-mastra-pins-"));
  try {
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
    // All writes are confined to the private mkdtemp fixture. Bun.write creates
    // parent directories; never read or write paths from PR or user input.
    await Bun.write(
      join(dir, "scripts/check-ipix-mastra-pins.sh"),
      Bun.file(guardSource),
    );
    const manifest = join(dir, "ipix-mastra-runtime/package.json");
    const write = async (core: string) => {
      await Bun.write(
        manifest,
        JSON.stringify({
          ...pins,
          dependencies: { ...pins.dependencies, "@mastra/core": core },
        }),
      );
    };
    git("init", "-q");
    await write("1.87.0");
    git("add", "ipix-mastra-runtime/package.json");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "-c",
      "core.hooksPath=/dev/null",
      "commit",
      "-qm",
      "fixture",
    );
    const base = git("rev-parse", "HEAD");
    const check = () =>
      spawnSync("bash", ["scripts/check-ipix-mastra-pins.sh", base], {
        cwd: dir,
        encoding: "utf8",
      });
    expect(check().status).toBe(0);
    await write("1.88.0");
    expect(check().status).toBe(0);
    await write("1.82.0");
    expect(check().status).toBe(1);
    await write("*");
    expect(check().status).toBe(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("merge-queue pin check compares against the event base and fails without it", async () => {
  const workflow = await Bun.file(
    new URL("../.github/workflows/ci.yml", import.meta.url),
  ).text();
  const parsed = Bun.YAML.parse(workflow) as {
    jobs: Record<
      string,
      { steps: { name?: string; env?: Record<string, string>; run?: string }[] }
    >;
  };
  const step = parsed.jobs["ipix-mastra-docker"].steps.find(
    (item) => item.name === "Reject accidental managed Mastra downgrades",
  );
  expect(step?.env?.BASE_SHA).toBe(
    "$" + "{{ github.event.pull_request.base.sha }}",
  );
  const result = spawnSync("bash", ["-c", step?.run ?? ""], {
    env: { ...process.env, GITHUB_EVENT_NAME: "pull_request", BASE_SHA: "" },
    encoding: "utf8",
  });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("Missing comparison base SHA");
});

test("health timeout prints container logs before cleanup", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ipix-mastra-health-"));
  try {
    const docker = join(dir, "docker");
    const sleep = join(dir, "sleep");
    const trace = join(dir, "trace");
    await Bun.write(
      docker,
      `#!/bin/sh
case "$1" in
  run) exit 0 ;;
  inspect) echo true ;;
  exec) exit 1 ;;
  logs) echo "fixture: provider startup stalled"; echo logs >> "$TRACE" ;;
  rm) echo cleanup >> "$TRACE" ;;
  *) exit 2 ;;
esac
`,
    );
    await Bun.write(sleep, "#!/bin/sh\nexit 0\n");
    execFileSync("chmod", ["+x", docker, sleep]);
    const result = spawnSync(
      "bash",
      ["scripts/ipix-mastra-docker-smoke.sh", "fixture"],
      {
        cwd: new URL("..", import.meta.url),
        env: { PATH: `${dir}:${process.env.PATH}`, TRACE: trace },
        encoding: "utf8",
      },
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("native Mastra health not ready");
    expect(result.stdout).toContain("fixture: provider startup stalled");
    expect(await Bun.file(trace).text()).toBe("logs\ncleanup\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
