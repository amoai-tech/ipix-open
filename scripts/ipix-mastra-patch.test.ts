import { expect, setDefaultTimeout, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Git subprocesses need headroom on busy CI runners.
setDefaultTimeout(15_000);

// Use an isolated Git index: no checkout or changes to the developer's files.
test("the recorded upstream patch reconstructs the entire Mastra subtree", () => {
  // Subtree of OpenBot v1.4.5 (59e0cf7ec7142c917612fca52ab592ad85a42227).
  // A tree hash also works in shallow CI checkouts.
  const baselineTree = "c6106d03608afa4c7e1f93813eb196d6f75e6840";
  const patch =
    "docs/ipix/upstream-patches/ipi-1552-native-planner-registry.patch";
  const dir = mkdtempSync(join(tmpdir(), "ipix-mastra-patch-"));
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, "index") };
  const git = (...args: string[]) =>
    execFileSync("git", args, { env, encoding: "utf8" }).trim();
  try {
    git("read-tree", "HEAD");
    git("apply", "--cached", "--reverse", patch);
    expect(git("rev-parse", `${git("write-tree")}:agent-mastra`)).toBe(
      baselineTree,
    );
    expect(
      git("diff", "--cached", "HEAD", "--", ".", ":(exclude)agent-mastra"),
    ).toBe("");
    git("apply", "--cached", "--check", patch);
    git("apply", "--cached", patch);
    expect(git("diff", "--cached", "HEAD", "--", "agent-mastra")).toBe("");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
