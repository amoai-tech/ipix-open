import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");

// A disposable Git fixture tests the wrapper contract, not Graphify extraction.
test("local Graphify rejects missing, stale, dirty, sparse and failed indexes", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ipix-graphify-test-"));
  try {
    const repo = join(tmp, "repo");
    const bin = join(tmp, "bin");
    mkdirSync(repo);
    mkdirSync(bin);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
    const run = (command: string, args: string[]) =>
      spawnSync(command, args, { cwd: repo, env, encoding: "utf8" });
    const git = (...args: string[]) => {
      const result = run("git", args);
      expect(result.status).toBe(0);
      return result.stdout.trim();
    };
    const wrapper = (mode: string) => run("bash", ["graphify-local.sh", mode]);
    const failed = (mode: string, message: string) => {
      const result = wrapper(mode);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(message);
    };
    const mock = join(bin, "graphify");
    writeFileSync(
      mock,
      '#!/bin/bash\nset -eu\nif [[ "$1" == "--version" ]]; then echo "graphify 0.9.129"; exit; fi\n[[ "$GRAPHIFY_NO_AUTO_REFRESH" == 1 ]]\nif [[ "$*" == "extract . --code-only --max-workers 4" ]]; then\n mkdir -p graphify-out\n printf "{}" > graphify-out/graph.json\nelif [[ "$*" == "cluster-only . --no-label" ]]; then\n printf report > graphify-out/GRAPH_REPORT.md\nelse exit 9; fi\n',
      { mode: 0o755 },
    );
    copyFileSync(
      join(root, "scripts/graphify-local.sh"),
      join(repo, "graphify-local.sh"),
    );
    writeFileSync(join(repo, ".gitignore"), "/graphify-out/\n");
    git("init", "-q");
    git("config", "user.name", "Graphify test");
    git("config", "user.email", "graphify-test@example.invalid");
    git("config", "commit.gpgsign", "false");
    git("add", ".");
    git("commit", "-qm", "fixture");

    failed("check", "no verified graph");
    expect(wrapper("refresh").status).toBe(0);
    expect(wrapper("check").status).toBe(0);
    expect(
      readFileSync(join(repo, "graphify-out/ipix-revision"), "utf8"),
    ).toContain(git("rev-parse", "HEAD"));
    expect(git("status", "--porcelain")).toBe("");
    writeFileSync(join(repo, "graphify-out/graph.json"), "replaced graph");
    failed("check", "stale graph");
    expect(wrapper("refresh").status).toBe(0);

    writeFileSync(join(repo, "new.ts"), "export const revision = 2;\n");
    failed("check", "checkout has changes");
    git("add", "new.ts");
    git("commit", "-qm", "new revision");
    failed("check", "stale graph");
    expect(wrapper("refresh").status).toBe(0);

    git("config", "core.sparseCheckout", "true");
    failed("check", "sparse checkout");
    git("config", "core.sparseCheckout", "false");
    git("update-index", "--skip-worktree", "new.ts");
    failed("check", "skip-worktree");
    git("update-index", "--no-skip-worktree", "new.ts");

    writeFileSync(
      mock,
      '#!/bin/bash\nif [[ "$1" == "--version" ]]; then echo "graphify 0.9.129"; else exit 7; fi\n',
    );
    expect(wrapper("refresh").status).toBe(7);
    failed("check", "no verified graph");
    writeFileSync(mock, '#!/bin/bash\necho "graphify 0.9.115"\n');
    failed("refresh", "expected graphify 0.9.129");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("Graphify output is local and the focused scope retains iPix sources", () => {
  expect(readFileSync(join(root, ".gitignore"), "utf8")).toContain(
    "/graphify-out/",
  );
  const exclusions = readFileSync(join(root, ".graphifyignore"), "utf8").split(
    "\n",
  );
  for (const path of [
    "/app/",
    "/agent-mastra/",
    "/shared/",
    "/supabase/",
    "/config/",
    "/tests/",
    "/docs/",
  ]) {
    expect(exclusions).not.toContain(path);
  }
});
