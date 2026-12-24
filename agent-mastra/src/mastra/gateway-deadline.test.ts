import { expect, test } from "bun:test";
import { passFetch, RunPass } from "../../../shared/model-pass";
import { withRequestOptions } from "./request-options";

test("an aborted caller stops waiting without cancelling shared renewal", async () => {
  const url =
    "https://example.test/api/model-provider/openai/v1/chat/completions";
  const pass = new RunPass("old", "refresh", "engine");
  const controller = new AbortController();
  let finish!: (_response: Response) => void;
  const renewal = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  let renewals = 0;
  let resends = 0;
  const base = (async (input: string, init?: RequestInit) => {
    if (input.endsWith("/pass")) {
      renewals++;
      return renewal;
    }
    init?.signal?.throwIfAborted();
    if (new Headers(init?.headers).get("authorization") === "Bearer fresh") {
      resends++;
      return new Response("ok");
    }
    return new Response(null, {
      status: 401,
      headers: { "x-openbot-pass": "expired" },
    });
  }) as typeof fetch;
  const send = passFetch(pass, base);
  const first = withRequestOptions(
    { thinking: "default", timeoutMs: 50 },
    send,
  )(url, { signal: controller.signal });
  const second = send(url);
  await Promise.resolve();
  // The configured deadline, not a manual abort, ends the first call.
  try {
    const outcome = await Promise.race([
      first.then(
        () => "response",
        () => "aborted",
      ),
      Bun.sleep(250).then(() => "waiting"),
    ]);
    expect(outcome).toBe("aborted");
  } finally {
    finish(Response.json({ token: "fresh" }));
    await Promise.allSettled([first, second]);
  }
  expect((await second).status).toBe(200);
  expect(renewals).toBe(1);
  expect(resends).toBe(1);
});
