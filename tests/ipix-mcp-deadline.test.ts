import { expect, test } from "bun:test";
import { boundedFetch, withDeadline } from "../supabase/functions/mcp/deadline";

const request = new Request("http://127.0.0.1/mcp");

test("a hanging dependency answers 503 instead of holding the request", async () => {
  const hung = withDeadline(() => new Promise<Response>(() => {}), 20);
  const answer = await hung(request);
  expect(answer.status).toBe(503);
  expect(answer.headers.get("Retry-After")).toBe("10");
});

test("a prompt answer passes through unchanged", async () => {
  const prompt = withDeadline(() => new Response("ok"), 60_000);
  expect(await (await prompt(request)).text()).toBe("ok");
});

// index.ts needs the Deno runtime, so the wiring is checked in its source.
test("the function is served behind the deadline", async () => {
  const served = await Bun.file(
    new URL("../supabase/functions/mcp/index.ts", import.meta.url),
  ).text();
  expect(served).toContain("Deno.serve(withDeadline(serve, 10_000))");
  expect(served).toMatch(/fetch: boundedFetch\(\s*8_000,/);
});

test("a hung Supabase call is cancelled, not only abandoned", async () => {
  const cancelled = Promise.withResolvers<void>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(incoming) {
      incoming.signal.addEventListener("abort", () => cancelled.resolve());
      return new Promise<Response>(() => {});
    },
  });
  try {
    // AbortError is what stops supabase-js from retrying the call.
    await expect(
      boundedFetch(50, server.url.href)(server.url),
    ).rejects.toMatchObject({
      name: "AbortError",
    });
    await cancelled.promise;
  } finally {
    server.stop(true);
  }
});

test("a stalled response body is cancelled after headers arrive", async () => {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("partial"));
          },
        }),
      );
    },
  });
  try {
    await expect(
      boundedFetch(100, server.url.href)(server.url),
    ).rejects.toMatchObject({
      name: "AbortError",
    });
  } finally {
    server.stop(true);
  }
});

test("a successful body is preserved", async () => {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      return Response.json({ ok: true }, { status: 201 });
    },
  });
  try {
    const response = await boundedFetch(1000, server.url.href)(server.url);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
  } finally {
    server.stop(true);
  }
});

test("a call to any other origin is refused before it is sent", async () => {
  await expect(
    boundedFetch(1000, "http://127.0.0.1:1")("http://example.invalid/"),
  ).rejects.toThrow("Unexpected Supabase origin");
});
