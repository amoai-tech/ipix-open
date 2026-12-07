import { expect, test } from "bun:test";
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

const root = resolve(import.meta.dir, "..");
test("artifact release verifier rejects changed pins, unsigned build overrides and omitted local UI", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-runtime-pin-"));
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(["git", ...args], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (r.exitCode !== 0) throw new Error(r.stderr.toString());
    return r.stdout.toString().trim();
  };
  try {
    for (const path of [
      "package.json",
      "bun.lock",
      "extension/package.json",
      "management-agent/package.json",
      "release-policy.json",
      "backend-images.env",
      ".openbot-upstream.json",
      "Dockerfile.railway",
      "config/openbot-runtime.json",
      "config/openbot-release",
      "docs/cosign.pub",
      "scripts/verify-ipix-release-pin.sh",
      "scripts/generate-app-config.ts",
      "shared/harnesses.json",
      "shared/harnesses.ts",
      "shared/model-lock.json",
    ]) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      cpSync(join(root, path), join(cwd, path), { recursive: true });
    }
    mkdirSync(join(cwd, "app/src"), { recursive: true });
    writeFileSync(join(cwd, "app/src/fixture.ts"), "export const x = 1;\n");
    git("init", "-q");
    git("config", "user.name", "CI fixture");
    git("config", "user.email", "ci@example.invalid");
    git("config", "commit.gpgsign", "false");
    git("add", ".");
    git("commit", "-qm", "fixture baseline");
    const base = git("rev-parse", "HEAD");
    const pinPath = join(cwd, "config/openbot-runtime.json");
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
    const run = () =>
      Bun.spawnSync(
        ["bash", "scripts/verify-ipix-release-pin.sh", "--print-build-commit"],
        {
          cwd,
          env: {
            ...process.env,
            PATH: join(cwd, "fixture-bin") + ":" + process.env.PATH,
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
    const good = run();
    expect(good.stderr.toString()).not.toContain("Review local source delta");
    expect(good.exitCode).toBe(0);
    expect(good.stdout.toString().trim()).toBe(pin.imageBuildCommit);
    for (const key of [
      "sourceSha256",
      "image",
      "migrationTo",
      "releaseSourceCommit",
    ] as const) {
      writeFileSync(pinPath, JSON.stringify({ ...pin, [key]: "wrong" }));
      expect(run().exitCode).not.toBe(0);
    }
    writeFileSync(pinPath, JSON.stringify(pin));
    const dockerfile = join(cwd, "Dockerfile.railway");
    const original = readFileSync(dockerfile, "utf8");
    writeFileSync(dockerfile, original + "\nENV OPENBOT_BUILD_COMMIT=fake\n");
    expect(run().exitCode).not.toBe(0);
    writeFileSync(dockerfile, original);
    writeFileSync(join(cwd, "app/src/fixture.ts"), "export const x = 2;\n");
    expect(run().exitCode).not.toBe(0);
    writeFileSync(join(cwd, "app/src/fixture.ts"), "export const x = 1;\n");
    writeFileSync(join(cwd, "shared/model-lock.json"), "{}");
    expect(run().exitCode).not.toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
