import { afterEach, expect, test } from "bun:test";
import { brandIntakeHandler } from "./brand-intake-handler";

const origin = "https://consent.example.test";
const upstream = "https://project.supabase.co";
const config = {
  url: upstream,
  key: "sb_publishable_test",
  allowedRedirectOrigins: [],
};
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const actor = crypto.randomUUID();
const org = crypto.randomUUID();
const input = {
  id: crypto.randomUUID(),
  name: "Maaji",
  website: "https://maaji.com.co/?next=http://127.0.0.1/",
};
function request(body: unknown, source = origin, token = "personal-test") {
  return new Request(`${origin}/oauth/brand-intake`, {
    method: "POST",
    headers: {
      Origin: source,
      Authorization: token ? `Bearer ${token}` : "",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("registration only contacts configured Supabase endpoints and never follows redirects", async () => {
  const paths: string[] = [];
  let row: unknown;
  globalThis.fetch = ((destination: URL, init: RequestInit) => {
    expect(destination.origin).toBe(upstream);
    expect(init.redirect).toBe("error");
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer personal-test",
    );
    paths.push(destination.pathname);
    switch (destination.pathname) {
      case "/auth/v1/user":
        return Promise.resolve(Response.json({ id: actor }));
      case "/rest/v1/org_members":
        expect(destination.searchParams.get("user_id")).toBe(`eq.${actor}`);
        return Promise.resolve(Response.json([{ org_id: org, role: "owner" }]));
      case "/rest/v1/brands":
        if (init.method === "POST") {
          row = JSON.parse(String(init.body));
          expect(row).toMatchObject({
            brand_url: input.website,
            org_id: org,
            user_id: actor,
          });
          return Promise.resolve(new Response(null, { status: 201 }));
        }
        expect(destination.searchParams.get("id")).toBe(`eq.${input.id}`);
        return Promise.resolve(Response.json([row]));
      default:
        throw new Error("Unexpected destination");
    }
  }) as unknown as typeof fetch;
  const result = await brandIntakeHandler(config, [origin])(request(input));
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ id: input.id });
  expect(paths).toEqual([
    "/auth/v1/user",
    "/rest/v1/org_members",
    "/rest/v1/brands",
    "/rest/v1/brands",
  ]);
});

test("untrusted origin, missing credentials and invalid website never reach transport", async () => {
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.reject(new Error("Unexpected transport"));
  }) as unknown as typeof fetch;
  const handle = brandIntakeHandler(config, [origin]);
  expect((await handle(request(input, "https://evil.example"))).status).toBe(
    403,
  );
  expect((await handle(request(input, origin, ""))).status).toBe(401);
  expect(
    (await handle(request({ ...input, website: "http://127.0.0.1/" }))).status,
  ).toBe(422);
  expect(calls).toBe(0);
});

test("a real upstream redirect never forwards the personal token to another server", async () => {
  let redirected = 0;
  const target = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch() {
      redirected++;
      return new Response("unexpected");
    },
  });
  const source = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch() {
      return Response.redirect(target.url.href, 307);
    },
  });
  try {
    const handle = brandIntakeHandler({ ...config, url: source.url.origin }, [
      origin,
    ]);
    const result = await handle(request(input));
    expect(result.status).toBe(503);
    expect(await result.json()).toEqual({ code: "UNAVAILABLE" });
    expect(redirected).toBe(0);
  } finally {
    source.stop(true);
    target.stop(true);
  }
});
