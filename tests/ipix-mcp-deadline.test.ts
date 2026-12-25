import { expect, test } from "bun:test";
import { withDeadline } from "../supabase/functions/mcp/deadline";

const request = new Request("http://127.0.0.1/mcp");

test("a hanging dependency answers 503 instead of holding the request", async () => {
  const hung = withDeadline(() => new Promise<Response>(() => {}), 20);
  expect((await hung(request)).status).toBe(503);
});

test("a prompt answer passes through unchanged", async () => {
  const prompt = withDeadline(() => new Response("ok"), 60_000);
  expect(await (await prompt(request)).text()).toBe("ok");
});
