// A slow or failing Supabase, which the local stack cannot act out. The local smoke runs this inside
// the service's image (`bun test ./shoot-plans.check.ts`), where zod is installed.
import { afterAll, expect, test } from "bun:test";
import { shootPlanHandler } from "./shoot-plans";

const origin = "http://127.0.0.1:3010";
let answer: (path: string) => Promise<Response>;
const supabase = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: (request) => answer(new URL(request.url).pathname),
});
afterAll(() => supabase.stop(true));

const send = shootPlanHandler(
  {
    url: supabase.url.origin,
    key: "sb_publishable_x",
    allowedRedirectOrigins: [],
  },
  [origin],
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
  answer = async () => {
    await Bun.sleep(5_000);
    return Response.json([]);
  };
  const started = performance.now();
  const response = await post();
  expect(response.status).toBe(503);
  expect(performance.now() - started).toBeLessThan(9_500);
}, 20_000);

test("only a refused sign-in is reported as signed out", async () => {
  const failing = (at: string, status: number) => async (path: string) =>
    path.startsWith(at) ? new Response("{}", { status }) : Response.json({});
  for (const [at, status, expected] of [
    ["/auth/", 403, 401],
    ["/auth/", 500, 503],
    ["/rest/", 401, 401],
    ["/rest/", 400, 503],
    ["/rest/", 403, 503],
  ] as const) {
    answer = failing(at, status);
    expect((await post()).status).toBe(expected);
  }
});
