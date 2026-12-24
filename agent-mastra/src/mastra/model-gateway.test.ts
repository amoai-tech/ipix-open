import { expect, test } from "bun:test";
import { nativeRouteMatches, scopedGatewayFetch } from "./model-gateway";

const root = new URL("https://gateway.example.invalid/api/model-provider");
test("native route must match the configured gateway", () => {
  const route = {
    via: "openai" as const,
    url: root.href,
    policy: "openai-compatible",
  };
  expect(nativeRouteMatches(route, root)).toBe(true);
  expect(
    nativeRouteMatches(
      { ...route, url: "https://other.invalid/api/model-provider" },
      root,
    ),
  ).toBe(false);
  expect(nativeRouteMatches({ ...route, refresh: "bad value" }, root)).toBe(
    false,
  );
});
test("route URL comparison tolerates a trailing slash only", () => {
  const route = {
    via: "openai" as const,
    url: root.href,
    policy: "openai-compatible",
  };
  expect(nativeRouteMatches(route, new URL(`${root.href}/`))).toBe(true);
  expect(nativeRouteMatches({ ...route, url: `${root.href}/` }, root)).toBe(
    true,
  );
  expect(
    nativeRouteMatches({ ...route, url: `${root.href}?next=elsewhere` }, root),
  ).toBe(false);
  expect(nativeRouteMatches({ ...route, url: "not a URL" }, root)).toBe(false);
  expect(nativeRouteMatches({ ...route, via: "anthropic" }, root)).toBe(false);
});
for (const status of [401, 403, 502]) {
  test(`no renewal for ordinary HTTP ${status}`, async () => {
    let calls = 0;
    const mock = Object.assign(
      () => {
        calls++;
        return Promise.resolve(new Response(null, { status }));
      },
      { preconnect: fetch.preconnect },
    );
    const send = scopedGatewayFetch(
      root,
      "fixture",
      "refresh-fixture",
      new AbortController().signal,
      mock,
    );
    expect((await send()).status).toBe(status);
    expect(calls).toBe(1);
  });
}
test("expired pass renews once and carries new token to later calls", async () => {
  const calls: string[] = [];
  const mock = Object.assign(
    (input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.redirect).toBe("error");
      const url = input instanceof Request ? input.url : String(input);
      calls.push(`${url} ${new Headers(init?.headers).get("authorization")}`);
      if (calls.length === 1)
        return Promise.resolve(
          new Response(null, {
            status: 401,
            headers: { "x-openbot-pass": "expired" },
          }),
        );
      if (calls.length === 2)
        return Promise.resolve(Response.json({ token: "fresh-fixture" }));
      return Promise.resolve(new Response(null, { status: 200 }));
    },
    { preconnect: fetch.preconnect },
  );
  const send = scopedGatewayFetch(
    root,
    "fixture",
    "refresh-fixture",
    new AbortController().signal,
    mock,
  );
  expect((await send()).status).toBe(200);
  expect((await send()).status).toBe(200);
  expect(calls).toEqual([
    `${root.href}/v1/chat/completions Bearer fixture`,
    `${root.href}/pass Bearer refresh-fixture`,
    `${root.href}/v1/chat/completions Bearer fresh-fixture`,
    `${root.href}/v1/chat/completions Bearer fresh-fixture`,
  ]);
});
test("Stop during renewal prevents replay", async () => {
  const controller = new AbortController();
  let calls = 0;
  const mock = Object.assign(
    () => {
      calls++;
      if (calls === 1)
        return Promise.resolve(
          new Response(null, {
            status: 401,
            headers: { "x-openbot-pass": "expired" },
          }),
        );
      controller.abort();
      return Promise.resolve(Response.json({ token: "fresh-fixture" }));
    },
    { preconnect: fetch.preconnect },
  );
  const send = scopedGatewayFetch(
    root,
    "fixture",
    "refresh-fixture",
    controller.signal,
    mock,
  );
  await expect(send()).rejects.toThrow();
  expect(calls).toBe(2);
});

test("unsupported policy is denied", () => {
  expect(
    nativeRouteMatches(
      { via: "openai", url: root.href, policy: "unknown" },
      root,
    ),
  ).toBe(false);
});
test("malformed renewal fails without replay", async () => {
  let calls = 0;
  const mock = Object.assign(
    () => {
      calls++;
      return Promise.resolve(
        calls === 1
          ? new Response(null, {
              status: 401,
              headers: { "x-openbot-pass": "expired" },
            })
          : new Response("invalid JSON"),
      );
    },
    { preconnect: fetch.preconnect },
  );
  const send = scopedGatewayFetch(
    root,
    "fixture",
    "refresh-fixture",
    new AbortController().signal,
    mock,
  );
  expect((await send()).status).toBe(401);
  expect(calls).toBe(2);
});
test("separate runs retain separate credentials", async () => {
  const seen: string[] = [];
  const mock = Object.assign(
    (_input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get("authorization") ?? "");
      return Promise.resolve(new Response(null));
    },
    { preconnect: fetch.preconnect },
  );
  const a = scopedGatewayFetch(
    root,
    "fixture-a",
    undefined,
    new AbortController().signal,
    mock,
  );
  const b = scopedGatewayFetch(
    root,
    "fixture-b",
    undefined,
    new AbortController().signal,
    mock,
  );
  await Promise.all([a(), b(), a()]);
  expect(seen).toEqual([
    "Bearer fixture-a",
    "Bearer fixture-b",
    "Bearer fixture-a",
  ]);
});

test("rejects non-HTTP gateway and malformed initial pass", () => {
  const invalid = new URL("ftp://gateway.example.invalid/api/model-provider");
  expect(
    nativeRouteMatches(
      { via: "openai", policy: "openai-compatible", url: invalid.href },
      invalid,
    ),
  ).toBe(false);
  expect(() =>
    scopedGatewayFetch(
      root,
      "bad token",
      undefined,
      new AbortController().signal,
    ),
  ).toThrow();
});
test("does not forward managed credentials or cookies", async () => {
  const mock = Object.assign(
    (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.has("x-openbot-agent-token")).toBe(false);
      expect(headers.has("cookie")).toBe(false);
      expect(headers.has("proxy-authorization")).toBe(false);
      expect(headers.get("authorization")).toBe("Bearer fixture");
      return Promise.resolve(new Response(null, { status: 200 }));
    },
    { preconnect: fetch.preconnect },
  );
  const send = scopedGatewayFetch(
    root,
    "fixture",
    undefined,
    new AbortController().signal,
    mock,
  );
  expect(
    (
      await send({
        headers: {
          "x-openbot-agent-token": "managed-fixture",
          cookie: "fixture",
          "proxy-authorization": "fixture",
        },
      })
    ).status,
  ).toBe(200);
});
