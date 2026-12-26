import { expect } from "bun:test";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseSha = "a".repeat(40);
const testedTree = "b".repeat(40);
export const wrongSha = "c".repeat(40);
export const tag = "v1.2.14";
export const priorTag = "v1.2.12";
export const priorMigration = "0226_close_moved_on_approvals";
export const targetMigration = "0241_bot_browser_sign_ins_backfill";

function executable(path: string, body: string) {
  writeFileSync(path, `#!/bin/bash\nset -euo pipefail\n${body}\n`);
  chmodSync(path, 0o755);
}

export function withFixture(
  prefix: string,
  run: (cwd: string, env: Record<string, string>) => void,
) {
  const cwd = mkdtempSync(join(tmpdir(), prefix));
  try {
    mkdirSync(join(cwd, "bin"));
    mkdirSync(join(cwd, "scripts"));
    // The real retry wrappers the scripts and workflow steps call (scripts/ci-downloads.test.ts).
    for (const wrapper of ["gh.sh", "retry.sh", "pull-image.sh"])
      copyFileSync(
        new URL(`../scripts/${wrapper}`, import.meta.url),
        join(cwd, "scripts", wrapper),
      );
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

export function runShell(
  cwd: string,
  env: Record<string, string>,
  script: string,
) {
  return Bun.spawnSync(["/bin/bash", "-c", script], {
    cwd,
    env,
    stdout: "pipe",
    stderr: "pipe",
  });
}

export function publicationFixture(cwd: string) {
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
  publicationGh(cwd);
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

function publicationGh(cwd: string) {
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
}

const assetPaths = [
  "config/openbot-runtime.json",
  "Dockerfile.railway",
  "config/openbot-release/release-manifest.json.signed",
  "config/openbot-release/release-provenance.sigstore.json.signed",
  "config/openbot-release/managed-mastra-provenance.jsonl.signed",
];
export function generatorFixture(cwd: string, env: Record<string, string>) {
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
  const old = previousRuntime();
  const manifest = fixtureManifest(hash);
  const manifestPath = join(target, "release-manifest.json");
  const saveManifest = () =>
    writeFileSync(manifestPath, JSON.stringify(manifest));
  saveManifest();
  writeReleaseFixtures(target);
  writePreviousInputs(cwd, old);
  installVerifier(cwd);
  installGeneratorGit(cwd);
  installGeneratorCurl(cwd);
  installGeneratorTools(cwd);
  const snapshot = () =>
    assetPaths.map((p) => readFileSync(join(cwd, p), "utf8"));
  const run = (override: Record<string, string> = {}) =>
    Bun.spawnSync(
      ["/bin/bash", "scripts/prepare-ipix-runtime.sh", tag, baseSha],
      { cwd, env: { ...env, ...override }, stdout: "pipe", stderr: "pipe" },
    );
  return { manifest, saveManifest, snapshot, run };
}

function previousRuntime() {
  return {
    version: priorTag,
    migrationTo: priorMigration,
    sourceSha256: "1".repeat(64),
    image: `ghcr.io/copilotkit/openbot@sha256:${"2".repeat(64)}`,
    sourceBaseline: { version: "v1.2.7", commit: wrongSha },
    managedMastraBun: "1.4.5",
  };
}

function fixtureManifest(hash: string) {
  return {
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
}

function writeReleaseFixtures(target: string) {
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
}

function writePreviousInputs(
  cwd: string,
  old: ReturnType<typeof previousRuntime>,
) {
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
}

function installVerifier(cwd: string) {
  // Policy verification itself has a separate real-script fixture suite.
  // This shim checks the generator calls the final verifier before modifying files.
  executable(
    join(cwd, "scripts/verify-ipix-release-pin.sh"),
    `
if [[ "$#" == 1 && "$1" == --print-build-commit ]]; then
  exit 0
elif [[ "$#" == 3 && "$1" == --candidate-dir && "$3" == --print-build-commit ]]; then
  test -s "$2/config/openbot-runtime.json"
  test -s "$2/Dockerfile.railway"
  test "$(jq -r .version config/openbot-runtime.json)" = v1.2.12
  test "$(jq -r .version "$2/config/openbot-runtime.json")" = v1.2.14
  test "${"$"}{FIXTURE_FAIL_FINAL:-0}" != 1
else
  echo "Unexpected verifier arguments" >&2
  exit 99
fi
`,
  );
}

function installGeneratorGit(cwd: string) {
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
}

function installGeneratorCurl(cwd: string) {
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
}

function installGeneratorTools(cwd: string) {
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
}
