import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
test("Renovate only opts in the managed Mastra Bun family and disables inherited automerge", () => {
  const config = JSON.parse(readFileSync(join(root, "renovate.json"), "utf8"));
  expect(config.enabledManagers).toEqual(["github-actions", "bun"]);
  expect(config.automerge).toBe(false);
  expect(config.dependencyDashboard.enabled).toBe(true);
  const [actions, deny, allow] = config.packageRules;
  expect(actions).toMatchObject({
    matchManagers: ["github-actions"],
    automerge: false,
  });
  expect(deny).toMatchObject({ matchManagers: ["bun"], enabled: false });
  expect(allow).toMatchObject({
    matchManagers: ["bun"],
    matchFileNames: ["agent-mastra/package.json", "agent-mastra/bun.lock"],
    matchPackageNames: ["mastra", "@mastra/**"],
    enabled: true,
    rangeStrategy: "pin",
    ignoreUnstable: true,
    separateMajorMinor: true,
    minimumReleaseAge: "3 days",
    internalChecksFilter: "strict",
    automerge: false,
  });
});

test("pin guard accepts compatible forward pins but rejects wildcards and downgrades", () => {
  const dir = mkdtempSync(join(tmpdir(), "ipix-mastra-pins-"));
  try {
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "agent-mastra"));
    copyFileSync(
      join(root, "scripts/check-ipix-mastra-pins.sh"),
      join(dir, "scripts/check-ipix-mastra-pins.sh"),
    );
    const manifest = join(dir, "agent-mastra/package.json");
    const pins = JSON.parse(
      readFileSync(join(root, "agent-mastra/package.json"), "utf8"),
    );
    const write = (core: string) =>
      writeFileSync(
        manifest,
        JSON.stringify({
          ...pins,
          dependencies: { ...pins.dependencies, "@mastra/core": core },
        }),
      );
    git("init", "-q");
    write("1.87.0");
    git("add", "agent-mastra/package.json");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "-c",
      "core.hooksPath=/dev/null",
      "commit",
      "-qm",
      "fixture",
    );
    const base = git("rev-parse", "HEAD");
    const check = () =>
      spawnSync("bash", ["scripts/check-ipix-mastra-pins.sh", base], {
        cwd: dir,
        encoding: "utf8",
      });
    expect(check().status).toBe(0);
    write("1.88.0");
    expect(check().status).toBe(0);
    write("1.82.0");
    expect(check().status).toBe(1);
    write("*");
    expect(check().status).toBe(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
