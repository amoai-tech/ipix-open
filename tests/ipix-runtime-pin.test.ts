import { expect, setDefaultTimeout, test } from "bun:test";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

const root = resolve(import.meta.dir, "..");
function copyFixture(cwd: string) {
  for (const path of [
    "package.json",
    "bun.lock",
    "extension/package.json",
    "management-agent/package.json",
    "release-policy.json",
    "backend-images.env",
    ".openbot-upstream.json",
    "Dockerfile.railway",
    "Dockerfile.railway.dockerignore",
    "config/openbot-runtime.json",
    "config/openbot-release",
    "docs/cosign.pub",
    "scripts/verify-ipix-release-pin.sh",
    "scripts/gh.sh",
    "scripts/retry.sh",
    "scripts/generate-app-config.ts",
    "shared/harnesses.json",
    "shared/harnesses.ts",
    "shared/model-lock.json",
    // The files the dockerignore names, which the verifier requires to be tracked.
    ...readFileSync(join(root, "Dockerfile.railway.dockerignore"), "utf8")
      .split("\n")
      .filter((line) => /^!(app\/src|shared)\//.test(line))
      .map((line) => line.slice(1)),
  ]) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    cpSync(join(root, path), join(cwd, path), { recursive: true });
  }
}

function createFixture(cwd: string, legacyBase = false) {
  const globalConfig = join(cwd, "fixture.gitconfig");
  writeFileSync(globalConfig, "");
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: globalConfig,
    GIT_CONFIG_NOSYSTEM: "1",
  };
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(["git", ...args], {
      cwd,
      env,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (r.exitCode !== 0) throw new Error(r.stderr.toString());
    return r.stdout.toString().trim();
  };
  copyFixture(cwd);
  mkdirSync(join(cwd, "app/src"), { recursive: true });
  writeFileSync(join(cwd, "app/src/fixture.ts"), "export const x = 1;\n");
  git("init", "-q");
  git("config", "user.name", "CI fixture");
  git("config", "user.email", "ci@example.invalid");
  git("config", "commit.gpgsign", "false");
  const pinPath = join(cwd, "config/openbot-runtime.json");
  const originalPin = readFileSync(pinPath, "utf8");
  if (legacyBase) rmSync(pinPath);
  git("add", ".");
  git("commit", "-qm", "fixture baseline");
  if (legacyBase) writeFileSync(pinPath, originalPin);
  const base = git("rev-parse", "HEAD");
  const pin = JSON.parse(readFileSync(pinPath, "utf8"));
  pin.sourceBaseline.commit = base;
  writeFileSync(pinPath, JSON.stringify(pin));
  const sourcePath = join(cwd, ".openbot-upstream.json");
  const source = JSON.parse(readFileSync(sourcePath, "utf8"));
  source.upstreamCommit = base;
  writeFileSync(sourcePath, JSON.stringify(source));
  mkdirSync(join(cwd, "fixture-bin"));
  const gh = join(cwd, "fixture-bin/gh");
  // Signature verification itself is NOT mocked in release CI or local release evidence.
  // This fixture isolates the policy checks after a successful signature verification.
  writeFileSync(gh, "#!/bin/sh\nexit 0\n");
  chmodSync(gh, 0o755);
  const run = (baseSha?: string) =>
    Bun.spawnSync(
      ["bash", "scripts/verify-ipix-release-pin.sh", "--print-build-commit"],
      {
        cwd,
        env: {
          ...env,
          IPIX_RUNTIME_BASE_SHA: baseSha ?? "",
          PATH: `${join(cwd, "fixture-bin")}:${process.env.PATH}`,
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
  return { pin, pinPath, run, git };
}

test("artifact release verifier rejects changed signed pins", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-pin-"));
  try {
    const { pin, pinPath, run } = createFixture(cwd);
    const good = run();
    expect(good.stderr.toString()).not.toContain("Review local source delta");
    expect(good.exitCode).toBe(0);
    expect(good.stdout.toString().trim()).toBe(
      pin.releaseIdentityMode === "manifest"
        ? pin.releaseSourceCommit
        : pin.imageBuildCommit,
    );
    // Preserve syntax so the signed-value checks, not only input validation, reject the pin.
    const flipLastHex = (value: string) =>
      value.slice(0, -1) + (value.endsWith("0") ? "1" : "0");
    const mismatches = {
      sourceSha256: flipLastHex(pin.sourceSha256),
      image: flipLastHex(pin.image),
      releaseSourceCommit: flipLastHex(pin.releaseSourceCommit),
      migrationTo: "0226_different_migration",
    };
    const dockerfile = join(cwd, "Dockerfile.railway");
    const original = readFileSync(dockerfile, "utf8");
    for (const [key, value] of Object.entries(mismatches)) {
      writeFileSync(pinPath, JSON.stringify({ ...pin, [key]: value }));
      // Keep the build inputs consistent with the altered pin so only the
      // authenticated manifest, not an unrelated Dockerfile mismatch, rejects it.
      writeFileSync(
        dockerfile,
        key === "sourceSha256" || key === "image"
          ? original.replace(pin[key], value)
          : original,
      );
      expect(run().exitCode).not.toBe(0);
    }
    writeFileSync(dockerfile, original);
    writeFileSync(pinPath, JSON.stringify(pin));
    expect(run().exitCode).toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("artifact release verifier rejects a floating build frontend and unsigned overrides", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-pin-"));
  try {
    const { run } = createFixture(cwd);
    expect(run().exitCode).toBe(0);
    const dockerfile = join(cwd, "Dockerfile.railway");
    const original = readFileSync(dockerfile, "utf8");
    writeFileSync(dockerfile, `${original}\nENV OPENBOT_BUILD_COMMIT=fake\n`);
    expect(run().exitCode).not.toBe(0);
    writeFileSync(dockerfile, original);
    writeFileSync(
      dockerfile,
      original.replace(/^# syntax=.*$/m, "# syntax=docker/dockerfile:1"),
    );
    expect(run().exitCode).not.toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("artifact release verifier rejects omitted local source changes", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-pin-"));
  try {
    const { run } = createFixture(cwd);
    expect(run().exitCode).toBe(0);
    writeFileSync(join(cwd, "app/src/fixture.ts"), "export const x = 2;\n");
    expect(run().exitCode).not.toBe(0);
    writeFileSync(join(cwd, "app/src/fixture.ts"), "export const x = 1;\n");
    writeFileSync(join(cwd, "shared/model-lock.json"), "{}");
    expect(run().exitCode).not.toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("artifact release verifier lets only the named iPix files differ from the release", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-overlay-"));
  try {
    const { run } = createFixture(cwd);
    const list = join(cwd, "Dockerfile.railway.dockerignore");
    const original = readFileSync(list, "utf8");
    const screen = "app/src/routes/_authed/$ipix.tsx";
    const write = (path: string) => {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), "export const added = 1;\n");
      Bun.spawnSync(["git", "add", path], { cwd });
    };
    write(screen);
    expect(run().exitCode).not.toBe(0);
    writeFileSync(list, `${original}!${screen}\n`);
    expect(run().exitCode).toBe(0);
    // Naming one file admits no other.
    write("app/src/routes/_authed/other.tsx");
    expect(run().exitCode).not.toBe(0);
    Bun.spawnSync(["git", "rm", "-qf", "app/src/routes/_authed/other.tsx"], {
      cwd,
    });
    expect(run().exitCode).toBe(0);
    // The approval formatter may differ while it is named, and only then.
    const formatter = join(cwd, "shared/tool-name.ts");
    const shipped = readFileSync(formatter, "utf8");
    writeFileSync(formatter, `${shipped}\nexport const added = 1;\n`);
    expect(run().exitCode).toBe(0);
    writeFileSync(
      list,
      `${original.replace("!shared/tool-name.ts\n", "")}!${screen}\n`,
    );
    expect(run().exitCode).not.toBe(0);
    writeFileSync(formatter, shipped);
    writeFileSync(list, `${original}!${screen}\n`);
    expect(run().exitCode).toBe(0);
    // Of the shared code, only the approval formatter may differ, not a neighbour.
    write("shared/other.ts");
    expect(run().exitCode).not.toBe(0);
    writeFileSync(list, `${original}!${screen}\n!shared/other.ts\n`);
    expect(run().exitCode).not.toBe(0);
    Bun.spawnSync(["git", "rm", "-qf", "shared/other.ts"], { cwd });
    // Nothing wider than one tracked file under app/src may be named.
    writeFileSync(join(cwd, "app/src/untracked.ts"), "export const x = 1;\n");
    for (const wide of [
      "app/src/routes",
      "app/src/routes/_authed/*.tsx",
      "app/**",
      "**/*.ts",
      "app",
      "app/public/logo.svg",
      "app/src/untracked.ts",
      "app/src/missing.ts",
    ]) {
      writeFileSync(list, `${original}!${screen}\n!${wide}\n`);
      const refused = run();
      expect(refused.exitCode).not.toBe(0);
      expect(refused.stderr.toString()).toContain("must name single files");
    }
    writeFileSync(list, `${original}  !${screen}\n`);
    const indented = run();
    expect(indented.exitCode).not.toBe(0);
    expect(indented.stderr.toString()).toContain("starting with !");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

function addAlternativePredecessors(
  cwd: string,
  pin: ReturnType<typeof createFixture>["pin"],
  run: ReturnType<typeof createFixture>["run"],
  base: string,
) {
  // Only this mocked-signature fixture declares alternative supported inputs.
  // Production manifests and their signatures are never modified.
  const manifestPath = join(
    cwd,
    "config/openbot-release/release-manifest.json.signed",
  );
  const signed = JSON.parse(readFileSync(manifestPath, "utf8"));
  const otherVersion =
    pin.previousRuntimeVersion === "v0.0.1" ? "v0.0.0" : "v0.0.1";
  const otherMigration = "0000_fixture_alternative";
  signed.upgrade.fromVersions = [pin.previousRuntimeVersion];
  signed.compatibility.database.from = [pin.migrationFrom];
  writeFileSync(manifestPath, JSON.stringify(signed));
  expect(run(base).exitCode).toBe(0);
  signed.upgrade.fromVersions = [pin.previousRuntimeVersion, otherVersion];
  signed.compatibility.database.from = [pin.migrationFrom, otherMigration];
  writeFileSync(manifestPath, JSON.stringify(signed));
  expect(run(base).exitCode).toBe(0);
  return { otherVersion, otherMigration };
}

test("runtime transition must match the actual PR base, not an older source baseline", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-transition-"));
  try {
    const { pin, pinPath, run, git } = createFixture(cwd);
    const previous = {
      ...pin,
      version: pin.previousRuntimeVersion,
      migrationTo: pin.migrationFrom,
    };
    writeFileSync(pinPath, JSON.stringify(previous));
    git("add", "config/openbot-runtime.json");
    git("commit", "-qm", "previous runtime");
    const base = git("rev-parse", "HEAD");
    writeFileSync(pinPath, JSON.stringify(pin));
    expect(run(base).exitCode).toBe(0);
    const { otherVersion, otherMigration } = addAlternativePredecessors(
      cwd,
      pin,
      run,
      base,
    );
    writeFileSync(
      pinPath,
      JSON.stringify({ ...pin, previousRuntimeVersion: otherVersion }),
    );
    expect(run(base).exitCode).not.toBe(0);
    writeFileSync(
      pinPath,
      JSON.stringify({ ...pin, migrationFrom: otherMigration }),
    );
    expect(run(base).exitCode).not.toBe(0);
    const missingPrevious = { ...pin };
    delete missingPrevious.previousRuntimeVersion;
    writeFileSync(pinPath, JSON.stringify(missingPrevious));
    expect(run(base).exitCode).not.toBe(0);
    writeFileSync(pinPath, JSON.stringify(pin));
    expect(run(base).exitCode).toBe(0);
    rmSync(pinPath);
    expect(run(base).exitCode).not.toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("runtime verifier rejects an unrelated base but accepts an ancestor without a legacy pin", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-base-"));
  try {
    const { pin, run, git } = createFixture(cwd, true);
    const base = git("rev-parse", "HEAD");
    const good = run(base);
    expect(good.exitCode).toBe(0);
    expect(good.stdout.toString().trim()).toBe(
      pin.releaseIdentityMode === "manifest"
        ? pin.releaseSourceCommit
        : pin.imageBuildCommit,
    );
    const unrelated = git("commit-tree", "HEAD^{tree}", "-m", "unrelated root");
    expect(unrelated).not.toBe(base);
    expect(run(unrelated).exitCode).not.toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

function rejectInvalidDockerfileIdentity(
  dockerfile: string,
  base: string,
  adapted: string,
  identity: string,
  sourceCommit: string,
  run: () => { exitCode: number | null },
) {
  for (const bad of [
    base,
    adapted.replace(identity, identity.replace(sourceCommit, "a".repeat(40))),
    adapted.replace(
      identity,
      identity.replace(
        /OPENBOT_BUILD_VERSION=\S+/,
        "OPENBOT_BUILD_VERSION=v0.0.0",
      ),
    ),
    adapted.replace(identity, identity.replace(/ OPENBOT_BUILD_COMMIT=.*/, "")),
    adapted.replace(
      identity,
      identity.replace(/OPENBOT_BUILD_VERSION=\S+ /, ""),
    ),
    `${adapted}\n${identity}\n`,
    `${adapted}\nENV OPENBOT_BUILD_CHANNEL=other\n`,
    `${adapted.replace(identity, "")}\n${identity}\n`,
  ]) {
    writeFileSync(dockerfile, bad);
    expect(run().exitCode).not.toBe(0);
  }
}

function adaptManifestIdentity(
  base: string,
  image: string,
  version: string,
  sourceCommit: string,
) {
  const identity = `ENV OPENBOT_BUILD_VERSION=${version} OPENBOT_BUILD_COMMIT=${sourceCommit}`;
  const adapted = base.replace(
    `FROM ${image}\n`,
    `FROM ${image}\n${identity}\n`,
  );
  return { identity, adapted };
}

test("manifest-based identity accepts only the authenticated version and public commit", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-manifest-identity-"));
  try {
    const { pin, pinPath, run } = createFixture(cwd);
    const dockerfile = join(cwd, "Dockerfile.railway");
    const original = readFileSync(dockerfile, "utf8");
    const base = original.replace(/^ENV OPENBOT_BUILD_VERSION=.*\n/gm, "");
    const manifestPin = {
      ...pin,
      releaseIdentityMode: "manifest",
      imageBuildCommit: null,
    };
    const { identity, adapted } = adaptManifestIdentity(
      base,
      pin.image,
      pin.version,
      pin.releaseSourceCommit,
    );
    writeFileSync(pinPath, JSON.stringify(manifestPin));
    writeFileSync(dockerfile, adapted);
    const good = run();
    expect(good.exitCode).toBe(0);
    expect(good.stdout.toString().trim()).toBe(pin.releaseSourceCommit);
    rejectInvalidDockerfileIdentity(
      dockerfile,
      base,
      adapted,
      identity,
      pin.releaseSourceCommit,
      run,
    );
    writeFileSync(dockerfile, adapted);
    for (const bad of [
      { ...manifestPin, imageBuildCommit: "a".repeat(40) },
      { ...manifestPin, releaseIdentityMode: "unknown" },
      {
        ...manifestPin,
        releaseIdentityMode: "baked",
        imageBuildCommit: pin.releaseSourceCommit,
      },
    ]) {
      writeFileSync(pinPath, JSON.stringify(bad));
      expect(run().exitCode).not.toBe(0);
    }
    writeFileSync(pinPath, JSON.stringify(manifestPin));
    expect(run().exitCode).toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
