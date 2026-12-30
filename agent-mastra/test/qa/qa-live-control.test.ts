import { expect, test } from "bun:test";
import {
  cleanupQA,
  createRequestBudget,
  qaFailure,
  createProviderPacer,
} from "./qa-live-control";

test("request sixteen and subsequent retries are blocked", () => {
  const budget = createRequestBudget(15);
  for (let i = 0; i < 15; i++) expect(budget.take()).toBe(true);
  expect(budget.exceeded).toBe(false);
  expect(budget.take()).toBe(false);
  expect(budget.take()).toBe(false);
  expect(budget.exceeded).toBe(true);
});
test("deadline and budget failures override incidental errors", () => {
  const controller = new AbortController();
  expect(qaFailure(controller.signal, false, new Error("Reader timeout"))).toBe(
    "Reader timeout",
  );
  expect(qaFailure(controller.signal, true, new Error("Reader timeout"))).toBe(
    "QA request budget exceeded",
  );
  controller.abort();
  expect(qaFailure(controller.signal, true, new Error("Reader timeout"))).toBe(
    "QA deadline exceeded",
  );
});
test("cleanup attempts every action even after failure", () => {
  const actions: string[] = [];
  expect(() => {
    cleanupQA([
      () => {
        throw new Error("abort failed");
      },
      () => {
        actions.push("server");
      },
      () => {
        actions.push("environment");
      },
    ]);
  }).toThrow("QA cleanup failed");
  expect(actions).toEqual(["server", "environment"]);
});

test("provider pacing honors retry-after and cancellation without extra requests", async () => {
  let now = 1000;
  const waits: number[] = [];
  const pacer = createProviderPacer(
    () => now,
    async (ms, signal) => {
      signal.throwIfAborted();
      waits.push(ms);
      now += ms;
    },
  );
  const signal = new AbortController();
  await pacer.wait(signal.signal);
  pacer.observe(429, "12");
  await pacer.wait(signal.signal);
  expect(waits).toEqual([12000]);
  pacer.observe(429, null);
  await pacer.wait(signal.signal);
  expect(waits).toEqual([12000, 10000]);
  pacer.observe(200, null);
  signal.abort();
  await expect(pacer.wait(signal.signal)).rejects.toThrow();
});
