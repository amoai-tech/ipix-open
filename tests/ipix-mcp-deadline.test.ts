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
});

test("a hung Supabase call is cancelled, not only abandoned", async () => {
  const cancelled = Promise.withResolvers<void>();
  const server = Bun.serve({
    port: 0,
    fetch(incoming) {
      incoming.signal.addEventListener("abort", () => cancelled.resolve());
      return new Promise<Response>(() => {});
    },
  });
  try {
    // AbortError is what stops supabase-js from retrying the call.
    await expect(boundedFetch(50)(server.url)).rejects.toMatchObject({
      name: "AbortError",
    });
    await cancelled.promise;
  } finally {
    server.stop(true);
  }
});
