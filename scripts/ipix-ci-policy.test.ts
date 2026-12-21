import { expect, setDefaultTimeout, test } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

const root = join(import.meta.dir, "..");
const dir = join(root, ".github/workflows");
type Job = {
  if?: string;
  "runs-on"?: string;
  environment?: string;
  strategy?: { matrix?: { os?: string } };
  steps?: { name?: string; id?: string; run?: string }[];
};
type Workflow = { on: Record<string, unknown>; jobs: Record<string, Job> };
const read = (file: string) =>
  Bun.YAML.parse(readFileSync(join(dir, file), "utf8")) as Workflow;

test("no workflow or runner matrix requests CopilotKit's unavailable larger runners", () => {
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".yml"))) {
    expect(read(file).jobs, file).toBeDefined();
    const source = readFileSync(join(dir, file), "utf8");
    expect(source, file).not.toMatch(/openbot-(ubuntu|windows)-16core/);
    // Upstream moved to Depot in v1.3.0; iPix has no Depot account (runners.py mapping).
    for (const line of source
      .split("\n")
      .filter((l) => !l.trim().startsWith("#")))
      expect(line, file).not.toMatch(/depot-(ubuntu|windows|macos)/);
    expect(source, file).not.toContain("uses: ./.github/");
  }
});

test("web CI and security remain automatic; desktop release and upstream jobs are selective", () => {
  for (const file of [
    "ci.yml",
    "security_zizmor.yml",
    "desktop.yml",
    "model-lock.yml",
  ]) {
    expect(read(file).on).toHaveProperty("pull_request");
  }
  // Signing only by hand or from a release's call; never on a pull request or a push.
  for (const file of ["desktop-signing.yml", "desktop-macos-signing.yml"]) {
    expect(Object.keys(read(file).on).sort(), file).toEqual([
      "workflow_call",
      "workflow_dispatch",
    ]);
  }
  expect(Object.keys(read("downloads-sync.yml").on)).toEqual([
    "workflow_dispatch",
  ]);
  // Upstream removed these in v1.3.0 (CI's own stop and the CI sweep replace them).
  for (const file of ["contributor-ci.yml", "model-compat.yml", "ci-stop.yml"])
    expect(readdirSync(dir)).not.toContain(file);
  expect(read("desktop-signing.yml").jobs.sign?.environment).toBe(
    "windows-signing",
  );
  expect(read("desktop-macos-signing.yml").jobs.sign?.environment).toBe(
    "macos-signing",
  );
});

test("upstream workflows that start on their own are held out of .github/workflows", () => {
  const held = join(root, ".github/upstream-held-workflows");
  const files = readdirSync(held).filter((name) => name.endsWith(".yml"));
  expect(files).toContain("main-red-revert.yml");
  expect(files).toContain("supersede.yml");
  for (const file of files) expect(readdirSync(dir)).not.toContain(file);
  // Every workflow that does run starts only on CI's terms or by hand, or is one iPix reviewed.
  const automatic = new Set(["schedule", "workflow_run", "status"]);
  const reviewed = new Set([
    "ci.yml",
    "security_zizmor.yml",
    "security-floor.yml",
    "downloads-sync.yml",
    "images.yml",
    "post-deploy-verify.yml",
    "upstream-check.yml",
  ]);
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".yml"))) {
    const on = Object.keys(read(file).on);
    if (on.some((event) => automatic.has(event)))
      expect(reviewed.has(file), `${file} starts on its own: ${on}`).toBe(true);
  }
});

test("Linux startup is the default; cross-platform startup is explicit", () => {
  const ci = read("ci.yml");
  const optIn = {
    cross_platform_startup: expect.objectContaining({
      type: "boolean",
      default: false,
    }),
  };
  expect(ci.on.workflow_dispatch).toEqual(
    expect.objectContaining({ inputs: optIn }),
  );
  expect(ci.on.workflow_call).toEqual(
    expect.objectContaining({ inputs: optIn }),
  );
  expect(ci.jobs.startup?.strategy?.matrix?.os).toBe(
    `\${{ fromJSON(inputs.cross_platform_startup == true && '["ubuntu-latest","macos-latest","windows-latest"]' || '["ubuntu-latest"]') }}`,
  );
  const selector = readFileSync(join(root, "scripts/ci-changes.ts"), "utf8");
  expect(selector).toContain('checks: ["startup (ubuntu-latest)"]');
});

test("upgrade regressions run only for relevant PRs; historical runs are explicit", () => {
  const upgrade = read("desktop-upgrade.yml");
  expect(Object.keys(upgrade.on).sort()).toEqual([
    "pull_request",
    "workflow_dispatch",
  ]);
  expect(upgrade.on.pull_request).toEqual({
    types: ["opened", "synchronize", "reopened", "ready_for_review"],
    paths: [
      "desktop/src-tauri/**",
      "desktop/scripts/upgrade-legs.ts",
      "docker-compose.yml",
      "backend-images.env",
      "release-policy.json",
      ".github/workflows/desktop-upgrade.yml",
    ],
  });
  expect(upgrade.jobs.legs?.if).toBe(
    "github.event_name == 'workflow_dispatch' && inputs.scope == 'window'",
  );
  expect(upgrade.jobs.upgrade?.if).toContain(
    "github.event_name == 'pull_request'",
  );
  const from = upgrade.jobs.upgrade?.steps?.find(
    (step) => step.id === "from",
  )?.run;
  expect(from).toContain("repository=CopilotKit/OpenBot");
  expect(from).toContain("RELEASE=v1.1.2");
  expect(from).toContain("8826a0fe3827b80c519b6b8a274e74efbaef7868");
  expect(from).toContain('echo "repository=$repository"');
  expect(from).toContain('bash scripts/gh.sh release view "$RELEASE"');
  expect(
    upgrade.jobs.upgrade?.steps?.find((step) =>
      step.name?.startsWith("The upgrade from"),
    ),
  ).toMatchObject({
    env: {
      OPENBOT_UPGRADE_FROM_REPOSITORY: `\${{ steps.from.outputs.repository }}`,
      OPENBOT_RELEASE_REPOSITORY: `\${{ github.repository }}`,
    },
  });
});

test("upgrade fallback executes the pinned commit and release asset guards", () => {
  const run = read("desktop-upgrade.yml").jobs.upgrade?.steps?.find(
    (step) => step.id === "from",
  )?.run;
  if (!run) throw new Error("Missing upgrade selection script");
  const pinned = "8826a0fe3827b80c519b6b8a274e74efbaef7868";
  const temp = mkdtempSync(join(tmpdir(), "ipix-upgrade-policy-"));
  try {
    // All GitHub requests are handled by this stub. Use real Bun, jq and the unmodified workflow.
    writeFileSync(
      join(temp, "gh"),
      `#!/bin/sh
case "$*" in
  'release list --repo amoai-tech/ipix-open --limit 1000 --exclude-drafts --json tagName,publishedAt,isPrerelease')
    printf '%s\n' '[]' ;;
  'release view v1.1.2 --repo CopilotKit/OpenBot --json isDraft,isPrerelease,assets')
    printf '%s\n' "$TEST_RELEASE" ;;
  "api repos/CopilotKit/OpenBot/commits/v1.1.2 --jq .sha")
    printf '%s\n' "$TEST_BASELINE" ;;
  *) printf '%s\n' 'Unexpected GitHub call' >&2; exit 99 ;;
esac
`,
      { mode: 0o700 },
    );
    for (const [name, baseline, asset, allowed] of [
      ["pinned", pinned, true, true],
      ["moved", "0".repeat(40), true, false],
      ["missing-asset", pinned, false, false],
    ] as const) {
      const output = join(temp, name);
      writeFileSync(output, "");
      const result = Bun.spawnSync(["bash", "-c", run], {
        cwd: root,
        env: {
          PATH: `${temp}:${process.env.PATH ?? ""}`,
          HOME: temp,
          GITHUB_REPOSITORY: "amoai-tech/ipix-open",
          GITHUB_OUTPUT: output,
          RUNNER_TEMP: temp,
          RELEASE: "previous",
          TEST_BASELINE: baseline,
          TEST_RELEASE: JSON.stringify({
            isDraft: false,
            isPrerelease: false,
            assets: asset ? [{ name: "container-images.json" }] : [],
          }),
        },
      });
      expect(result.exitCode, `${name}: ${result.stderr.toString()}`).toBe(
        allowed ? 0 : 1,
      );
      expect(readFileSync(output, "utf8"), name).toBe(
        allowed ? "repository=CopilotKit/OpenBot\nrelease=v1.1.2\n" : "",
      );
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("model lock never calls a model provider: answers are replayed, no provider key is read", () => {
  const source = readFileSync(join(dir, "model-lock.yml"), "utf8");
  for (const key of [
    "ANTHROPIC_API_KEY",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
    "XAI_API_KEY",
    "NVIDIA_API_KEY",
  ])
    expect(source).not.toContain(`secrets.${key}`);
  expect(source).toContain("scripts/model-replay.ts");
  // Its only secret is the alerts webhook.
  expect(
    [...source.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]),
  ).toEqual(["STAGING_ALERTS_SLACK_WEBHOOK"]);
});
