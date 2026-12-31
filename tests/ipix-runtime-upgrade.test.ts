import { expect, setDefaultTimeout, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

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
      // An outside action is pinned to a commit; this repository's own (`$/`) runs at this commit.
      if (step.uses)
        expect(step.uses).toMatch(
          /@[0-9a-f]{40}$|^\$\/\.github\/actions\/[a-z-]+$/,
        );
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
  expect(privileged[0]?.run).toContain("bash scripts/gh.sh pr create");
  expect(privileged[0]?.run).toContain("bash scripts/gh.sh pr list");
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

test("generator supports version-neutral vendor images but refuses partial and duplicate identity", () => {
  withFixture("ipix-runtime-neutral-", (cwd, env) => {
    const { snapshot, run } = generatorFixture(cwd, env);
    const before = snapshot();
    const imagePath = join(cwd, "target/image.json");
    const image = JSON.parse(readFileSync(imagePath, "utf8"));
    const baked: string[] = image.config.Env;
    const neutral = baked.filter(
      (v) =>
        !v.startsWith("OPENBOT_BUILD_VERSION=") &&
        !v.startsWith("OPENBOT_BUILD_COMMIT="),
    );
    for (const values of [
      [...neutral, `OPENBOT_BUILD_VERSION=${tag}`],
      [...neutral, `OPENBOT_BUILD_COMMIT=${wrongSha}`],
      [...baked, `OPENBOT_BUILD_COMMIT=${wrongSha}`],
      [...neutral, "OPENBOT_BUILD_CHANNEL=other"],
    ]) {
      image.config.Env = values;
      writeFileSync(imagePath, JSON.stringify(image));
      expect(run().exitCode).not.toBe(0);
      expect(snapshot()).toEqual(before);
    }
    image.config.Env = neutral;
    writeFileSync(imagePath, JSON.stringify(image));
    const result = run();
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
    const after = snapshot();
    const pin = JSON.parse(after[0]!);
    expect(pin.releaseIdentityMode).toBe("manifest");
    expect(pin.imageBuildCommit).toBeNull();
    expect(after[1]).toContain(
      "ENV OPENBOT_BUILD_VERSION=" +
        tag +
        " OPENBOT_BUILD_COMMIT=" +
        pin.releaseSourceCommit,
    );
  });
});

test("subsequent upgrades replace the prior manifest identity rather than accumulating overrides", () => {
  withFixture("ipix-runtime-neutral-predecessor-", (cwd, env) => {
    const { snapshot, run } = generatorFixture(cwd, env);
    const before = snapshot();
    const pin = JSON.parse(before[0]!);
    pin.releaseIdentityMode = "manifest";
    pin.imageBuildCommit = null;
    pin.releaseSourceCommit = wrongSha;
    writeFileSync(
      join(cwd, "config/openbot-runtime.json"),
      JSON.stringify(pin),
    );
    const previousIdentity =
      "ENV OPENBOT_BUILD_VERSION=" +
      priorTag +
      " OPENBOT_BUILD_COMMIT=" +
      wrongSha;
    writeFileSync(
      join(cwd, "Dockerfile.railway"),
      `${before[1]! + previousIdentity}\n`,
    );
    const imagePath = join(cwd, "target/image.json");
    const image = JSON.parse(readFileSync(imagePath, "utf8"));
    image.config.Env = image.config.Env.filter(
      (v: string) =>
        !v.startsWith("OPENBOT_BUILD_VERSION=") &&
        !v.startsWith("OPENBOT_BUILD_COMMIT="),
    );
    writeFileSync(imagePath, JSON.stringify(image));
    const result = run();
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
    const after = snapshot();
    const candidate = JSON.parse(after[0]!);
    expect(after[1]!.match(/^ENV OPENBOT_BUILD_VERSION=.*$/gm)).toEqual([
      "ENV OPENBOT_BUILD_VERSION=" +
        tag +
        " OPENBOT_BUILD_COMMIT=" +
        candidate.releaseSourceCommit,
    ]);
    expect(after[1]).not.toContain(previousIdentity);
  });
});

function installImageIdentityDockerFixture(cwd: string) {
  const docker = join(cwd, "bin/docker");
  writeFileSync(
    docker,
    [
      "#!/bin/bash",
      "set -euo pipefail",
      'case "$*" in',
      '  "run "*"find config/ipix -type f"*) cat "$FIXTURE_DIR/image-files.txt" ;;',
      '  "pull "*|"build "*|"run "*) ;;',
      '  "image inspect "*".Config.Entrypoint"*) echo \'["/init"]\' ;;',
      '  "image inspect "*".Config.Env"*)',
      '    if [[ "$3" == ipix-railway-check:local ]]; then cat "$FIXTURE_DIR/final.json"; else cat "$FIXTURE_DIR/vendor.json"; fi ;;',
      "  *) exit 99 ;;",
      "esac",
    ].join("\n"),
  );
  chmodSync(docker, 0o755);
}

function createImageIdentityFixture(cwd: string, env: Record<string, string>) {
  mkdirSync(join(cwd, "config"));
  const pinPath = join(cwd, "config/openbot-runtime.json");
  const vendor = `ghcr.io/copilotkit/openbot@sha256:${"a".repeat(64)}`;
  const commit = wrongSha;
  writeFileSync(
    join(cwd, "Dockerfile.railway"),
    `# OpenBot ${tag}, fixture\nFROM ${vendor}\n`,
  );
  // Fixture isolates the OCI checks. The actual build/run remains a separate CI gate.
  const imageSmoke = join(cwd, "scripts/check-ipix-railway-image.sh");
  writeFileSync(imageSmoke, read("scripts/check-ipix-railway-image.sh"));
  mkdirSync(join(cwd, "config/ipix"));
  writeFileSync(join(cwd, "config/ipix/brand.yaml"), "name: fixture\n");
  writeFileSync(join(cwd, "image-files.txt"), "config/ipix/brand.yaml\n");
  const overlays = ["app/src/screen.tsx", "shared/tool-name.ts"];
  for (const path of overlays) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), "export const x = 1;\n");
  }
  writeFileSync(
    join(cwd, "Dockerfile.railway.dockerignore"),
    overlays.map((path) => `!${path}\n`).join(""),
  );
  const git = (args: string[]) => {
    const result = Bun.spawnSync(["git", ...args], { cwd, env });
    expect(result.exitCode).toBe(0);
  };
  git(["init", "-q"]);
  git([
    "add",
    "config",
    "Dockerfile.railway",
    "Dockerfile.railway.dockerignore",
    ...overlays,
    "scripts/check-ipix-railway-image.sh",
  ]);
  git([
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "fixture",
  ]);
  installImageIdentityDockerFixture(cwd);
  return { pinPath, vendor, commit };
}

function invalidManifestImageEnvironments(
  neutral: string[],
  final: string[],
  commit: string,
): [string[], string[]][] {
  return [
    [final, final],
    [neutral, neutral],
    [
      neutral,
      [
        ...neutral,
        "OPENBOT_BUILD_VERSION=v0.0.0",
        `OPENBOT_BUILD_COMMIT=${commit}`,
      ],
    ],
    [
      neutral,
      [
        ...neutral,
        `OPENBOT_BUILD_VERSION=${tag}`,
        `OPENBOT_BUILD_COMMIT=${"a".repeat(40)}`,
      ],
    ],
    [neutral, [...final, `OPENBOT_BUILD_COMMIT=${"a".repeat(40)}`]],
    [neutral, [...final, "OPENBOT_BUILD_CHANNEL=other"]],
  ];
}

test("image smoke independently validates original and branded image identity", () => {
  withFixture("ipix-image-identity-", (cwd, env) => {
    const { pinPath, vendor, commit } = createImageIdentityFixture(cwd, env);
    const neutral = [
      "OPENBOT_BUILD_DISTRIBUTION_ID=CopilotKit/OpenBot",
      "OPENBOT_BUILD_REPOSITORY=CopilotKit/OpenBot",
      "OPENBOT_BUILD_CHANNEL=stable",
    ];
    const final = [
      ...neutral,
      `OPENBOT_BUILD_VERSION=${tag}`,
      `OPENBOT_BUILD_COMMIT=${commit}`,
    ];
    // The generator fixture is not needed: this fixture only checks OCI metadata.
    const save = (original: string[], derivative: string[]) => {
      writeFileSync(join(cwd, "vendor.json"), JSON.stringify(original));
      writeFileSync(join(cwd, "final.json"), JSON.stringify(derivative));
    };
    const run = () => {
      const staged = runShell(
        cwd,
        env,
        "git add config/openbot-runtime.json && git -c user.name=Fixture -c user.email=fixture@example.invalid commit -qm pin --allow-empty",
      );
      expect(staged.exitCode).toBe(0);
      return runShell(cwd, env, "bash scripts/check-ipix-railway-image.sh");
    };
    writeFileSync(
      pinPath,
      JSON.stringify({
        version: tag,
        image: vendor,
        releaseIdentityMode: "manifest",
        imageBuildCommit: null,
        releaseSourceCommit: commit,
      }),
    );
    save(neutral, final);
    expect(run().exitCode).toBe(0);
    // Every file iPix lays over the release is a reviewed input, wherever it sits.
    for (const path of ["app/src/screen.tsx", "shared/tool-name.ts"]) {
      const original = readFileSync(join(cwd, path), "utf8");
      writeFileSync(join(cwd, path), "export const x = 2;\n");
      const result = run();
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString()).toContain("Build inputs differ");
      writeFileSync(join(cwd, path), original);
    }
    for (const inventory of [
      "",
      "config/ipix/brand.yaml\nconfig/ipix/extra.yaml\n",
    ]) {
      writeFileSync(join(cwd, "image-files.txt"), inventory);
      const result = run();
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString()).toContain(
        "Tenant package files differ from Git",
      );
    }
    writeFileSync(join(cwd, "image-files.txt"), "config/ipix/brand.yaml\n");
    for (const [original, derivative] of invalidManifestImageEnvironments(
      neutral,
      final,
      commit,
    )) {
      save(original, derivative);
      expect(run().exitCode).not.toBe(0);
    }
    writeFileSync(
      pinPath,
      JSON.stringify({
        version: tag,
        image: vendor,
        imageBuildCommit: commit,
      }),
    );
    save(final, final);
    expect(run().exitCode).toBe(0);
    save(neutral, final);
    expect(run().exitCode).not.toBe(0);
  });
});
