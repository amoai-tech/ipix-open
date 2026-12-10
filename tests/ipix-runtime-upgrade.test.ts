import { expect, test } from "bun:test";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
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

const baseSha = "a".repeat(40);
const testedTree = "b".repeat(40);
const wrongSha = "c".repeat(40);
const tag = "v1.2.14";
const priorTag = "v1.2.12";
const priorMigration = "0226_close_moved_on_approvals";
const targetMigration = "0241_bot_browser_sign_ins_backfill";

function executable(path: string, body: string) {
  writeFileSync(path, `#!/bin/bash\nset -euo pipefail\n${body}\n`);
  chmodSync(path, 0o755);
}

function withFixture(
  prefix: string,
  run: (cwd: string, env: Record<string, string>) => void,
) {
  const cwd = mkdtempSync(join(tmpdir(), prefix));
  try {
    mkdirSync(join(cwd, "bin"));
    mkdirSync(join(cwd, "scripts"));
    const env = {
      PATH: `${cwd}/bin:${process.env.PATH}`,
      HOME: cwd,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      FIXTURE_DIR: cwd,
      GITHUB_REPOSITORY: "fixture/example",
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_RUN_ID: "42",
      GITHUB_RUN_ATTEMPT: "1",
      RUNNER_TEMP: cwd,
      BASE_SHA: baseSha,
      EXPECTED_TREE: testedTree,
      UPSTREAM_TAG: tag,
      UPSTREAM_COMMIT: baseSha,
      FIXTURE_MAIN: baseSha,
      FIXTURE_TREE: testedTree,
      FIXTURE_HEAD: baseSha,
      GH_TOKEN: "fixture-read-token",
      BASH_ENV: "/dev/null",
    };
    run(cwd, env);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const stepRun = (name: string) => {
  const step = publish.steps.find((s) => s.name === name);
  if (!step?.run) throw new Error(`Missing publish step: ${name}`);
  return step.run;
};

function runShell(cwd: string, env: Record<string, string>, script: string) {
  return Bun.spawnSync(["/bin/bash", "-c", script], {
    cwd,
    env,
    stdout: "pipe",
    stderr: "pipe",
  });
}

function publicationFixture(cwd: string) {
  // Execute the actual workflow steps against fake commands, never a real remote.
  executable(
    join(cwd, "bin/git"),
    [
      'case "$*" in',
      '  "rev-parse HEAD") echo "$FIXTURE_HEAD" ;;',
      '  "write-tree"|"rev-parse HEAD^{tree}") echo "$FIXTURE_TREE" ;;',
      '  "add -- "*|"diff --quiet"|"ls-files --others --exclude-standard") ;;',
      '  "-c user.name="*) echo commit >> "$FIXTURE_DIR/events" ;;',
      '  "push origin "*)',
      '    branch="$3"',
      '    echo "push $branch" >> "$FIXTURE_DIR/events"',
      `    marker="$FIXTURE_DIR/\${branch##*/}"`,
      '    test ! -e "$marker"',
      '    touch "$marker" ;;',
      "  *) exit 99 ;;",
      "esac",
    ].join("\n"),
  );
  executable(
    join(cwd, "bin/gh"),
    [
      'if [[ "$1 $2" == "api repos/fixture/example/git/ref/heads/main" ]]; then',
      '  echo "$FIXTURE_MAIN"',
      'elif [[ "$1 $2" == "pr list" ]]; then',
      `  jq -r "\${@: -1}" "$FIXTURE_DIR/pulls.json"`,
      'elif [[ "$1 $2" == "pr create" ]]; then',
      '  echo create >> "$FIXTURE_DIR/events"',
      `  test "\${FIXTURE_CREATE_FAIL:-0}" != 1`,
      "else exit 99; fi",
    ].join("\n"),
  );
  writeFileSync(join(cwd, "scripts/ipix-upstream-repository.ts"), "");
  executable(
    join(cwd, "scripts/prepare-ipix-runtime.sh"),
    'test "$GH_TOKEN" = fixture-read-token',
  );
  mkdirSync(join(cwd, "config"));
  writeFileSync(
    join(cwd, "config/openbot-runtime.json"),
    JSON.stringify({
      previousRuntimeVersion: priorTag,
      migrationFrom: priorMigration,
      migrationTo: targetMigration,
      recovery: "restore-backup",
    }),
  );
  writeFileSync(join(cwd, "pulls.json"), "[]");
  writeFileSync(join(cwd, "events"), "");
  // Use an inert local shim instead of invoking Bun in this shell fixture.
  executable(join(cwd, "bin/bun"), 'test "$GH_TOKEN" = fixture-read-token');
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

const assetPaths = [
  "config/openbot-runtime.json",
  "Dockerfile.railway",
  "config/openbot-release/release-manifest.json.signed",
  "config/openbot-release/release-provenance.sigstore.json.signed",
  "config/openbot-release/managed-mastra-provenance.jsonl.signed",
];
function generatorFixture(cwd: string, env: Record<string, string>) {
  const target = join(cwd, "target");
  mkdirSync(join(target, "openbot/agent-mastra"), { recursive: true });
  mkdirSync(join(cwd, "config/openbot-release"), { recursive: true });
  mkdirSync(join(cwd, "docs"));
  writeFileSync(join(cwd, "docs/cosign.pub"), "fixture");
  writeFileSync(
    join(target, "openbot/agent-mastra/bun.lock"),
    '    "@mastra/core": ["@mastra/core@1.82.0",\n    "mastra": ["mastra@1.38.0",\n',
  );
  const archive = join(target, "openbot-source.tar.gz");
  const tar = Bun.spawnSync(["tar", "-czf", archive, "-C", target, "openbot"], {
    env,
  });
  expect(tar.exitCode).toBe(0);
  const hash = new Bun.CryptoHasher("sha256")
    .update(readFileSync(archive))
    .digest("hex");
  const old = {
    version: priorTag,
    migrationTo: priorMigration,
    sourceSha256: "1".repeat(64),
    image: `ghcr.io/copilotkit/openbot@sha256:${"2".repeat(64)}`,
    sourceBaseline: { version: "v1.2.7", commit: wrongSha },
    managedMastraBun: "1.4.5",
  };
  const manifest = {
    version: tag,
    distribution: {
      channel: "stable",
      id: "CopilotKit/OpenBot",
      repository: "CopilotKit/OpenBot",
    },
    source: {
      upstreamRepository: "CopilotKit/openbot",
      modified: false,
      commit: baseSha,
      upstreamCommit: baseSha,
    },
    artifacts: {
      source: {
        url: `https://github.com/CopilotKit/OpenBot/releases/download/${tag}/openbot-source.tar.gz`,
        sha256: hash,
      },
      images: {
        openbot: {
          reference: `ghcr.io/copilotkit/openbot@sha256:${"3".repeat(64)}`,
        },
        "agent-mastra": {
          reference: `ghcr.io/copilotkit/openbot-agent-mastra@sha256:${"4".repeat(64)}`,
        },
      },
    },
    compatibility: {
      database: {
        from: [priorMigration],
        to: targetMigration,
        rollbackCompatible: false,
      },
    },
    upgrade: { fromVersions: [priorTag], recovery: "restore-backup" },
  };
  const manifestPath = join(target, "release-manifest.json");
  const saveManifest = () =>
    writeFileSync(manifestPath, JSON.stringify(manifest));
  saveManifest();
  writeFileSync(
    join(target, "release-provenance.sigstore.json"),
    "fixture bundle",
  );
  writeFileSync(
    join(target, "attestations.json"),
    JSON.stringify({ attestations: [{ bundle: { fixture: true } }] }),
  );
  writeFileSync(
    join(target, "release.json"),
    JSON.stringify({
      tag_name: tag,
      draft: false,
      prerelease: false,
      published_at: "fixture",
    }),
  );
  writeFileSync(
    join(target, "image.json"),
    JSON.stringify({
      os: "linux",
      architecture: "amd64",
      config: {
        Entrypoint: ["/init"],
        Env: [
          `OPENBOT_BUILD_VERSION=${tag}`,
          `OPENBOT_BUILD_COMMIT=${wrongSha}`,
          "OPENBOT_BUILD_DISTRIBUTION_ID=CopilotKit/OpenBot",
          "OPENBOT_BUILD_REPOSITORY=CopilotKit/OpenBot",
          "OPENBOT_BUILD_CHANNEL=stable",
        ],
      },
    }),
  );
  writeFileSync(join(cwd, assetPaths[0]!), JSON.stringify(old));
  writeFileSync(
    join(cwd, assetPaths[1]!),
    `# OpenBot ${old.version}, verified against the attested official release manifest.\nADD --checksum=sha256:${old.sourceSha256} https://github.com/CopilotKit/OpenBot/releases/download/${old.version}/openbot-source.tar.gz /tmp/openbot-source.tar.gz\nFROM ${old.image}\n`,
  );
  for (const path of assetPaths.slice(2))
    writeFileSync(join(cwd, path), "previous fixture");
  copyFileSync(
    new URL("../scripts/prepare-ipix-runtime.sh", import.meta.url),
    join(cwd, "scripts/prepare-ipix-runtime.sh"),
  );
  // Policy verification itself has a separate real-script fixture suite.
  // This shim checks the generator calls the final verifier before modifying files.
  executable(
    join(cwd, "scripts/verify-ipix-release-pin.sh"),
    `
if [[ "$1" == --candidate-dir ]]; then
  test -s "$2/config/openbot-runtime.json"
  test -s "$2/Dockerfile.railway"
  test "$(jq -r .version config/openbot-runtime.json)" = v1.2.12
  test "$(jq -r .version "$2/config/openbot-runtime.json")" = v1.2.14
  test "${"$"}{FIXTURE_FAIL_FINAL:-0}" != 1
fi
`,
  );
  executable(
    join(cwd, "bin/git"),
    String.raw`
case "$*" in
  "diff --quiet HEAD -- "*) ;;
  "rev-parse HEAD") echo "$BASE_SHA" ;;
  "ls-remote --exit-code "*) printf '%s\trefs/tags/%s\n' "$BASE_SHA" "$UPSTREAM_TAG" ;;
  *) exit 99 ;;
esac`,
  );
  executable(
    join(cwd, "bin/curl"),
    `
url= out=
while [[ $# -gt 0 ]]; do
  case "$1" in
    https://*) url="$1" ;;
    -o) shift; out="$1" ;;
  esac
  shift
done
case "$url" in
  */releases/tags/*) file=release.json ;;
  */attestations/*) file=attestations.json ;;
  */release-manifest.json) file=release-manifest.json ;;
  */release-provenance.sigstore.json) file=release-provenance.sigstore.json ;;
  */openbot-source.tar.gz) file=openbot-source.tar.gz ;;
  *) exit 99 ;;
esac
test "${"$"}{FIXTURE_FAIL_CURL:-}" != "$file"
if [[ -n "$out" ]]; then cp "$FIXTURE_DIR/target/$file" "$out"; else cat "$FIXTURE_DIR/target/$file"; fi`,
  );
  executable(
    join(cwd, "bin/gh"),
    `test "$1 $2" = "attestation verify"; test "\${FIXTURE_FAIL_GH:-0}" != 1`,
  );
  executable(
    join(cwd, "bin/cosign"),
    `test "$1" = verify; test "\${FIXTURE_FAIL_COSIGN:-0}" != 1`,
  );
  executable(
    join(cwd, "bin/docker"),
    String.raw`
test "${"$"}{FIXTURE_FAIL_DOCKER:-0}" != 1
case "$*" in
  *"--raw"*) printf '{"manifests":[{"digest":"sha256:%064d","platform":{"os":"linux","architecture":"amd64"}}]}\n' 0 ;;
  *"--format"*) cat "$FIXTURE_DIR/target/image.json" ;;
  *) exit 99 ;;
esac`,
  );
  const snapshot = () =>
    assetPaths.map((p) => readFileSync(join(cwd, p), "utf8"));
  const run = (override: Record<string, string> = {}) =>
    Bun.spawnSync(
      ["/bin/bash", "scripts/prepare-ipix-runtime.sh", tag, baseSha],
      { cwd, env: { ...env, ...override }, stdout: "pipe", stderr: "pipe" },
    );
  return { manifest, saveManifest, snapshot, run };
}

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
      expect(run(override).exitCode).not.toBe(0);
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
