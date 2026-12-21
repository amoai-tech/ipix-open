import { expect, setDefaultTimeout, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as detector from "../scripts/ipix-upstream-check";
import { resolveUpstreamRepository } from "../scripts/ipix-upstream-repository";

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

function readFixtureRuntime(cwd: string) {
  return Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `import { readRuntimeVersion } from ${JSON.stringify(fileURLToPath(new URL("../scripts/ipix-upstream-check.ts", import.meta.url)))}; console.log(readRuntimeVersion());`,
    ],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
}

const latest = { tag_name: "v1.2.11", draft: false, prerelease: false };
test("compares numeric stable versions, not strings", () => {
  expect(detector.upgradeDecision("1.2.7", latest, [], [])).toBe("dispatch");
  expect(detector.upgradeDecision("1.2.11", latest, [], [])).toBe("current");
  expect(detector.upgradeDecision("1.3.0", latest, [], [])).toBe("current");
});
test("reads the runtime pin, not the older integrated source version", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-version-"));
  try {
    mkdirSync(join(cwd, "config"));
    const pin = join(cwd, "config/openbot-runtime.json");
    writeFileSync(
      pin,
      JSON.stringify({
        version: "v1.2.12",
        sourceBaseline: { version: "v1.2.7" },
      }),
    );
    const result = readFixtureRuntime(cwd);
    expect(result.exitCode).toBe(0);
    const current = result.stdout.toString().trim();
    expect(current).toBe("1.2.12");
    expect(detector.upgradeDecision(current, latest, [], [])).toBe("current");
    expect(
      detector.upgradeDecision(
        current,
        { ...latest, tag_name: "v1.2.14" },
        [],
        [],
      ),
    ).toBe("dispatch");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("missing or invalid runtime pins fail closed", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-invalid-"));
  try {
    mkdirSync(join(cwd, "config"));
    const pin = join(cwd, "config/openbot-runtime.json");
    const missing = readFixtureRuntime(cwd);
    expect(missing.exitCode).not.toBe(0);
    expect(missing.stderr.toString()).toContain("ENOENT");
    for (const invalid of [
      null,
      {},
      { version: "1.2.12" },
      { version: "v1.2.14-rc.1" },
      { version: 12 },
    ]) {
      writeFileSync(pin, JSON.stringify(invalid));
      const result = readFixtureRuntime(cwd);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString()).toContain(
        "Expected a stable OpenBot runtime pin",
      );
    }
    writeFileSync(pin, "{");
    const malformed = readFixtureRuntime(cwd);
    expect(malformed.exitCode).not.toBe(0);
    expect(malformed.stderr.toString()).toContain("SyntaxError");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("never selects a draft, prerelease or malformed tag", () => {
  expect(
    detector.upgradeDecision("1.2.7", { ...latest, draft: true }, [], []),
  ).toBe("unstable");
  expect(
    detector.upgradeDecision("1.2.7", { ...latest, prerelease: true }, [], []),
  ).toBe("unstable");
  expect(() =>
    detector.upgradeDecision(
      "1.2.7",
      { ...latest, tag_name: "v1.2.11;bad" },
      [],
      [],
    ),
  ).toThrow();
});
test("a prerelease baseline cannot be upgraded by the stable detector", () => {
  expect(() => detector.upgradeDecision("1.2.7-rc.1", latest, [], [])).toThrow(
    "Only stable source upgrades",
  );
});

test("missing release flags fail closed", () => {
  const malformed = { tag_name: latest.tag_name } as typeof latest;
  expect(detector.upgradeDecision("1.2.7", malformed, [], [])).toBe("unstable");
});

test("skips open upgrade PRs and active or already attempted release runs", () => {
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [{ headRefName: "upgrade/upstream-1", title: "anything" }],
      [],
    ),
  ).toBe("open-pr");
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [
        {
          headRefName: "chore/upgrade",
          title: "Upgrade iPix to OpenBot v1.2.10",
        },
      ],
      [],
    ),
  ).toBe("open-pr");
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [],
      [{ displayTitle: "anything", status: "in_progress" }],
    ),
  ).toBe("active-run");
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [],
      [{ displayTitle: "OpenBot upgrade v1.2.11", status: "completed" }],
    ),
  ).toBe("already-attempted");
});

test("repository identity matches the trusted record, independent of GitHub casing", () => {
  expect(resolveUpstreamRepository("", "CopilotKit/OpenBot")).toBe(
    "copilotkit/openbot",
  );
  expect(
    resolveUpstreamRepository(
      "CopilotKit/openbot",
      "https://github.com/CopilotKit/OpenBot.git",
    ),
  ).toBe("copilotkit/openbot");
  expect(resolveUpstreamRepository("Example/Fork", "example/fork")).toBe(
    "example/fork",
  );
});

test("repository validation fails closed on mismatch and unsafe remotes", () => {
  for (const recorded of [
    "other/openbot",
    "https://evil.example/CopilotKit/OpenBot.git",
    "https://github.com.evil.example/CopilotKit/OpenBot.git",
    "https://github.com/CopilotKit/OpenBot.git?x=1",
    "CopilotKit/..",
    "CopilotKit/OpenBot.git",
    "CopilotKit/OpenBot\n",
  ]) {
    expect(() =>
      resolveUpstreamRepository("CopilotKit/openbot", recorded),
    ).toThrow();
  }
  expect(() =>
    resolveUpstreamRepository(
      "https://github.com/CopilotKit/OpenBot.git",
      "CopilotKit/OpenBot",
    ),
  ).toThrow();
});

test("all upgrade stages use the same configured repository and trusted record check", () => {
  const read = (name: string) =>
    Bun.YAML.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as {
      jobs: Record<
        string,
        {
          env?: Record<string, string>;
          steps: { env?: Record<string, string>; run?: string }[];
        }
      >;
    };
  const detectorJob = read("../.github/workflows/upstream-check.yml").jobs
    .detect!;
  const upgrade = read("../.github/workflows/upstream-upgrade.yml").jobs;
  const configured = detectorJob.steps.find(
    (step) => step.env?.UPSTREAM_REPOSITORY,
  )?.env?.UPSTREAM_REPOSITORY;
  expect(configured).toContain("vars.OPENBOT_UPSTREAM_REPOSITORY");
  // The release check runs with the read token in a job of its own, before the integrate job
  // (which runs unreviewed upstream code and holds no token), and again in the publish job.
  for (const name of ["release", "publish"]) {
    const job = upgrade[name]!;
    expect(job.env?.UPSTREAM_REPOSITORY).toBe(configured);
    const check = job.steps.find((step) =>
      step.run?.includes("releases/tags/$UPSTREAM_TAG"),
    )?.run;
    expect(check).toContain("bun scripts/ipix-upstream-repository.ts");
    expect(check).toContain(
      'bash scripts/gh.sh api "repos/$UPSTREAM_REPOSITORY/releases/tags/$UPSTREAM_TAG"',
    );
    expect(check).toContain(".draft == false and .prerelease == false");
  }
  for (const name of ["integrate", "publish"]) {
    const job = upgrade[name]!;
    expect(job.env?.UPSTREAM_REPOSITORY).toBe(configured);
    const baseline = job.steps.find((step) =>
      step.run?.includes("bun scripts/ipix-upstream-repository.ts"),
    )?.run;
    expect(baseline).toBeDefined();
    expect(baseline).toContain(
      'if [[ -n "$UPSTREAM_BASELINE" && "$UPSTREAM_BASELINE" != "$recorded_commit" ]]; then',
    );
    expect(baseline).toContain(
      "::error::OPENBOT_UPSTREAM_COMMIT differs from the recorded baseline.",
    );
    expect(baseline).toContain("then retry manually.");
    expect(baseline).toContain("exit 1");
  }
});

test("stable selection ignores publication order, drafts, prereleases and malformed tags", () => {
  const published = { ...latest, published_at: "2026-01-01T00:00:00Z" };
  expect(
    detector.greatestStableRelease([
      { ...published, tag_name: "v1.10.0" },
      { ...published, tag_name: "v1.9.99" },
      { ...published, tag_name: "v9.0.0", draft: true },
      { ...published, tag_name: "v9.0.0", prerelease: true },
      { ...published, tag_name: "v99.0.0", published_at: null },
      { ...published, tag_name: "v999.0.0;bad" },
      {
        tag_name: "v100.0.0",
        published_at: published.published_at,
      } as typeof published,
    ])?.tag_name,
  ).toBe("v1.10.0");
  expect(detector.greatestStableRelease([])).toBeUndefined();
});

test("a canceled queued candidate can retry, but a started integration counts", () => {
  const run = { displayTitle: "OpenBot upgrade v1.2.11", status: "completed" };
  expect(detector.integrationStarted([])).toBe(false);
  const name = "Integrate in isolated clone and run fork regression commands";
  expect(
    detector.integrationStarted([
      { steps: [{ name, conclusion: "skipped", started_at: null }] },
    ]),
  ).toBe(false);
  expect(
    detector.integrationStarted([
      { steps: [{ name, conclusion: "cancelled", started_at: "2026-01-01" }] },
    ]),
  ).toBe(true);
  expect(
    detector.integrationStarted([
      {
        steps: [
          {
            name: "Prepare signed runtime candidate",
            conclusion: "failure",
            started_at: "2026-01-01",
          },
        ],
      },
    ]),
  ).toBe(false);
  expect(
    detector.integrationStarted([
      {
        steps: [
          {
            name: "Stage the permitted runtime inputs",
            conclusion: "success",
            started_at: "2026-01-01",
          },
        ],
      },
    ]),
  ).toBe(true);
  // Staging is the deliberate retry boundary, even when it fails.
  expect(
    detector.integrationStarted([
      {
        steps: [
          {
            name: "Stage the permitted runtime inputs",
            conclusion: "failure",
            started_at: "2026-01-01",
          },
        ],
      },
    ]),
  ).toBe(true);
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [],
      [{ ...run, attempted: false }],
    ),
  ).toBe("dispatch");
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [],
      [{ ...run, attempted: true }],
    ),
  ).toBe("already-attempted");
});

test("detector entrypoint rejects a mismatched repository before calling the API", () => {
  const run = Bun.spawnSync(
    [process.execPath, "scripts/ipix-upstream-check.ts"],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      env: {
        ...process.env,
        GITHUB_REPOSITORY: "amoai-tech/ipix-open",
        UPSTREAM_REPOSITORY: "another/openbot",
        PATH: "",
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect(run.exitCode).not.toBe(0);
  expect(run.stderr.toString()).toContain(
    "Recorded upstream repository differs from configured upstream",
  );
});

test("provenance gate covers every PR and actual build inputs", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  ) as {
    jobs: Record<
      string,
      {
        if?: string;
        steps: { id?: string; env?: Record<string, string>; run?: string }[];
      }
    >;
  };
  const job = workflow.jobs["ipix-release-pin"]!;
  expect(job.if).toBe("github.event_name == 'pull_request'");
  const select = job.steps.find((step) => step.id === "select");
  expect(select?.run).toContain('git merge-base --is-ancestor "$BASE" HEAD');
  expect(select?.run).toContain(
    "config/openbot-runtime.json config/openbot-release config/ipix",
  );
  expect(select?.run).toContain('[[ "$status" == 1 ]]');
  expect(select?.env?.FORCE_UPGRADE).toContain(
    "startsWith(github.head_ref, 'upgrade/upstream-')",
  );
  expect(
    job.steps.some((step) =>
      step.run?.includes("bash scripts/verify-ipix-release-pin.sh"),
    ),
  ).toBe(true);
  expect(
    job.steps.some(
      (step) =>
        step.run?.includes("cosign verify") &&
        step.run?.includes("bash scripts/check-ipix-railway-image.sh"),
    ),
  ).toBe(true);
  const verify = workflow.jobs.verify?.steps.find(
    (step) => step.env?.RELEASE_PIN_REQUIRED,
  );
  expect(verify?.env?.RELEASE_PIN_REQUIRED).toBe(
    ["$", "{{ ", job.if, " }}"].join(""),
  );
  expect(verify?.run).toContain(
    `[ "$\{RELEASE_PIN_REQUIRED:-}" = true ] && [ "$\{RELEASE_PIN:-}" != success ]`,
  );
});

test("public release pagination fails closed instead of truncating or trusting an error response", () => {
  const published = { ...latest, published_at: "2026-01-01T00:00:00Z" };
  const pages: number[] = [];
  const result = detector.publicReleasePages((page) => {
    pages.push(page);
    return page === 1
      ? Array(100).fill(published)
      : [{ ...published, tag_name: "v2.0.0" }];
  });
  expect(pages).toEqual([1, 2]);
  expect(detector.greatestStableRelease(result)?.tag_name).toBe("v2.0.0");
  expect(() =>
    detector.publicReleasePages(() => ({ message: "rate limited" })),
  ).toThrow();
});

function releaseSelectorScript() {
  const workflow = Bun.YAML.parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  ) as { jobs: Record<string, { steps: { id?: string; run?: string }[] }> };
  return workflow.jobs["ipix-release-pin"]!.steps.find(
    (step) => step.id === "select",
  )!.run!;
}

test("release selector fails closed for changed build inputs on ordinary PRs and merge groups", () => {
  const run = releaseSelectorScript();
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-select-"));
  const git = (...args: string[]) => {
    const result = Bun.spawnSync(["git", ...args], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
    return result.stdout.toString().trim();
  };
  try {
    git("init", "-q");
    git("config", "user.name", "CI test");
    git("config", "user.email", "ci@example.invalid");
    git("config", "commit.gpgsign", "false");
    writeFileSync(join(cwd, "README.md"), "base");
    git("add", ".");
    git("commit", "-qm", "base");
    const base = git("rev-parse", "HEAD");
    const out = join(cwd, "output");
    const check = (sha: string, force = "false") => {
      writeFileSync(out, "");
      const result = Bun.spawnSync(["bash", "-c", run], {
        cwd,
        env: {
          ...process.env,
          BASE: sha,
          FORCE_UPGRADE: force,
          GITHUB_OUTPUT: out,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      return {
        code: result.exitCode,
        selected: readFileSync(out, "utf8").trim(),
      };
    };
    writeFileSync(join(cwd, "README.md"), "ordinary change");
    git("add", "README.md");
    git("commit", "-qm", "docs");
    expect(check(base)).toEqual({ code: 0, selected: "required=false" });
    expect(check(base, "true")).toEqual({ code: 0, selected: "required=true" });
    expect(check("").code).not.toBe(0);
    expect(check("a".repeat(40)).code).not.toBe(0);
    for (const path of [
      ".openbot-upstream.json",
      "Dockerfile.railway",
      "config/openbot-runtime.json",
      "config/openbot-release/release-manifest.json.signed",
    ]) {
      mkdirSync(
        join(
          cwd,
          path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".",
        ),
        { recursive: true },
      );
      writeFileSync(join(cwd, path), "changed");
      const previous = git("rev-parse", "HEAD");
      git("add", path);
      git("commit", "-qm", "runtime input");
      expect(check(previous)).toEqual({ code: 0, selected: "required=true" });
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
