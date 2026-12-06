import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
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
