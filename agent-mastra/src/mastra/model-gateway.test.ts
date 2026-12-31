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
    expect((await send(`${root.href}/v1/chat/completions`)).status).toBe(
      status,
    );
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
  expect((await send(`${root.href}/v1/chat/completions`)).status).toBe(200);
  expect((await send(`${root.href}/v1/chat/completions`)).status).toBe(200);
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
  await expect(send(`${root.href}/v1/chat/completions`)).rejects.toThrow();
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
  expect((await send(`${root.href}/v1/chat/completions`)).status).toBe(401);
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
  await Promise.all([
    a(`${root.href}/v1/chat/completions`),
    b(`${root.href}/v1/chat/completions`),
    a(`${root.href}/v1/chat/completions`),
  ]);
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
      await send(`${root.href}/v1/chat/completions`, {
        headers: {
          "x-openbot-agent-token": "managed-fixture",
          cookie: "fixture",
          "proxy-authorization": "fixture",
        },
      })
    ).status,
  ).toBe(200);
});

test("cleartext is restricted to loopback", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]", "remote.invalid"]) {
    const url = new URL(`http://${host}/api/model-provider`);
    expect(
      nativeRouteMatches(
        { via: "openai", policy: "openai-compatible", url: url.href },
        url,
      ),
    ).toBe(host !== "remote.invalid");
  }
});

test("fetch preserves method, body and endpoint and rejects foreign destinations", async () => {
  const seen: string[] = [];
  const mock = Object.assign(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body;
      if (body != null && typeof body !== "string") {
        throw new TypeError("Expected a string request body");
      }
      seen.push(`${String(input)} ${init?.method} ${body ?? ""}`);
      return Promise.resolve(new Response(null));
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
  await send(`${root.href}/v1/responses`, { method: "POST", body: "{}" });
  await send(`${root.href}/v1/models`);
  await expect(send("https://foreign.invalid/v1/models")).rejects.toThrow();
  await expect(send(`${root.href}/v1/../pass`)).rejects.toThrow();
  expect(seen).toEqual([
    `${root.href}/v1/responses POST {}`,
    `${root.href}/v1/models GET `,
  ]);
});

test("caller cancellation does not cancel shared renewal", async () => {
  const caller = new AbortController();
  let renewals = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const mock = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/pass")) {
        renewals++;
        started();
        await gate;
        init?.signal?.throwIfAborted();
        return Response.json({ token: "fresh" });
      }
      return new Headers(init?.headers).get("authorization") === "Bearer fresh"
        ? new Response(null)
        : new Response(null, {
            status: 401,
            headers: { "x-openbot-pass": "expired" },
          });
    },
    { preconnect: fetch.preconnect },
  );
  const send = scopedGatewayFetch(
    root,
    "fixture",
    "refresh",
    new AbortController().signal,
    mock,
  );
  const first = send(`${root.href}/v1/models`, { signal: caller.signal }).catch(
    () => undefined,
  );
  await ready;
  const second = send(`${root.href}/v1/models`);
  caller.abort();
  try {
    expect(
      await Promise.race([first, Bun.sleep(100).then(() => "timeout")]),
    ).toBeUndefined();
  } finally {
    release();
  }
  expect((await second).status).toBe(200);
  expect(renewals).toBe(1);
});

test("installed OpenAI SDK sends selected model and prompt through scoped fetch", async () => {
  const { createOpenAI } = await import("@ai-sdk/openai");
  const mock = Object.assign(
    (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(`${root.href}/v1/chat/completions`);
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer fixture",
      );
      if (typeof init?.body !== "string") {
        throw new TypeError("Expected a JSON string request body");
      }
      const body = JSON.parse(init.body);
      expect(body.model).toBe("nvidia/nemotron-3.5-lightning-30b-a3b");
      expect(body.messages[0].content).toBe("Campaign ideas");
      return Promise.resolve(
        Response.json({
          id: "fixture",
          object: "chat.completion",
          created: 1,
          model: body.model,
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: "Summer campaign" },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 2, completion_tokens: 2, total_tokens: 4 },
        }),
      );
    },
    { preconnect: fetch.preconnect },
  );
  const provider = createOpenAI({
    baseURL: `${root.href}/v1`,
    apiKey: "unused",
    fetch: scopedGatewayFetch(
      root,
      "fixture",
      undefined,
      new AbortController().signal,
      mock,
    ),
  });
  const result = await provider
    .chat("nvidia/nemotron-3.5-lightning-30b-a3b")
    .doGenerate({
      prompt: [
        { role: "user", content: [{ type: "text", text: "Campaign ideas" }] },
      ],
    });
  expect(result.content).toContainEqual({
    type: "text",
    text: "Summer campaign",
  });
});

test("FormData boundary is generated by the actual outgoing request", async () => {
  const mock = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const outgoing = new Request(input, init);
      expect((await outgoing.formData()).get("purpose")).toBe("fixture");
      return new Response(null);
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
  const body = new FormData();
  body.set("purpose", "fixture");
  expect(
    (await send(`${root.href}/v1/files`, { method: "POST", body })).status,
  ).toBe(200);
});

test("rejects empty query and fragment delimiters", () => {
  for (const suffix of ["?", "#"]) {
    expect(() =>
      scopedGatewayFetch(
        new URL(root.href + suffix),
        "fixture",
        undefined,
        new AbortController().signal,
      ),
    ).toThrow();
  }
});
