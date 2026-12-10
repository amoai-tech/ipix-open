import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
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
      '#!/bin/bash\nset -eu\nif [[ "$1" == "--version" ]]; then echo "graphify 0.9.129"; exit; fi\n[[ "$GRAPHIFY_NO_AUTO_REFRESH" == 1 ]]\nif [[ "$*" == "extract . --code-only --max-workers 4" ]]; then\n mkdir -p graphify-out\n printf "{}" > graphify-out/graph.json\nelif [[ "$*" == "cluster-only . --no-label" ]]; then\n printf report > graphify-out/GRAPH_REPORT.md\n printf html > graphify-out/graph.html\nelse exit 9; fi\n',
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
    for (const file of ["graph.json", "GRAPH_REPORT.md", "graph.html"]) {
      const artifact = join(repo, "graphify-out", file);
      writeFileSync(artifact, "replaced artifact");
      failed("check", "stale graph");
      expect(wrapper("refresh").status).toBe(0);
      rmSync(artifact);
      failed("check", "missing or empty");
      expect(wrapper("refresh").status).toBe(0);
      writeFileSync(artifact, "");
      failed("check", "missing or empty");
      expect(wrapper("refresh").status).toBe(0);
    }

    const html = join(repo, "graphify-out", "graph.html");
    rmSync(html);
    symlinkSync(join(repo, "graphify-out", "graph.json"), html);
    failed("check", "unexpected symlink");
    failed("refresh", "unexpected symlink");
    rmSync(html);
    expect(wrapper("refresh").status).toBe(0);

    const buildConfig = join(repo, "graphify-out", ".graphify_build.json");
    writeFileSync(buildConfig, '{"gitignore": false}');
    failed("check", "native Git-ignore handling disabled");
    failed("refresh", "native Git-ignore handling disabled");
    writeFileSync(buildConfig, '{"gitignore": true}');
    expect(wrapper("check").status).toBe(0);
    rmSync(buildConfig);

    // A failed or incomplete native clustering run cannot certify old outputs.
    const workingMock = readFileSync(mock, "utf8");
    for (const replacement of ["exit 9", "exit 0"]) {
      writeFileSync(
        mock,
        workingMock.replace(
          "printf report > graphify-out/GRAPH_REPORT.md\n printf html > graphify-out/graph.html",
          replacement,
        ),
      );
      expect(wrapper("refresh").status).not.toBe(0);
      failed("check", "no verified graph");
      writeFileSync(mock, workingMock);
      expect(wrapper("refresh").status).toBe(0);
    }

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
    ".worktrees/",
    "/.claude/worktrees/",
    "/docs/specs/",
    "/docs/plans/",
    "**/dist/",
    "/app/src/lib/generated/",
  ]) {
    expect(exclusions).toContain(path);
  }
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
