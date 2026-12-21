import { expect, setDefaultTimeout, test } from "bun:test";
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

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

const root = resolve(import.meta.dir, "..");

function fixtureEnv(source: NodeJS.ProcessEnv, bin: string) {
  return {
    ...Object.fromEntries(
      Object.entries(source).filter(([key]) => !key.startsWith("GIT_")),
    ),
    PATH: `${bin}:${source.PATH}`,
  };
}

test("Git fixtures discard inherited repository and config selectors", () => {
  const env = fixtureEnv(
    {
      PATH: "/usr/bin",
      GIT_DIR: "/other/.git",
      GIT_WORK_TREE: "/other",
      GIT_INDEX_FILE: "/other/index",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "user.name",
    },
    "/fixture/bin",
  );
  expect(env).toEqual({ PATH: "/fixture/bin:/usr/bin" });
});

// A disposable Git fixture tests the wrapper contract, not Graphify extraction.
function createFixture(tmp: string) {
  const repo = join(tmp, "repo");
  const bin = join(tmp, "bin");
  mkdirSync(repo);
  mkdirSync(bin);
  const env = fixtureEnv(process.env, bin);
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

  return { repo, bin, env, git, wrapper, failed, mock };
}

function withFixture(
  runTest: (fixture: ReturnType<typeof createFixture>) => void,
) {
  const tmp = mkdtempSync(join(tmpdir(), "ipix-graphify-test-"));
  try {
    runTest(createFixture(tmp));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test("Graphify rejects missing, stale, replaced and symlinked artifacts", () => {
  withFixture(({ repo, git, wrapper, failed }) => {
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
  });
});

test("Graphify rejects persisted scan scope changes", () => {
  withFixture(({ repo, wrapper, failed }) => {
    expect(wrapper("refresh").status).toBe(0);
    const buildConfig = join(repo, "graphify-out", ".graphify_build.json");
    writeFileSync(buildConfig, '{"gitignore": false}');
    failed("check", "native Git-ignore handling disabled");
    failed("refresh", "native Git-ignore handling disabled");
    writeFileSync(buildConfig, '{"gitignore": true}');
    expect(wrapper("check").status).toBe(0);
    for (const config of [
      { excludes: ["/supabase/"] },
      { excludes: "invalid" },
    ]) {
      writeFileSync(buildConfig, JSON.stringify(config));
      failed("check", "additional exclusions");
      failed("refresh", "additional exclusions");
    }
    writeFileSync(buildConfig, '{"gitignore": true, "excludes": []}');
    expect(wrapper("check").status).toBe(0);
    expect(wrapper("refresh").status).toBe(0);
    rmSync(buildConfig);
  });
});

test("Graphify rejects no-op extraction and failed or incomplete clustering", () => {
  withFixture(({ mock, wrapper, failed }) => {
    expect(wrapper("refresh").status).toBe(0);
    // A failed or incomplete native clustering run cannot certify old outputs.
    const workingMock = readFileSync(mock, "utf8");
    // Successful exit without graph replacement must not certify old JSON.
    writeFileSync(
      mock,
      workingMock.replace('printf "{}" > graphify-out/graph.json', "exit 0"),
    );
    failed("refresh", "native extraction did not replace graph");
    failed("check", "no verified graph");
    writeFileSync(mock, workingMock);
    expect(wrapper("refresh").status).toBe(0);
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
  });
});

test("Graphify rejects dirty, sparse, hidden and stale source", () => {
  withFixture(({ repo, git, wrapper, failed }) => {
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
    git("update-index", "--assume-unchanged", "new.ts");
    writeFileSync(join(repo, "new.ts"), "export const revision = 3;\n");
    expect(git("status", "--porcelain")).toBe("");
    failed("check", "assume-unchanged");
    failed("refresh", "assume-unchanged");
    git("update-index", "--no-assume-unchanged", "new.ts");
    git("restore", "new.ts");
  });
});

test("Graphify detects untracked source even when Git hides it", () => {
  withFixture(({ repo, git, wrapper, failed }) => {
    git("config", "status.showUntrackedFiles", "no");
    expect(wrapper("refresh").status).toBe(0);
    const source = join(repo, "hidden.ts");
    writeFileSync(source, "export const hidden = true;\n");
    expect(git("status", "--porcelain")).toBe("");
    expect(git("status", "--porcelain", "--untracked-files=normal")).toContain(
      "?? hidden.ts",
    );
    failed("check", "checkout has changes");
    failed("refresh", "checkout has changes");
    rmSync(source);
    expect(wrapper("check").status).toBe(0);
  });
});

test("Graphify rejects untracked source created during extraction", () => {
  withFixture(({ repo, git, mock, wrapper, failed }) => {
    git("config", "status.showUntrackedFiles", "no");
    expect(wrapper("refresh").status).toBe(0);
    const workingMock = readFileSync(mock, "utf8");
    writeFileSync(
      mock,
      workingMock.replace(
        'printf "{}" > graphify-out/graph.json',
        'printf "{}" > graphify-out/graph.json\n printf "export const late = true;" > late.ts',
      ),
    );
    failed("refresh", "source changed during extraction");
    expect(git("status", "--porcelain")).toBe("");
    expect(git("status", "--porcelain", "--untracked-files=normal")).toContain(
      "?? late.ts",
    );
    rmSync(join(repo, "late.ts"));
    failed("check", "no verified graph");
    writeFileSync(mock, workingMock);
    expect(wrapper("refresh").status).toBe(0);
    expect(wrapper("check").status).toBe(0);
  });
});

test("Graphify rejects failed extraction and the wrong CLI version", () => {
  withFixture(({ mock, wrapper, failed }) => {
    expect(wrapper("refresh").status).toBe(0);
    writeFileSync(
      mock,
      '#!/bin/bash\nif [[ "$1" == "--version" ]]; then echo "graphify 0.9.129"; else exit 7; fi\n',
    );
    expect(wrapper("refresh").status).toBe(7);
    failed("check", "no verified graph");
    writeFileSync(mock, '#!/bin/bash\necho "graphify 0.9.115"\n');
    failed("refresh", "expected graphify 0.9.129");
  });
});

test("Graphify reports a missing Python interpreter", () => {
  withFixture(({ repo, bin, env }) => {
    // Restrict PATH so the real system's Python is not accidentally found.
    for (const command of ["git", "grep"]) {
      const executable = Bun.which(command);
      if (!executable) throw new Error(`Missing fixture command: ${command}`);
      symlinkSync(executable, join(bin, command));
    }
    const result = spawnSync("/bin/bash", ["graphify-local.sh", "check"], {
      cwd: repo,
      env: { ...env, PATH: bin },
      encoding: "utf8",
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("install python3 for graph validation");
  });
});

test("Graphify output is local and the focused scope retains iPix sources", () => {
  expect(readFileSync(join(root, ".gitignore"), "utf8")).toContain(
    "/graphify-out/",
  );
  const tmp = mkdtempSync(join(tmpdir(), "ipix-graphify-scope-"));
  try {
    const env = fixtureEnv(process.env, tmp);
    const git = (...args: string[]) =>
      spawnSync("git", ["-c", "core.excludesFile=/dev/null", ...args], {
        cwd: tmp,
        env,
        encoding: "utf8",
      });
    expect(git("init", "-q").status).toBe(0);
    copyFileSync(join(root, ".graphifyignore"), join(tmp, ".gitignore"));
    const ignored = (path: string) =>
      git("check-ignore", "--no-index", "--", path).status;
    for (const path of [
      ".worktrees/example/src/index.ts",
      ".claude/worktrees/example/src/index.ts",
      "docs/specs/example.ts",
      "docs/plans/example.ts",
      "app/dist/example.ts",
      "app/src/lib/generated/example.ts",
    ]) {
      expect(ignored(path)).toBe(0);
    }
    for (const path of [
      "app/src/index.ts",
      "agent-mastra/src/index.ts",
      "shared/src/index.ts",
      "supabase/schemas/example.sql",
      "supabase/migrations/example.sql",
      "config/ipix/example.ts",
      "tests/example.test.ts",
      "docs/ipix/example.md",
    ]) {
      expect(ignored(path)).toBe(1);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
