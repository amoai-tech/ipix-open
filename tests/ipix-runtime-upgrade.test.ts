import { expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  generatorFixture,
  priorMigration,
  priorTag,
  publicationFixture,
  runShell,
  tag,
  targetMigration,
  withFixture,
  wrongSha,
} from "./ipix-runtime-upgrade-fixtures";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
type Step = {
  id?: string;
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, string>;
  env?: Record<string, string>;
};
type Job = {
  if: string;
  environment?: string;
  needs?: string;
  permissions: Record<string, string>;
  steps: Step[];
};
const workflow = Bun.YAML.parse(
  read(".github/workflows/upstream-runtime-upgrade.yml"),
) as { permissions: Record<string, string>; jobs: Record<string, Job> };
const prepare = workflow.jobs.prepare!;
const publish = workflow.jobs.publish!;
const expression = (s: string) => ["$", "{{ ", s, " }}"].join("");

test("normal detector dispatches only the signed runtime action", () => {
  expect(read("scripts/ipix-upstream-check.ts")).toContain(
    'const workflow = "upstream-runtime-upgrade.yml"',
  );
  const legacy = Bun.YAML.parse(
    read(".github/workflows/upstream-upgrade.yml"),
  ) as { jobs: Record<string, Job> };
  expect(legacy.jobs.integrate?.if).toContain(
    "vars.OPENBOT_FULL_SOURCE_UPGRADE == 'true'",
  );
});

test("runtime preparation is read only; publication independently recomputes the tested tree", () => {
  expect(workflow.permissions).toEqual({ contents: "read" });
  expect(prepare.permissions).toEqual({ contents: "read" });
  expect(publish.permissions).toEqual({
    contents: "read",
    "pull-requests": "read",
  });
  expect(JSON.stringify(prepare)).not.toContain("secrets.");
  expect(publish.needs).toBe("prepare");
  expect(publish.environment).toBe("ipix-upstream-publish");
  expect(publish.if).toContain(
    "vars.OPENBOT_UPGRADE_PUBLISH_ISOLATED == 'true'",
  );
  for (const job of [prepare, publish]) {
    expect(job.if).toContain("github.ref == 'refs/heads/main'");
    for (const step of job.steps) {
      if (step.uses) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
      if (step.uses?.startsWith("actions/checkout@")) {
        expect(step.with?.ref).toBe(expression("github.sha"));
        expect(step.with?.["persist-credentials"]).toBe(false);
      }
    }
    expect(
      job.steps.some((s) =>
        s.run?.includes("bash scripts/prepare-ipix-runtime.sh"),
      ),
    ).toBe(true);
  }
});

test("publication mints a scoped App token only after independent verification", () => {
  const independent = publish.steps.findIndex((s) =>
    s.run?.includes('test "$(git write-tree)" = "$EXPECTED_TREE"'),
  );
  const token = publish.steps.findIndex((s) =>
    s.uses?.startsWith("actions/create-github-app-token@"),
  );
  expect(independent).toBeGreaterThanOrEqual(0);
  expect(token).toBeGreaterThan(independent);
  expect(publish.steps[token]?.with).toMatchObject({
    "permission-contents": "write",
    "permission-pull-requests": "write",
  });
  expect(publish.steps[token]?.with).not.toHaveProperty("permission-workflows");
  const privileged = publish.steps.filter(
    (s) => s.env?.GH_TOKEN === expression("steps.app-token.outputs.token"),
  );
  expect(privileged).toHaveLength(1);
  expect(privileged[0]?.run).toContain("gh pr create");
  expect(privileged[0]?.run).toContain("gh pr list");
  expect(privileged[0]?.run).toContain(
    'test "$(git write-tree)" = "$EXPECTED_TREE"',
  );
  for (const step of publish.steps) {
    expect(step.run ?? "").not.toMatch(
      /bun (install|test|run)|docker (run|build)|gh pr merge|railway (up|deploy)/,
    );
    expect(step.uses ?? "").not.toContain("download-artifact");
  }
});

test("generator rejects malformed arguments before any network or candidate change", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-invalid-"));
  try {
    const marker = join(cwd, "unexpected-command");
    for (const name of ["curl", "git", "gh", "cosign", "docker"]) {
      const file = join(cwd, name);
      writeFileSync(
        file,
        '#!/bin/sh\nprintf invoked > "$FIXTURE_MARKER"\nexit 99\n',
      );
      chmodSync(file, 0o755);
    }
    for (const args of [
      ["v1.2.14-rc.1", "a".repeat(40)],
      ["v1.2.14", "not-a-commit"],
      ["v1.2.14;echo bad", "a".repeat(40)],
    ]) {
      const result = Bun.spawnSync(
        ["/bin/bash", "scripts/prepare-ipix-runtime.sh", ...args],
        {
          cwd: fileURLToPath(new URL("..", import.meta.url)),
          env: {
            ...process.env,
            PATH: `${cwd}:${process.env.PATH}`,
            FIXTURE_MARKER: marker,
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      expect(result.exitCode).not.toBe(0);
      expect(result.stdout.toString()).not.toContain("PASS");
      expect(existsSync(marker)).toBe(false);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

const stepRun = (name: string) => {
  const step = publish.steps.find((s) => s.name === name);
  if (!step?.run) throw new Error(`Missing publish step: ${name}`);
  return step.run;
};

function assertDuplicatePullsRejected(
  cwd: string,
  env: Record<string, string>,
  preflight: string,
  publishStep: string,
  events: () => string,
) {
  for (const pull of [
    {
      headRefName: "upgrade/upstream-v1.2.15",
      title: "Other",
      url: "fixture",
    },
    {
      headRefName: "feature/other",
      title: "Upgrade iPix OpenBot runtime",
      url: "fixture",
    },
  ]) {
    writeFileSync(join(cwd, "pulls.json"), JSON.stringify([pull]));
    expect(runShell(cwd, env, preflight).exitCode).not.toBe(0);
    expect(
      runShell(cwd, { ...env, GH_TOKEN: "fixture-app-token" }, publishStep)
        .exitCode,
    ).not.toBe(0);
    expect(events()).toBe("");
  }
}

test("publisher refuses stale main, wrong tree and duplicate PRs before App token mint", () => {
  withFixture("ipix-runtime-publisher-", (cwd, env) => {
    publicationFixture(cwd);
    const preflight = stepRun(
      "Independently regenerate and verify the prepared tree",
    );
    const publishStep = stepRun("Publish exactly one reviewed-input PR");
    const events = () => readFileSync(join(cwd, "events"), "utf8");
    expect(runShell(cwd, env, preflight).exitCode).toBe(0);
    for (const change of [
      { FIXTURE_MAIN: wrongSha },
      { FIXTURE_TREE: wrongSha },
      { FIXTURE_HEAD: wrongSha },
    ]) {
      expect(runShell(cwd, { ...env, ...change }, preflight).exitCode).not.toBe(
        0,
      );
      expect(events()).toBe("");
    }
    assertDuplicatePullsRejected(cwd, env, preflight, publishStep, events);
    writeFileSync(join(cwd, "pulls.json"), "[]");
    for (const change of [
      { FIXTURE_MAIN: wrongSha },
      { FIXTURE_TREE: wrongSha },
    ]) {
      expect(
        runShell(
          cwd,
          { ...env, ...change, GH_TOKEN: "fixture-app-token" },
          publishStep,
        ).exitCode,
      ).not.toBe(0);
      expect(events()).toBe("");
    }
  });
});

test("publication retries after an orphaned push without overwriting it or duplicating an open PR", () => {
  withFixture("ipix-runtime-retry-", (cwd, env) => {
    publicationFixture(cwd);
    const run = stepRun("Publish exactly one reviewed-input PR");
    const first = {
      ...env,
      GH_TOKEN: "fixture-app-token",
      FIXTURE_CREATE_FAIL: "1",
    };
    const second = {
      ...env,
      GH_TOKEN: "fixture-app-token",
      GITHUB_RUN_ATTEMPT: "2",
    };
    expect(runShell(cwd, first, run).exitCode).not.toBe(0);
    expect(runShell(cwd, second, run).exitCode).toBe(0);
    const events = readFileSync(join(cwd, "events"), "utf8");
    expect(events).toContain(
      "push HEAD:refs/heads/upgrade/upstream-runtime-v1.2.14-42-1",
    );
    expect(events).toContain(
      "push HEAD:refs/heads/upgrade/upstream-runtime-v1.2.14-42-2",
    );
    expect(events.match(/^create$/gm)).toHaveLength(2);
    writeFileSync(
      join(cwd, "pulls.json"),
      JSON.stringify([
        {
          headRefName: "upgrade/upstream-runtime-v1.2.14-42-2",
          title: "Upgrade",
          url: "fixture",
        },
      ]),
    );
    expect(
      runShell(cwd, { ...second, GITHUB_RUN_ATTEMPT: "3" }, run).exitCode,
    ).not.toBe(0);
    expect(readFileSync(join(cwd, "events"), "utf8")).toBe(events);
  });
});

test("generator prepares singleton predecessor release only after all checks pass", () => {
  withFixture("ipix-runtime-prepare-", (cwd, env) => {
    const { manifest, snapshot, run } = generatorFixture(cwd, env);
    const original = snapshot();
    const result = run();
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
    const current = snapshot();
    for (const [i, value] of original.entries())
      expect(current[i]).not.toBe(value);
    expect(JSON.parse(current[0]!)).toMatchObject({
      version: tag,
      previousRuntimeVersion: priorTag,
      migrationFrom: priorMigration,
      migrationTo: targetMigration,
      recovery: "restore-backup",
      managedMastraCore: "1.82.0",
      managedMastraCli: "1.38.0",
    });
    expect(JSON.parse(current[2]!)).toEqual(manifest);
  });
});

test("generator preserves every tracked input on download, signature, image, final verifier or Dockerfile failure", () => {
  withFixture("ipix-runtime-prepare-fail-", (cwd, env) => {
    const { snapshot, run } = generatorFixture(cwd, env);
    const before = snapshot();
    for (const override of [
      { FIXTURE_FAIL_CURL: "openbot-source.tar.gz" },
      { FIXTURE_FAIL_GH: "1" },
      { FIXTURE_FAIL_COSIGN: "1" },
      { FIXTURE_FAIL_DOCKER: "1" },
      { FIXTURE_FAIL_FINAL: "1" },
    ]) {
      const failed = run(override);
      expect(failed.exitCode).not.toBe(0);
      expect(failed.stderr.toString()).not.toContain("unbound variable");
      expect(snapshot()).toEqual(before);
    }
    writeFileSync(
      join(cwd, "Dockerfile.railway"),
      before[1]!.replace("ADD --checksum=", "ADD --unexpected="),
    );
    const badDockerfile = snapshot();
    const failed = run();
    expect(failed.exitCode).not.toBe(0);
    expect(failed.stderr.toString()).toContain("Unexpected Dockerfile input");
    expect(snapshot()).toEqual(badDockerfile);
  });
});

test("generator restores all originals if promotion fails after the first copy", () => {
  withFixture("ipix-runtime-promotion-", (cwd, env) => {
    const { snapshot, run } = generatorFixture(cwd, env);
    const before = snapshot();
    const cp = join(cwd, "bin/cp");
    writeFileSync(
      cp,
      '#!/bin/bash\nif [[ "$*" == *"/candidate/Dockerfile.railway Dockerfile.railway" ]]; then echo "fixture promotion failure" >&2; exit 77; fi\nexec /bin/cp "$@"\n',
    );
    chmodSync(cp, 0o755);
    const failed = run();
    expect(failed.exitCode).toBe(77);
    expect(failed.stderr.toString()).not.toContain("unbound variable");
    expect(failed.stderr.toString()).toContain("fixture promotion failure");
    expect(snapshot()).toEqual(before);
  });
});

test.each([
  ["restore-backup", false, true],
  ["restore-backup", true, true],
  ["restart-previous", true, true],
  ["restart-previous", false, false],
  ["previous-image", true, false],
] as const)(
  "recovery policy %s / rollback %s / accepted %s",
  (recovery, rollback, accepted) => {
    withFixture("ipix-runtime-recovery-", (cwd, env) => {
      const { manifest, saveManifest, run, snapshot } = generatorFixture(
        cwd,
        env,
      );
      manifest.upgrade.recovery = recovery;
      manifest.compatibility.database.rollbackCompatible = rollback;
      saveManifest();
      const before = snapshot();
      const result = run();
      if (accepted && result.exitCode !== 0)
        throw new Error(result.stderr.toString());
      expect(result.exitCode === 0).toBe(accepted);
      if (!accepted) expect(snapshot()).toEqual(before);
    });
  },
);
