// A slow or failing Supabase, which the local stack cannot act out. The local smoke runs this inside
// the service's image (`bun test ./shoot-plans.check.ts`), where zod is installed.
import { afterAll, expect, test } from "bun:test";
import { shootPlanHandler } from "./shoot-plans";

const origin = "http://127.0.0.1:3010";
let delay = 0;
let failing = { at: "nowhere", status: 200 };
const supabase = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    await Bun.sleep(delay);
    return new URL(request.url).pathname.startsWith(failing.at)
      ? new Response("{}", { status: failing.status })
      : Response.json({});
  },
});
afterAll(() => supabase.stop(true));

const send = shootPlanHandler(
  {
    url: supabase.url.origin,
    key: "sb_publishable_x",
    allowedRedirectOrigins: [],
  },
  { allowedOrigins: [origin], signingKey: "k".repeat(32) },
);
const post = () =>
  send(
    new Request("http://consent.test/oauth/shoot-plans", {
      method: "POST",
      headers: { Origin: origin, Authorization: "Bearer person" },
      body: JSON.stringify({
        brandId: crypto.randomUUID(),
        idempotencyKey: crypto.randomUUID(),
        request: { channels: ["shopify"] },
      }),
    }),
  );

test("one deadline covers every call of a request", async () => {
  delay = 5_000;
  const started = performance.now();
  const response = await post();
  delay = 0;
  expect(response.status).toBe(503);
  expect(performance.now() - started).toBeGreaterThan(7_500);
  expect(performance.now() - started).toBeLessThan(9_500);
}, 20_000);

test("only a refused sign-in is reported as signed out", async () => {
  for (const [at, status, expected] of [
    ["/auth/", 403, 401],
    ["/auth/", 500, 503],
    ["/rest/", 401, 401],
    ["/rest/", 400, 503],
    ["/rest/", 403, 503],
  ] as const) {
    failing = { at, status };
    expect((await post()).status).toBe(expected);
  }
});
