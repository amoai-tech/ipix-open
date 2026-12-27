import { expect, test } from "bun:test";
import { createDeadline, withTimeout } from "./qa-timeout";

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

// The guard's exception names the helper, not who calls it, so the callers are pinned here.
test("only the live run and these tests use the clock-bound helper", async () => {
  const users: string[] = [];
  for await (const path of new Bun.Glob("**/*.ts").scan(
    `${import.meta.dir}/..`,
  )) {
    const source = await Bun.file(`${import.meta.dir}/../${path}`).text();
    if (/from "[^"]*qa-timeout"/.test(source)) users.push(path);
  }
  expect(users.sort()).toEqual([
    "qa/nvidia-live.qa.ts",
    "qa/qa-timeout.test.ts",
  ]);
});
