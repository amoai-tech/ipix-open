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
  expect(publish.permissions).toEqual({ contents: "read" });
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
          cwd: new URL("..", import.meta.url).pathname,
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
