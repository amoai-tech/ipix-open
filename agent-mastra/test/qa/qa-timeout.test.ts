// ci-reads: **/*.ts, **/*.tsx, **/*.mts, **/*.cts, **/*.js, **/*.jsx, **/*.mjs, **/*.cjs
import { expect, setDefaultTimeout, test } from "bun:test";
import { dirname, resolve } from "node:path";
import { createDeadline, withTimeout } from "./qa-timeout";

// It starts git, so bun's default of 5 s is too close on a loaded runner.
setDefaultTimeout(15_000);

test("early completion clears the deadline", async () => {
  expect(await withTimeout(Promise.resolve(42), 50000, "deadline")).toBe(42);
});
test("timeout reports fixed label", async () => {
  await expect(
    withTimeout(Promise.withResolvers<never>().promise, 5, "deadline"),
  ).rejects.toThrow("deadline");
});
test("early rejection preserves error", async () => {
  await expect(
    withTimeout(Promise.reject(new Error("failure")), 50000, "deadline"),
  ).rejects.toThrow("failure");
});
test("late rejection after timeout is handled", async () => {
  const work = Promise.withResolvers<boolean>();
  await expect(withTimeout(work.promise, 5, "deadline")).rejects.toThrow(
    "deadline",
  );
  work.reject(new Error("late"));
  await Bun.sleep(10);
});

test("global deadline aborts and cleans up once", async () => {
  let cleaned = 0;
  const done = Promise.withResolvers<boolean>();
  const deadline = createDeadline(5, () => {
    cleaned++;
    done.resolve(true);
  });
  await done.promise;
  expect(deadline.signal.aborted).toBe(true);
  deadline.dispose();
  expect(cleaned).toBe(1);
});
test("disposing global deadline prevents cleanup on success", async () => {
  let cleaned = 0;
  const deadline = createDeadline(5, () => {
    cleaned++;
  });
  deadline.dispose();
  await Bun.sleep(15);
  expect(deadline.signal.aborted).toBe(false);
  expect(cleaned).toBe(0);
});

// The guard's exception names the helper, not who calls it, so the callers are pinned here,
// across every file git would commit and in every import form.
test("only the live run and these tests use the clock-bound helper", async () => {
  const root = resolve(import.meta.dir, "../../..");
  const helper = resolve(root, "agent-mastra/test/qa/qa-timeout");
  // git grep reads the tree far faster than reading thousands of files here would.
  const listed = Bun.spawnSync(
    [
      "git",
      "grep",
      "-l",
      "--untracked",
      "qa-timeout",
      "--",
      "*.[cm][jt]s",
      "*.[jt]s",
      "*.[jt]sx",
    ],
    { cwd: root },
  );
  expect(listed.exitCode).toBe(0);
  const users: string[] = [];
  for (const path of listed.stdout.toString().split("\n").filter(Boolean)) {
    const source = await Bun.file(`${root}/${path}`).text();
    // Resolved, not matched by name: services/ipix-planner has a helper of its own called the same.
    const imports = source.matchAll(
      /["'`](\.{1,2}\/[^"'`]*qa-timeout)(\.[jt]s)?["'`]/g,
    );
    for (const [, specifier] of imports) {
      if (resolve(root, dirname(path), specifier) === helper) {
        users.push(path);
        break;
      }
    }
  }
  expect(users.sort()).toEqual([
    "agent-mastra/test/qa/nvidia-live.qa.ts",
    "agent-mastra/test/qa/qa-timeout.test.ts",
  ]);
});
