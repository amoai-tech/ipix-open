import { expect, test } from "bun:test";
import { getRemoteAgents } from "@ag-ui/mastra";
import { MastraClient } from "@mastra/client-js";
import { createHonoServer } from "@mastra/deployer/server";
import type { ChannelSpec } from "../planning";
import {
  createPlanner,
  MAX_REQUEST_BODY_BYTES,
  mastra,
  plannerId,
} from "./index";

import { verifyDraftResult } from "./qa-results";

const headers = { authorization: "Bearer fixture-key" };
const stream = `/api/agents/${plannerId}/stream`;

function renewalGateway(seen: string[]) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (
        req.method === "POST" &&
        url.pathname === "/api/model-provider/pass"
      ) {
        if (req.headers.get("authorization") !== "Bearer refresh-fixture")
          return new Response(null, { status: 403 });
        return Response.json({ token: "fresh-fixture" });
      }
      if (
        req.method !== "POST" ||
        url.pathname !== "/api/model-provider/v1/chat/completions"
      )
        return new Response(null, { status: 404 });
      const authorization = req.headers.get("authorization") ?? "";
      seen.push(authorization);
      const body = await req.json();
      if (authorization === "Bearer fixture")
        return new Response(null, {
          status: 401,
          headers: { "x-openbot-pass": "expired" },
        });
      if (authorization !== "Bearer fresh-fixture")
        return new Response(null, { status: 403 });
      const frame = (choice: object) =>
        `data: ${JSON.stringify({
          id: "fixture",
          created: 1,
          model: body.model,
          object: "chat.completion.chunk",
          choices: [{ index: 0, ...choice }],
        })}\n\n`;
      return new Response(
        frame({
          delta: { role: "assistant", content: "Draft received" },
          finish_reason: null,
        }) +
          frame({ delta: {}, finish_reason: "stop" }) +
          "data: [DONE]\n\n",
        { headers: { "content-type": "text/event-stream" } },
      );
    },
  });
}

test("oversized request is rejected before the authorizer can read its body", async () => {
  const old = process.env.BOT_KEY;
  process.env.BOT_KEY = "fixture-key";
  let authorizeCalls = 0;
  let authorizedBody = "";
  try {
    const fixture = createPlanner(async (request) => {
      authorizeCalls += 1;
      authorizedBody = await request.text();
      return null;
    });
    const app = await createHonoServer(fixture, {
      tools: {},
      browserStream: false,
    });
    const oversized = JSON.stringify({
      messages: [
        {
          id: "m1",
          role: "user",
          content: "x".repeat(MAX_REQUEST_BODY_BYTES),
        },
      ],
      memory: { resource: "resource", thread: "thread" },
      runId: "test",
    });
    expect(
      (
        await app.request(stream, {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: oversized,
        })
      ).status,
    ).toBe(413);
    expect(authorizeCalls).toBe(0);

    const bounded = JSON.stringify({
      messages: [{ id: "m1", role: "user", content: "Draft Maaji" }],
      memory: { resource: "resource", thread: "thread" },
      runId: "test",
    });
    expect(
      (
        await app.request(stream, {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: bounded,
        })
      ).status,
    ).toBe(403);
    expect(authorizeCalls).toBe(1);
    expect(authorizedBody).toBe(bounded);
  } finally {
    if (old === undefined) delete process.env.BOT_KEY;
    else process.env.BOT_KEY = old;
  }
});

test("bounded request propagates cancellation during authorization", async () => {
  const old = process.env.BOT_KEY;
  process.env.BOT_KEY = "fixture-key";
  const controller = new AbortController();
  try {
    // Authorization errors are caught by middleware, so assert outside it.
    let observed = false;
    const fixture = createPlanner(async (request) => {
      controller.abort();
      observed = request.signal.aborted;
      return null;
    });
    const app = await createHonoServer(fixture, {
      tools: {},
      browserStream: false,
    });
    expect(
      (
        await app.request(stream, {
          method: "POST",
          headers,
          body: "{}",
          signal: controller.signal,
        })
      ).status,
    ).toBe(403);
    expect(observed).toBe(true);
  } finally {
    if (old === undefined) delete process.env.BOT_KEY;
    else process.env.BOT_KEY = old;
  }
});

test("native discovery is protected and service credentials alone cannot run or resume", async () => {
  const old = process.env.BOT_KEY;
  try {
    const app = await createHonoServer(mastra, {
      tools: {},
      browserStream: false,
    });
    delete process.env.BOT_KEY;
    expect((await app.request("/health")).status).toBe(200);
    expect((await app.request("/api/agents", { headers })).status).toBe(401);
    process.env.BOT_KEY = "fixture-key";
    const caps = `/${plannerId}/capabilities`;
    for (const path of [caps, "/api/agents", stream]) {
      for (const authorization of ["", "Bearer wrong"]) {
        expect(
          (
            await app.request(path, {
              method: path === stream ? "POST" : "GET",
              headers: { authorization },
            })
          ).status,
        ).toBe(401);
      }
    }
    expect(await (await app.request(caps, { headers })).json()).toEqual({
      custom: { "openbot.runGuidance": { version: 1 } },
    });
    expect(
      Object.keys(await (await app.request("/api/agents", { headers })).json()),
    ).toEqual([plannerId]);
    for (const path of [
      stream,
      `/api/agents/${plannerId}/resume`,
      "/api/tools/composeShootPlan/execute",
    ]) {
      expect(
        (
          await app.request(path, {
            headers,
            method: "POST",
            body: JSON.stringify({ actor: "foreign", resourceId: "foreign" }),
          })
        ).status,
      ).toBe(403);
    }
  } finally {
    if (old === undefined) delete process.env.BOT_KEY;
    else process.env.BOT_KEY = old;
  }
});

test("isolated native AG-UI stream carries guidance once per model call and returns a draft", async () => {
  const old = process.env.BOT_KEY;
  const prompts: string[] = [];
  const schemas: unknown[] = [];
  let reads = 0;
  let outage = false;
  const started = Promise.withResolvers<boolean>();
  const stopped = Promise.withResolvers<boolean>();
  const gateway = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const request = await req.json();
      prompts.push(JSON.stringify(request.messages));
      schemas.push(request.tools);
      if (outage || prompts.length === 5)
        return new Response("fixture unavailable", { status: 502 });
      if (prompts.length === 7) {
        started.resolve(true);
        req.signal.addEventListener(
          "abort",
          () => {
            stopped.resolve(true);
          },
          { once: true },
        );
        // Held until the client disconnects; the test's own limit bounds it.
        await stopped.promise;
      }
      const first = prompts.length <= 2 || prompts.length === 4;
      const delta = first
        ? {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: `call_${prompts.length}`,
                type: "function",
                function: {
                  name: "composeShootPlan",
                  arguments: JSON.stringify(
                    prompts.length === 1
                      ? {
                          channels: ["shopify"],
                          styleKeywords: [""],
                          productNames: [""],
                          productRefs: [{}],
                          crewCount: 0,
                          shootDays: 0,
                          currency: "",
                          rates: { crewDayRate: -1 },
                          budgetCeiling: -1,
                          scheduleStartDate: "",
                          scheduleEndDate: "",
                          risks: [""],
                        }
                      : {
                          channels: ["shopify"],
                          shootName: "Maaji",
                          brief: null,
                          productRefs: null,
                          risks: null,
                          shootType: "ecommerce_pdp",
                          objective: "Launch a fashion collection",
                          crewCount: 3,
                          studioType: "rental",
                          shootDays: 1,
                          currency: "EUR",
                          mediaType: "photo",
                          location: "Studio A",
                          lighting: "Softboxes",
                          setBackground: "White",
                          talent: "One model",
                          crew: "Photographer and stylist",
                          studio: "Rental studio",
                          equipment: "Camera kit",
                          scheduleStartDate: "2027-01-10",
                          scheduleEndDate: "2027-01-10",
                          rates: {
                            crewDayRate: 100,
                            studioDayRate: 200,
                            equipmentDayRate: 10,
                            postPerAsset: 5,
                          },
                          budgetCeiling: 1000,
                        },
                  ),
                },
              },
            ],
          }
        : { role: "assistant", content: "Draft only" };
      const frames = [
        { delta, finish_reason: null },
        { delta: {}, finish_reason: first ? "tool_calls" : "stop" },
      ].map(
        (choice) =>
          "data: " +
          JSON.stringify({
            id: "fixture",
            created: 1,
            model: "fixture",
            object: "chat.completion.chunk",
            choices: [{ index: 0, ...choice }],
          }) +
          "\n\n",
      );
      return new Response(`${frames.join("")}data: [DONE]\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    },
  });
  let server: ReturnType<typeof Bun.serve> | undefined;
  try {
    const fixture = createPlanner((req) => {
      if (req.headers.has("x-wrong-actor")) return null;
      return {
        actor: "a",
        organization: "org",
        thread: "thread",
        resource: "resource",
        gateway: { token: "fixture", model: "fixture" },
        guidance: req.headers.has("x-missing-role")
          ? []
          : [
              { description: "OpenBot standing role", value: "ROLE_PROBE" },
              {
                description: "OpenBot granted tools guidance",
                value: "TOOLS_PROBE",
              },
            ],
        readers: {
          loadChannelSpecs: () => {
            reads++;
            return Promise.resolve(new Map());
          },
          loadTrustedShotReferences: () =>
            Promise.resolve([
              {
                id: "00000000-0000-4000-8000-000000000001",
                angle: "Front",
                description: "Full outfit",
                channelFit: ["shopify_pdp"],
              },
            ]),
        },
      };
    }, gateway.url);
    const app = await createHonoServer(fixture, {
      tools: {},
      browserStream: false,
    });
    server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: (req) => app.fetch(req),
    });
    const listener = server;
    process.env.BOT_KEY = "fixture-key";
    for (const [resource, thread, foreign] of [
      ["foreign", "thread", false],
      ["resource", "other", false],
      ["resource", "thread", true],
    ] as const) {
      const response = await app.request(stream, {
        method: "POST",
        headers: {
          ...headers,
          "content-type": "application/json",
          ...(foreign ? { "x-wrong-actor": "yes" } : {}),
        },
        body: JSON.stringify({
          messages: ["draft"],
          memory: { resource, thread },
          runId: "test",
        }),
      });
      expect(response.status).toBe(403);
    }
    expect(
      (
        await app.request(stream, {
          method: "POST",
          headers: {
            ...headers,
            "x-missing-role": "yes",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            messages: ["draft"],
            memory: { resource: "resource", thread: "thread" },
            runId: "test",
          }),
        })
      ).status,
    ).toBe(403);

    const validRunBody = {
      messages: [{ id: "m1", role: "user", content: "Draft Maaji" }],
      memory: { resource: "resource", thread: "thread" },
      runId: "test",
    };
    const post = (body: string) =>
      app.request(stream, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body,
      });
    expect(
      (
        await post(
          JSON.stringify({
            ...validRunBody,
            messages: [
              {
                id: "m1",
                role: "user",
                content: "x".repeat(MAX_REQUEST_BODY_BYTES),
              },
            ],
          }),
        )
      ).status,
    ).toBe(413);
    expect(
      (
        await post(
          JSON.stringify({
            ...validRunBody,
            messages: Array.from({ length: 51 }, (_, index) => ({
              id: `m${index}`,
              role: "user",
              content: "x",
            })),
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await post(
          JSON.stringify({
            ...validRunBody,
            messages: [
              {
                id: "m1",
                role: "user",
                content: "x".repeat(16_001),
              },
            ],
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await post(
          JSON.stringify({
            ...validRunBody,
            requestContext: {
              "ag-ui": {
                context: Array.from({ length: 21 }, () => ({
                  description: "OpenBot standing role",
                  value: "v",
                })),
              },
            },
          }),
        )
      ).status,
    ).toBe(403);
    expect(prompts).toHaveLength(0);

    const mastraClient = new MastraClient({
      baseUrl: listener.url.origin,
      headers,
      retries: 0,
    });
    const agents = await getRemoteAgents({
      mastraClient,
      resourceId: "resource",
    });
    const agent = agents["production-planner"];
    agent.threadId = "thread";
    agent.messages = [{ id: "m1", role: "user", content: "Draft Maaji" }];
    const events: string[] = [];
    await agent.runAgent(
      {},
      {
        onEvent: ({ event }) => {
          events.push(JSON.stringify(event));
        },
      },
    );

    expect(prompts).toHaveLength(3);
    expect(schemas[0]).toEqual([
      expect.objectContaining({
        type: "function",
        function: expect.objectContaining({
          name: "composeShootPlan",
          parameters: expect.objectContaining({
            required: expect.arrayContaining([
              "channels",
              "shootName",
              "crewCount",
            ]),
            "x-optional": expect.arrayContaining(["shootName", "crewCount"]),
          }),
        }),
      }),
    ]);
    expect(reads).toBe(1);
    for (const prompt of prompts) {
      for (const probe of ["ROLE_PROBE", "TOOLS_PROBE"])
        expect(prompt.split(probe)).toHaveLength(2);
    }
    expect(events.join(" ")).toContain("TOOL_CALL_RESULT");
    const draft = verifyDraftResult(
      events.map((e) => JSON.parse(e)),
      prompts.map((p) => JSON.parse(p)),
    );
    expect(draft.status).toBe("needs_input");
    expect(draft.budgetResult.total).toBeUndefined();
    expect(draft.budgetResult.missingInputs).toContain(
      "Provide all rates in EUR (USD defaults cannot be used for non-USD currencies)",
    );
    expect(events.join(" ")).toContain("RUN_FINISHED");
    const failureAfterTool: string[] = [];
    const failureAfterToolEvents: {
      type: string;
      toolCallId?: string;
      content?: unknown;
    }[] = [];
    let failedAfterTool = false;
    try {
      await agent.runAgent(
        {},
        {
          onEvent: ({ event }) => {
            failureAfterTool.push(event.type);
            failureAfterToolEvents.push(event);
          },
        },
      );
    } catch {
      failedAfterTool = true;
    }
    expect(failedAfterTool || failureAfterTool.includes("RUN_ERROR")).toBe(
      true,
    );
    expect(prompts).toHaveLength(5);
    expect(reads).toBe(2);
    expect(failureAfterTool).toContain("TOOL_CALL_RESULT");
    expect(failureAfterTool).not.toContain("RUN_FINISHED");
    const recoveredEvents: string[] = [];
    await agent.runAgent(
      {},
      {
        onEvent: ({ event }) => {
          recoveredEvents.push(event.type);
        },
      },
    );
    expect(prompts).toHaveLength(6);
    expect(reads).toBe(2);
    // Recovery must carry the failed run's tool result into both later requests exactly once, unchanged.
    const emitted = failureAfterToolEvents.find(
      (e) => e.type === "TOOL_CALL_RESULT",
    );
    const asValue = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
    for (const request of [prompts[4], prompts[5]]) {
      const carried = (
        JSON.parse(request) as {
          role: string;
          tool_call_id?: string;
          content?: unknown;
        }[]
      ).filter(
        (m) => m.role === "tool" && m.tool_call_id === emitted?.toolCallId,
      );
      expect(carried).toHaveLength(1);
      expect(asValue(carried[0].content)).toEqual(asValue(emitted?.content));
    }
    expect(recoveredEvents).toContain("RUN_FINISHED");
    expect(recoveredEvents).not.toContain("RUN_ERROR");
    // Require an actual gateway disconnect, not just a client-side final event.
    const second = agent.runAgent({}).catch((error: unknown) => {
      if (!(error instanceof Error && error.name === "AbortError")) throw error;
    });
    await started.promise;
    agent.abortRun();
    await second;
    // The gateway saw the disconnect; the test's own limit bounds the wait (tests/real-clock-bounds.test.ts).
    expect(await stopped.promise).toBe(true);
    expect(prompts).toHaveLength(7);
    outage = true;
    const before = prompts.length;
    const beforeReads = reads;
    const failureEvents: string[] = [];
    let rejected = false;
    try {
      await agent.runAgent(
        {},
        {
          onEvent: ({ event }) => {
            failureEvents.push(event.type);
          },
        },
      );
    } catch {
      rejected = true;
    }
    expect(rejected || failureEvents.includes("RUN_ERROR")).toBe(true);
    expect(prompts.length - before).toBe(1);
    expect(reads).toBe(beforeReads);
    expect(failureEvents).not.toContain("TOOL_CALL_RESULT");
  } finally {
    server?.stop(true);
    gateway.stop(true);
    if (old === undefined) delete process.env.BOT_KEY;
    else process.env.BOT_KEY = old;
  }
}, 15000);

test("advertises the native model gateway only when its fixed gateway is configured", async () => {
  const old = process.env.BOT_KEY;
  try {
    process.env.BOT_KEY = "fixture-key";
    const configured = createPlanner(
      () => null,
      new URL("https://gateway.example.invalid/api/model-provider"),
    );
    const app = await createHonoServer(configured, {
      tools: {},
      browserStream: false,
    });
    expect(
      await (
        await app.request(`/${plannerId}/capabilities`, { headers })
      ).json(),
    ).toEqual({
      custom: {
        "openbot.runGuidance": { version: 1 },
        "openbot.modelGateway": { version: 1 },
      },
    });
    const legacy = createPlanner(
      () => null,
      new URL("https://gateway.example.invalid/v1"),
    );
    const legacyApp = await createHonoServer(legacy, {
      tools: {},
      browserStream: false,
    });
    expect(
      await (
        await legacyApp.request(`/${plannerId}/capabilities`, { headers })
      ).json(),
    ).toEqual({
      custom: { "openbot.runGuidance": { version: 1 } },
    });
  } finally {
    if (old === undefined) delete process.env.BOT_KEY;
    else process.env.BOT_KEY = old;
  }
});

test("native route uses the fixed gateway and renews an expired pass once through middleware", async () => {
  const old = process.env.BOT_KEY;
  const seen: string[] = [];
  const gateway = renewalGateway(seen);
  let server: ReturnType<typeof Bun.serve> | undefined;
  try {
    process.env.BOT_KEY = "fixture-key";
    const root = new URL("/api/model-provider", gateway.url);
    const fixture = createPlanner(
      () => ({
        actor: "a",
        organization: "org",
        thread: "thread",
        resource: "resource",
        gateway: {
          token: "fixture",
          model: "fixture",
          nativeRoute: {
            via: "openai",
            url: root.href,
            policy: "openai-compatible",
            refresh: "refresh-fixture",
          },
        },
        guidance: [
          { description: "OpenBot standing role", value: "ROLE_PROBE" },
          {
            description: "OpenBot granted tools guidance",
            value: "TOOLS_PROBE",
          },
        ],
        readers: {
          loadChannelSpecs: () => Promise.resolve(new Map()),
          loadTrustedShotReferences: () => Promise.resolve([]),
        },
      }),
      root,
    );
    const app = await createHonoServer(fixture, {
      tools: {},
      browserStream: false,
    });
    server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (req) => app.fetch(req),
    });
    const mastraClient = new MastraClient({
      baseUrl: server.url.origin,
      headers,
      retries: 0,
    });
    const agents = await getRemoteAgents({
      mastraClient,
      resourceId: "resource",
    });
    const agent = agents[plannerId];
    agent.threadId = "thread";
    agent.messages = [{ id: "m1", role: "user", content: "Draft a plan" }];
    const events: string[] = [];
    await agent.runAgent(
      {},
      {
        onEvent: ({ event }) => {
          events.push(event.type);
        },
      },
    );
    expect(events).toContain("RUN_FINISHED");
    expect(seen).toEqual(["Bearer fixture", "Bearer fresh-fixture"]);
  } finally {
    server?.stop(true);
    gateway.stop(true);
    if (old === undefined) delete process.env.BOT_KEY;
    else process.env.BOT_KEY = old;
  }
}, 15000);

test("Stop during reader execution aborts the reader and prevents later reference reads", async () => {
  const old = process.env.BOT_KEY;
  let modelCalls = 0;
  const gateway = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      modelCalls++;
      await req.json().catch(() => null);
      const first = modelCalls === 1;
      const delta = first
        ? {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: "call_1",
                type: "function",
                function: {
                  name: "composeShootPlan",
                  arguments: JSON.stringify({
                    channels: ["shopify"],
                    shootName: "Maaji",
                  }),
                },
              },
            ],
          }
        : { role: "assistant", content: "Draft only" };
      const frames = [
        { delta, finish_reason: null },
        { delta: {}, finish_reason: first ? "tool_calls" : "stop" },
      ].map(
        (choice) =>
          "data: " +
          JSON.stringify({
            id: "fixture",
            created: 1,
            model: "fixture",
            object: "chat.completion.chunk",
            choices: [{ index: 0, ...choice }],
          }) +
          "\n\n",
      );
      return new Response(`${frames.join("")}data: [DONE]\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    },
  });
  let server: ReturnType<typeof Bun.serve> | undefined;
  try {
    let channelSignal: AbortSignal | undefined;
    let referenceReads = 0;
    const readerStarted = Promise.withResolvers<void>();
    const fixture = createPlanner(
      () => ({
        actor: "a",
        organization: "org",
        thread: "thread",
        resource: "resource",
        gateway: { token: "fixture", model: "fixture" },
        guidance: [
          { description: "OpenBot standing role", value: "ROLE_PROBE" },
          {
            description: "OpenBot granted tools guidance",
            value: "TOOLS_PROBE",
          },
        ],
        readers: {
          loadChannelSpecs: (_channels, signal) => {
            channelSignal = signal;
            readerStarted.resolve();
            return new Promise<Map<string, ChannelSpec>>((resolve) => {
              if (signal?.aborted) resolve(new Map());
              else
                signal?.addEventListener("abort", () => resolve(new Map()), {
                  once: true,
                });
            });
          },
          loadTrustedShotReferences: () => {
            referenceReads++;
            return Promise.resolve([]);
          },
        },
      }),
      gateway.url,
    );
    const app = await createHonoServer(fixture, {
      tools: {},
      browserStream: false,
    });
    server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: (req) => app.fetch(req),
    });
    const listener = server;
    process.env.BOT_KEY = "fixture-key";
    const mastraClient = new MastraClient({
      baseUrl: listener.url.origin,
      headers,
      retries: 0,
    });
    const agents = await getRemoteAgents({
      mastraClient,
      resourceId: "resource",
    });
    const agent = agents[plannerId];
    agent.threadId = "thread";
    agent.messages = [{ id: "m1", role: "user", content: "Draft Maaji" }];
    const running = agent.runAgent({}).catch((error: unknown) => {
      if (!(error instanceof Error && error.name === "AbortError")) throw error;
    });
    await readerStarted.promise;
    const abortObserved = new Promise<boolean>((resolve) => {
      if (channelSignal?.aborted) resolve(true);
      else
        channelSignal?.addEventListener("abort", () => resolve(true), {
          once: true,
        });
    });
    agent.abortRun();
    // Both settle on the abort; the test's own limit bounds the waits (tests/real-clock-bounds.test.ts).
    await running;
    expect(await abortObserved).toBe(true);
    expect(referenceReads).toBe(0);
  } finally {
    server?.stop(true);
    gateway.stop(true);
    if (old === undefined) delete process.env.BOT_KEY;
    else process.env.BOT_KEY = old;
  }
}, 15000);

test("closes started listeners when fixture initialization fails", async () => {
  let gateway: ReturnType<typeof Bun.serve> | undefined;
  let port = 0;
  let failed = false;
  try {
    gateway = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response("ok"),
    });
    if (gateway.port === undefined) {
      throw new Error("gateway fixture did not bind a port");
    }
    port = gateway.port;
    try {
      createPlanner(() => null, new URL("http://example.invalid/"));
    } catch {
      failed = true;
    }
  } finally {
    gateway?.stop(true);
  }
  expect(failed).toBe(true);
  let reused: ReturnType<typeof Bun.serve> | undefined;
  try {
    reused = Bun.serve({
      hostname: "127.0.0.1",
      port,
      fetch: () => new Response("ok"),
    });
    expect(reused.port).toBe(port);
  } finally {
    reused?.stop(true);
  }
});

test("refuses an unencrypted external gateway", () => {
  expect(() =>
    createPlanner(() => null, new URL("http://example.invalid/")),
  ).toThrow("Invalid Planner gateway");
});
