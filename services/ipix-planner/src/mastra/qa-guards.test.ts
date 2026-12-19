import { expect, test } from "bun:test";
import { cancelOnce, requireLiveQA } from "./qa-guards";

test("live QA requires explicit opt-in and credential", () => {
  expect(() => requireLiveQA({ NVIDIA_API_KEY: "nvapi-fixture" })).toThrow(
    "Explicit live QA opt-in required",
  );
  expect(() => requireLiveQA({ IPIX_LIVE_QA: "1" })).toThrow(
    "Approved NVIDIA credential required",
  );
  expect(() =>
    requireLiveQA({ IPIX_LIVE_QA: "1", NVIDIA_API_KEY: "invalid" }),
  ).toThrow("Approved NVIDIA credential required");
  expect(
    requireLiveQA({ IPIX_LIVE_QA: "1", NVIDIA_API_KEY: "nvapi-fixture" }),
  ).toBe("nvapi-fixture");
});

test("duplicate cancellation invokes reader once", async () => {
  let calls = 0;
  const cancel = cancelOnce(() => {
    calls++;
    return Promise.resolve();
  });
  await Promise.all([cancel(), cancel()]);
  expect(calls).toBe(1);
});

test("failed cancellation remains rejected for every caller", async () => {
  const cancel = cancelOnce(() => {
    return Promise.reject(new Error("fixture failure"));
  });
  await expect(cancel()).rejects.toThrow("fixture failure");
  await expect(cancel()).rejects.toThrow("fixture failure");
});
