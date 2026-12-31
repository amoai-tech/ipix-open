import { expect, setDefaultTimeout, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Git subprocesses need headroom on busy CI runners.
setDefaultTimeout(15_000);

// Use an isolated Git index: no checkout or changes to the developer's files.
test("the recorded upstream patch reconstructs the entire Mastra subtree", () => {
  // Subtree of OpenBot v1.3.1 (78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5).
  // A tree hash also works in shallow CI checkouts.
  const baselineTree = "71e33f4dc44b04a7fc6328a19d4222053f6261f7";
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
