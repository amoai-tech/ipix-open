import { expect, test } from "bun:test";
import { getRemoteAgents } from "@ag-ui/mastra";
import { MastraClient } from "@mastra/client-js";
import { createHonoServer } from "@mastra/deployer/server";
import { createPlanner, mastra, plannerId } from "./index";

const headers = { authorization: "Bearer fixture-key" };
const stream = `/api/agents/${plannerId}/stream`;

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
  const started = Promise.withResolvers<void>();
  const stopped = Promise.withResolvers<void>();
  const gateway = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      prompts.push(JSON.stringify((await req.json()).messages));
      if (prompts.length === 3) {
        started.resolve();
        req.signal.addEventListener("abort", () => stopped.resolve(), {
          once: true,
        });
        await Promise.race([stopped.promise, Bun.sleep(2500)]);
      }
      const first = prompts.length === 1;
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
  const fixture = createPlanner(async (req) => {
    if (req.headers.has("x-wrong-actor")) return null;
    return {
      actor: "a",
      organization: "org",
      thread: "thread",
      resource: "resource",
      gateway: { url: gateway.url.href, token: "fixture", model: "fixture" },
      guidance: [
        { description: "OpenBot standing role", value: "ROLE_PROBE" },
        { description: "OpenBot granted tools guidance", value: "TOOLS_PROBE" },
      ],
      readers: {
        loadChannelSpecs: async () => new Map(),
        loadTrustedShotReferences: async () => [],
      },
    };
  });
  const app = await createHonoServer(fixture, {
    tools: {},
    browserStream: false,
  });
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (req) => app.fetch(req),
  });
  try {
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
    expect(prompts).toHaveLength(0);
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

    expect(prompts).toHaveLength(2);
    for (const prompt of prompts) {
      for (const probe of ["ROLE_PROBE", "TOOLS_PROBE"])
        expect(prompt.split(probe)).toHaveLength(2);
    }
    expect(events.join(" ")).toContain("TOOL_CALL_RESULT");
    expect(events.join(" ")).toContain("needs_input");
    expect(events.join(" ")).toContain("RUN_FINISHED");
    // Require an actual gateway disconnect, not just a client-side final event.
    const second = agent.runAgent({}).catch((error: unknown) => {
      if (!(error instanceof Error && error.name === "AbortError")) throw error;
    });
    await started.promise;
    agent.abortRun();
    await second;
    expect(
      await Promise.race([
        stopped.promise.then(() => true),
        Bun.sleep(1500).then(() => false),
      ]),
    ).toBe(true);
    expect(prompts).toHaveLength(3);
  } finally {
    server.stop(true);
    gateway.stop(true);
    if (old === undefined) delete process.env.BOT_KEY;
    else process.env.BOT_KEY = old;
  }
}, 15000);
