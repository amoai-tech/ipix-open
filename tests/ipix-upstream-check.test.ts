import { expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as detector from "../scripts/ipix-upstream-check";
import { resolveUpstreamRepository } from "../scripts/ipix-upstream-repository";

const latest = { tag_name: "v1.2.11", draft: false, prerelease: false };
test("compares numeric stable versions, not strings", () => {
  expect(detector.upgradeDecision("1.2.7", latest, [], [])).toBe("dispatch");
  expect(detector.upgradeDecision("1.2.11", latest, [], [])).toBe("current");
  expect(detector.upgradeDecision("1.3.0", latest, [], [])).toBe("current");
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
  for (const name of ["integrate", "publish"]) {
    const job = upgrade[name]!;
    expect(job.env?.UPSTREAM_REPOSITORY).toBe(configured);
    const baseline = job.steps.find((step) =>
      step.run?.includes("bun scripts/ipix-upstream-repository.ts"),
    )?.run;
    expect(baseline).toBeDefined();
    expect(baseline).toContain("releases/tags/$UPSTREAM_TAG");
    expect(baseline).toContain("curl -q --fail");
    expect(baseline).toContain(".draft == false and .prerelease == false");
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
      cwd: new URL("..", import.meta.url).pathname,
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

test("provenance gate is required for same-repository upgrade PRs and merge groups", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  ) as {
    jobs: Record<
      string,
      { if?: string; steps: { env?: Record<string, string>; run?: string }[] }
    >;
  };
  const condition = workflow.jobs["ipix-release-pin"]?.if;
  expect(condition).toContain("github.event_name == 'pull_request'");
  expect(condition).toContain("github.event_name == 'merge_group'");
  expect(condition).toContain("head.repo.full_name == github.repository");
  expect(condition).toContain(
    "startsWith(github.head_ref, 'upgrade/upstream-')",
  );
  const pin = workflow.jobs["ipix-release-pin"]?.steps.find((step) =>
    step.run?.includes("verify-ipix-release-pin.sh"),
  );
  expect(pin?.run).toContain('git merge-base --is-ancestor "$MERGE_BASE" HEAD');
  expect(pin?.run).toContain(
    'git diff --quiet "$MERGE_BASE" HEAD -- .openbot-upstream.json',
  );
  expect(pin?.run).toContain('[[ "$status" == 1 ]]');
  expect(pin?.env?.GH_TOKEN).toBeUndefined();
  const verify = workflow.jobs.verify?.steps.find(
    (step) => step.env?.RELEASE_PIN_REQUIRED,
  );
  expect(verify?.env?.RELEASE_PIN_REQUIRED).toBe(
    ["$", "{{ ", condition, " }}"].join(""),
  );
  expect(verify?.run).toContain(
    '[ "$RELEASE_PIN_REQUIRED" = true ] && [ "$RELEASE_PIN" != success ]',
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

test("merge group verifies changed upstream pins and rejects bad or missing base", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  ) as { jobs: Record<string, { steps: { run?: string }[] }> };
  const run = workflow.jobs["ipix-release-pin"]!.steps.find((step) =>
    step.run?.includes("verify-ipix-release-pin.sh"),
  )!.run!;
  const cwd = mkdtempSync(join(tmpdir(), "ipix-queue-test-"));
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
    writeFileSync(join(cwd, ".openbot-upstream.json"), "baseline");
    mkdirSync(join(cwd, "scripts"));
    writeFileSync(join(cwd, "scripts/verify-ipix-release-pin.sh"), "exit 17\n");
    git("add", ".");
    git("commit", "-qm", "base");
    const base = git("rev-parse", "HEAD");
    const check = (event: string, mergeBase: string) =>
      Bun.spawnSync(["bash", "-c", run], {
        cwd,
        env: {
          ...process.env,
          GITHUB_EVENT_NAME: event,
          MERGE_BASE: mergeBase,
        },
        stdout: "pipe",
        stderr: "pipe",
      }).exitCode;
    writeFileSync(join(cwd, "package.json"), "{}");
    git("add", ".");
    git("commit", "-qm", "ordinary change");
    expect(check("merge_group", base)).toBe(0);
    expect(check("merge_group", "")).not.toBe(0);
    expect(check("merge_group", "a".repeat(40))).not.toBe(0);
    expect(check("pull_request", "")).toBe(17);
    writeFileSync(join(cwd, ".openbot-upstream.json"), "upgrade");
    git("add", ".");
    git("commit", "-qm", "upgrade");
    expect(check("merge_group", base)).toBe(17);
    writeFileSync(join(cwd, "scripts/verify-ipix-release-pin.sh"), "exit 0\n");
    expect(check("merge_group", base)).toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
