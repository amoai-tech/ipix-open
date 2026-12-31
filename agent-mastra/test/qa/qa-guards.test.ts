import { afterEach, expect, test } from "bun:test";
import { cancelOnce, cancelProviderReader, requireLiveQA } from "./qa-guards";

// Stopped here, not in the test's `finally`: a test that times out never reaches that.
let server: ReturnType<typeof Bun.serve> | undefined;
afterEach(() => {
  server?.stop(true);
  server = undefined;
});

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

test("aborted fetch reader closes and loopback peer disconnects before shutdown", async () => {
  const stop = new AbortController();
  const upstream = AbortSignal.any([stop.signal]);
  const disconnected = Promise.withResolvers<boolean>();
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array([1]));
          },
          cancel() {
            disconnected.resolve(true);
          },
        }),
      );
    },
  });
  const response = await fetch(server.url, { signal: upstream });
  if (!response.body) throw new Error("Missing fixture body");
  const reader = response.body.getReader();
  expect((await reader.read()).done).toBe(false);
  stop.abort();
  await cancelProviderReader(reader, upstream, stop.signal);
  expect(await disconnected.promise).toBe(true);
});

test("unrelated abort and unexpected cancellation errors fail closed", async () => {
  const stop = new AbortController();
  const upstream = new AbortController();
  for (const error of [
    new DOMException("fixture", "AbortError"),
    new Error("fixture"),
  ]) {
    const reader = new ReadableStream<Uint8Array>({
      cancel() {
        throw error;
      },
    }).getReader();
    await expect(
      cancelProviderReader(reader, upstream.signal, stop.signal),
    ).rejects.toThrow("fixture");
  }
});

test("completed provider response cannot certify active cancellation", async () => {
  const { observeActiveReader } = await import("./qa-guards");
  const reader = new ReadableStream<Uint8Array>({
    start(c) {
      c.close();
    },
  }).getReader();
  const stopped = new AbortController();
  const activity = observeActiveReader(reader, stopped.signal);
  await activity.observation;
  stopped.abort();
  expect(() => {
    activity.assertActive();
  }).toThrow("Provider completed before Stop");
});
test("open provider response remains eligible for cancellation", async () => {
  const { observeActiveReader } = await import("./qa-guards");
  let cancelled = 0;
  const reader = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled++;
    },
  }).getReader();
  const stopped = new AbortController();
  const activity = observeActiveReader(reader, stopped.signal);
  stopped.abort();
  await activity.beginCancellation();
  await reader.cancel();
  await activity.observation;
  activity.assertActive();
  expect(cancelled).toBe(1);
});

test("provider failure concurrent with Stop is not a successful cancellation", async () => {
  const stop = new AbortController();
  const provider = new AbortController();
  const upstream = AbortSignal.any([provider.signal, stop.signal]);
  const providerFailure = new DOMException("provider failed", "AbortError");
  provider.abort(providerFailure);
  stop.abort(new DOMException("Stop", "AbortError"));
  const reader = new ReadableStream<Uint8Array>({
    cancel() {
      throw providerFailure;
    },
  }).getReader();
  await expect(
    cancelProviderReader(reader, upstream, stop.signal),
  ).rejects.toThrow("provider failed");
});

test("provider failure before Stop is preserved even when Stop reasons match", async () => {
  const stop = new AbortController();
  const upstream = AbortSignal.any([stop.signal]);
  const providerFailure = new DOMException("provider failed", "AbortError");
  const reader = new ReadableStream<Uint8Array>({
    cancel() {
      throw providerFailure;
    },
  }).getReader();
  stop.abort();
  await expect(
    cancelProviderReader(reader, upstream, stop.signal),
  ).rejects.toThrow("provider failed");
});

test("EOF immediately before Stop cannot certify cancellation", async () => {
  const { observeActiveReader } = await import("./qa-guards");
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const reader = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  }).getReader();
  const stopped = new AbortController();
  const activity = observeActiveReader(reader, stopped.signal);
  controller.close();
  stopped.abort();
  await expect(activity.beginCancellation()).rejects.toThrow(
    "Provider completed before Stop",
  );
  await activity.observation;
});

test("closed reader with a queued final chunk cannot certify Stop", async () => {
  const { observeActiveReader } = await import("./qa-guards");
  const reader = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1]));
      controller.close();
    },
  }).getReader();
  const stopped = new AbortController();
  const activity = observeActiveReader(reader, stopped.signal);
  stopped.abort();
  await expect(activity.beginCancellation()).rejects.toThrow(
    "Provider completed before Stop",
  );
  await activity.observation;
});

test("reader already rejected by the exact Stop signal remains cancellable", async () => {
  const { observeActiveReader } = await import("./qa-guards");
  const stop = new AbortController();
  const upstream = AbortSignal.any([stop.signal]);
  const reader = new ReadableStream<Uint8Array>({
    start(controller) {
      upstream.addEventListener(
        "abort",
        () => controller.error(upstream.reason),
        { once: true },
      );
    },
  }).getReader();
  const activity = observeActiveReader(reader, stop.signal);
  stop.abort(new DOMException("Stop", "AbortError"));
  expect(upstream.reason).toBe(stop.signal.reason);
  await activity.beginCancellation();
  await cancelProviderReader(reader, upstream, stop.signal);
  await activity.observation;
  activity.assertActive();
});
