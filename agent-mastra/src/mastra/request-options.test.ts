import { describe, expect, test } from "bun:test";
import { requestOptionsFromEnv, withRequestOptions } from "./request-options";

const chatCall = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    model: "m",
    stream: true,
    messages: [{ role: "user", content: "hi" }],
    ...extra,
  });

/** What the endpoint would have been sent. */
async function sent(
  options: Parameters<typeof withRequestOptions>[0],
  body: string,
) {
  let seen: RequestInit | undefined;
  const inner = ((_input: unknown, init?: RequestInit) => {
    seen = init;
    return Promise.resolve(new Response("{}"));
  }) as typeof fetch;
  await withRequestOptions(options, inner)(
    "https://example.test/v1/chat/completions",
    { method: "POST", body },
  );
  return seen;
}

describe("OpenBot Mastra request options", () => {
  test("sends a call exactly as it came when neither option is set", async () => {
    const body = chatCall();
    const seen = await sent(requestOptionsFromEnv({}), body);
    expect(seen?.body).toBe(body);
    expect(seen?.signal).toBeUndefined();
  });

  test("BOT_THINKING=off asks the endpoint for no thinking", async () => {
    const seen = await sent({ thinking: "off" }, chatCall());
    expect(JSON.parse(String(seen?.body))).toMatchObject({
      messages: [{ role: "user", content: "hi" }],
      chat_template_kwargs: { enable_thinking: false },
    });
  });

  test("a call that names its own chat_template_kwargs keeps them", async () => {
    const seen = await sent(
      { thinking: "off" },
      chatCall({
        chat_template_kwargs: { enable_thinking: true, low_effort: true },
      }),
    );
    expect(JSON.parse(String(seen?.body)).chat_template_kwargs).toEqual({
      enable_thinking: true,
      low_effort: true,
    });
  });

  test("leaves a body that is not a chat call alone", async () => {
    for (const body of [
      "not json",
      JSON.stringify({ input: "x" }),
      JSON.stringify([1]),
    ]) {
      expect((await sent({ thinking: "off" }, body))?.body).toBe(body);
    }
  });

  test("BOT_MODEL_TIMEOUT_MS ends a call the endpoint never answers", async () => {
    const hang = ((_input: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const reason: unknown = init.signal?.reason;
          reject(reason instanceof Error ? reason : new Error(String(reason)));
        });
      })) as typeof fetch;
    const started = Date.now();
    await expect(
      withRequestOptions(
        { thinking: "default", timeoutMs: 50 },
        hang,
      )("https://example.test/"),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  test("normalizes a non-Error cancellation while waiting for renewal", async () => {
    const caller = new AbortController();
    const { promise, resolve } = Promise.withResolvers<Response>();
    const hang = (() => promise) as typeof fetch;
    const pending = withRequestOptions(
      { thinking: "default", timeoutMs: 60_000 },
      hang,
    )("https://example.test/", { signal: caller.signal });
    try {
      caller.abort("cancelled by user");
      const reason: unknown = await pending.catch((error: unknown) => error);
      expect(reason).toBeInstanceOf(Error);
      expect((reason as Error).message).toBe("cancelled by user");
    } finally {
      resolve(new Response("{}"));
    }
  });

  test("deadline aborts a real response body after the first chunk", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode("data: first\n\n"));
            },
          }),
          { headers: { "Content-Type": "text/event-stream" } },
        );
      },
    });
    try {
      const response = await withRequestOptions({
        thinking: "default",
        timeoutMs: 500,
      })(server.url);
      if (!response.body) throw new Error("Expected a streaming response body");
      const reader = response.body.getReader();
      const first = await reader.read();
      expect(new TextDecoder().decode(first.value)).toContain("data: first");
      await expect(reader.read()).rejects.toThrow();
    } finally {
      server.stop(true);
    }
  });

  test("still stops when the caller aborts first", async () => {
    const caller = new AbortController();
    let signal: AbortSignal | undefined;
    const inner = ((_input: unknown, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Response("{}");
    }) as typeof fetch;
    await withRequestOptions({ thinking: "default", timeoutMs: 60_000 }, inner)(
      "https://example.test/",
      { signal: caller.signal },
    );
    caller.abort();
    expect(signal?.aborted).toBe(true);
  });

  test("preserves cancellation inherited from a Request", async () => {
    const caller = new AbortController();
    let signal: AbortSignal | null | undefined;
    const inner = ((_input: unknown, init?: RequestInit) => {
      signal = init?.signal;
      return Promise.resolve(new Response("{}"));
    }) as typeof fetch;
    const request = new Request("https://example.test/", {
      signal: caller.signal,
    });
    await withRequestOptions(
      { thinking: "default", timeoutMs: 60_000 },
      inner,
    )(request);
    caller.abort();
    expect(signal?.aborted).toBe(true);
  });

  test("reads the settings from the environment and refuses a value it does not know", () => {
    expect(
      requestOptionsFromEnv({
        BOT_THINKING: " OFF ",
        BOT_MODEL_TIMEOUT_MS: "90000",
      }),
    ).toEqual({ thinking: "off", timeoutMs: 90_000 });
    expect(requestOptionsFromEnv({ BOT_THINKING: "default" })).toEqual({
      thinking: "default",
    });
    for (const env of [
      { BOT_THINKING: "low" },
      { BOT_MODEL_TIMEOUT_MS: "0" },
      { BOT_MODEL_TIMEOUT_MS: "-5" },
      { BOT_MODEL_TIMEOUT_MS: "1.5" },
      { BOT_MODEL_TIMEOUT_MS: "soon" },
      { BOT_MODEL_TIMEOUT_MS: "9007199254740992" },
      { BOT_MODEL_TIMEOUT_MS: "2147483648" },
    ]) {
      expect(() => requestOptionsFromEnv(env)).toThrow();
    }
  });
});
