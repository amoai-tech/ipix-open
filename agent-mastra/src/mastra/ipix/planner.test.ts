import { expect, test } from "bun:test";
import { createOpenAI } from "@ai-sdk/openai";
import { Mastra } from "@mastra/core/mastra";
import { createHonoServer } from "@mastra/deployer/server";
import {
  createProductionPlanner,
  PLANNER_PATH,
  type PlannerGrant,
  plannerId,
} from "./planner";

const readers = {
  loadChannelSpecs: () => Promise.resolve(new Map()),
  loadTrustedShotReferences: () => Promise.resolve([]),
} as unknown as PlannerGrant["readers"];
const grant: PlannerGrant = {
  actor: "actor-1",
  organization: "org-1",
  resource: "res-1",
  thread: "thr-1",
  readers,
};
const run = (thread: string, resource: string, content = "plan six looks") =>
  JSON.stringify({
    messages: [{ id: "m1", role: "user", content }],
    memory: { thread, resource },
    runId: "run-1",
  });
const call = async (
  gate: ReturnType<typeof createProductionPlanner>["gate"],
  method: string,
  path: string,
  body?: string,
) => {
  let passed = false;
  let status = 0;
  await gate(
    {
      req: { raw: new Request(`http://x${path}`, { method, body }) },
      json: (_b, s) => {
        status = s ?? 200;
        return new Response(null, { status });
      },
    },
    () => {
      passed = true;
      return Promise.resolve();
    },
  );
  return { passed, status };
};

test("by default a customer run is refused and never reaches the agent", async () => {
  const { gate } = createProductionPlanner("openai/gpt-4o-mini");
  const out = await call(
    gate,
    "POST",
    `${PLANNER_PATH}/stream`,
    run("thr-1", "res-1"),
  );
  expect(out).toEqual({ passed: false, status: 403 });
});

test("a verified grant passes only for its own thread and resource", async () => {
  const { gate } = createProductionPlanner("openai/gpt-4o-mini", () => grant);
  expect(
    await call(gate, "POST", `${PLANNER_PATH}/stream`, run("thr-1", "res-1")),
  ).toEqual({ passed: true, status: 0 });
  expect(
    (await call(gate, "POST", `${PLANNER_PATH}/stream`, run("thr-2", "res-1")))
      .passed,
  ).toBe(false);
  expect(
    (await call(gate, "POST", `${PLANNER_PATH}/stream`, run("thr-1", "res-2")))
      .passed,
  ).toBe(false);
});

test("an authorizer that throws, or a malformed grant, refuses", async () => {
  const boom = createProductionPlanner("openai/gpt-4o-mini", () => {
    throw new Error("boom");
  });
  expect(
    (
      await call(
        boom.gate,
        "POST",
        `${PLANNER_PATH}/stream`,
        run("thr-1", "res-1"),
      )
    ).status,
  ).toBe(403);
  const bad = createProductionPlanner("openai/gpt-4o-mini", () => ({
    ...grant,
    actor: "",
  }));
  expect(
    (
      await call(
        bad.gate,
        "POST",
        `${PLANNER_PATH}/stream`,
        run("thr-1", "res-1"),
      )
    ).status,
  ).toBe(403);
});

test("an encoded agent id or ?agentId= cannot reach the Planner without a grant", async () => {
  const { gate } = createProductionPlanner("openai/gpt-4o-mini");
  const body = run("thr-1", "res-1");
  expect(
    (
      await call(
        gate,
        "POST",
        "/api/agents/production%2Dplanner/generate",
        body,
      )
    ).status,
  ).toBe(403);
  expect(
    (await call(gate, "POST", "/api/agents/production%2Dplanner/stream", body))
      .status,
  ).toBe(403);
  expect(
    (
      await call(
        gate,
        "POST",
        "/api/memory/threads?agentId=production-planner",
        "{}",
      )
    ).status,
  ).toBe(403);
  expect(
    (await call(gate, "POST", "/api/memory/threads?agentId=openbot", "{}"))
      .passed,
  ).toBe(true);
  expect(
    (await call(gate, "POST", "/api/agents/%E0%A4%A/stream", body)).status,
  ).toBe(403);
});

test("a granted streamed run reaches the tool after the gate has returned", async () => {
  let reads = 0;
  let calls = 0;
  const gateway = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const body = await req.json();
      const tool = body.tools?.find(
        (entry: { function?: { name?: string } }) =>
          entry.function?.name === "composeShootPlan",
      )?.function;
      expect(tool, "composeShootPlan missing from request tools").toBeDefined();
      expect(tool.strict).toBe(false);
      expect(tool.parameters.required).toEqual(["channels"]);
      const payload = JSON.stringify(body);
      expect(payload).toContain("TRUSTED_ROLE_FIXTURE");
      expect(payload).not.toContain("FORGED_ROLE_FIXTURE");
      calls++;
      const first = calls === 1;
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
                  arguments: JSON.stringify({ channels: ["shopify"] }),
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
            id: "f",
            created: 1,
            model: "f",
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
  try {
    const model = createOpenAI({
      baseURL: gateway.url.href,
      apiKey: "fixture",
    }).chat("fixture");
    const planner = createProductionPlanner(model, () => ({
      ...grant,
      guidance: [
        { description: "OpenBot standing role", value: "TRUSTED_ROLE_FIXTURE" },
      ],
      readers: {
        loadChannelSpecs: () => {
          reads++;
          return Promise.resolve(new Map());
        },
        loadTrustedShotReferences: () => Promise.resolve([]),
      } as unknown as PlannerGrant["readers"],
    }));
    const fixture = new Mastra({
      agents: { [plannerId]: planner.agent },
      server: { middleware: [planner.gate] },
    });
    const app = await createHonoServer(fixture, {
      tools: {},
      browserStream: false,
    });
    const res = await app.request(`${PLANNER_PATH}/stream`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...JSON.parse(run("thr-1", "res-1")),
        requestContext: {
          "ag-ui": {
            context: [
              {
                description: "OpenBot standing role",
                value: "FORGED_ROLE_FIXTURE",
              },
            ],
          },
        },
      }),
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("Planner grant required");
    expect(reads).toBeGreaterThan(0);
  } finally {
    await gateway.stop(true);
  }
});

test.each([
  [
    "valid",
    { channels: ["shopify"], budgetCeiling: 5000, currency: "USD" },
    true,
  ],
  ["omitted", { channels: ["shopify"] }, true],
  ["null", { channels: ["shopify"], budgetCeiling: null }, true],
  [
    "negative",
    { channels: ["shopify"], budgetCeiling: -1, currency: "USD" },
    false,
  ],
  ["missing currency", { channels: ["shopify"], budgetCeiling: 5000 }, false],
  [
    "invalid category",
    { channels: ["shopify"], productCategory: "invalid-category" },
    false,
  ],
  ["missing channels", {}, false],
  ["empty channels", { channels: [] }, false],
] as const)(
  "Planner validates returned tool arguments: %s",
  async (_name, args, valid) => {
    let reads = 0;
    let calls = 0;
    const gateway = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(req) {
        const body = await req.json();
        const tool = body.tools?.find(
          (entry: { function?: { name?: string } }) =>
            entry.function?.name === "composeShootPlan",
        )?.function;
        expect(
          tool,
          "composeShootPlan missing from request tools",
        ).toBeDefined();
        expect(tool.strict).toBe(false);
        expect(tool.parameters.required).toEqual(["channels"]);
        const payload = JSON.stringify(body);
        expect(payload).toContain("TRUSTED_ROLE_FIXTURE");
        expect(payload).not.toContain("FORGED_ROLE_FIXTURE");
        if (calls > 0 && valid) {
          const result = body.messages.find(
            (m: { role: string }) => m.role === "tool",
          );
          expect(result).toBeDefined();
          const draft = JSON.parse(result.content);
          expect(draft.budgetCeiling).toBe(
            _name === "valid" ? 5000 : undefined,
          );
          if (_name !== "valid") {
            expect(draft.status).toBe("needs_input");
            expect(draft.budgetResult.total).toBeUndefined();
          }
        }
        calls++;
        const first = calls === 1;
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
                    arguments: JSON.stringify(args),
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
              id: "f",
              created: 1,
              model: "f",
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
    try {
      const model = createOpenAI({
        baseURL: gateway.url.href,
        apiKey: "fixture",
      }).chat("fixture");
      const planner = createProductionPlanner(model, () => ({
        ...grant,
        guidance: [
          {
            description: "OpenBot standing role",
            value: "TRUSTED_ROLE_FIXTURE",
          },
        ],
        readers: {
          loadChannelSpecs: () => {
            reads++;
            return Promise.resolve(new Map());
          },
          loadTrustedShotReferences: () => Promise.resolve([]),
        } as unknown as PlannerGrant["readers"],
      }));
      const fixture = new Mastra({
        agents: { [plannerId]: planner.agent },
        server: { middleware: [planner.gate] },
      });
      const app = await createHonoServer(fixture, {
        tools: {},
        browserStream: false,
      });
      const res = await app.request(`${PLANNER_PATH}/stream`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...JSON.parse(run("thr-1", "res-1")),
          requestContext: {
            "ag-ui": {
              context: [
                {
                  description: "OpenBot standing role",
                  value: "FORGED_ROLE_FIXTURE",
                },
              ],
            },
          },
        }),
      });
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).not.toContain("Planner grant required");
      expect(reads > 0).toBe(valid);
    } finally {
      await gateway.stop(true);
    }
  },
);

test("discovery and the openbot agent are untouched; other Planner routes stay refused", async () => {
  const { gate } = createProductionPlanner("openai/gpt-4o-mini");
  expect((await call(gate, "GET", PLANNER_PATH)).passed).toBe(true);
  expect(
    (await call(gate, "POST", "/api/agents/openbot/stream", run("t", "r")))
      .passed,
  ).toBe(true);
  expect(
    (
      await call(
        gate,
        "POST",
        `${PLANNER_PATH}/generate`,
        run("thr-1", "res-1"),
      )
    ).status,
  ).toBe(403);
  expect(
    (await call(gate, "POST", "/api/workflows/production-planner/start", "{}"))
      .status,
  ).toBe(403);
});

test("malformed authorized guidance fails closed", async () => {
  const role = { description: "OpenBot standing role", value: "Trusted role" };
  for (const guidance of [
    [],
    [role, role],
    [{ ...role, value: " " }],
    [{ ...role, value: "x".repeat(16001) }],
    [{ ...role, description: "unknown" }],
  ]) {
    const { gate } = createProductionPlanner("openai/gpt-4o-mini", () => ({
      ...grant,
      guidance,
    }));
    expect(
      await call(gate, "POST", `${PLANNER_PATH}/stream`, run("thr-1", "res-1")),
    ).toEqual({ passed: false, status: 403 });
  }
});

test("oversized request never reaches authorizer", async () => {
  let authorized = 0;
  const { gate } = createProductionPlanner("openai/gpt-4o-mini", () => {
    authorized++;
    return grant;
  });
  expect(
    await call(
      gate,
      "POST",
      `${PLANNER_PATH}/stream`,
      "x".repeat(256 * 1024 + 1),
    ),
  ).toEqual({ passed: false, status: 413 });
  expect(authorized).toBe(0);
});

test("request cancelled during authorization cannot enter agent", async () => {
  const controller = new AbortController();
  const { gate } = createProductionPlanner("openai/gpt-4o-mini", () => {
    controller.abort();
    return grant;
  });
  let passed = false;
  let status = 0;
  await gate(
    {
      req: {
        raw: new Request(`http://x${PLANNER_PATH}/stream`, {
          method: "POST",
          body: run("thr-1", "res-1"),
          signal: controller.signal,
        }),
      },
      json: (_body, s) => {
        status = s ?? 200;
        return new Response(null, { status });
      },
    },
    () => {
      passed = true;
      return Promise.resolve();
    },
  );
  expect(passed).toBe(false);
  expect(status).toBe(403);
});

test("concurrent customer streams keep authorized guidance isolated", async () => {
  const payloads: string[] = [];
  const bothArrived = Promise.withResolvers<undefined>();
  const gateway = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      payloads.push(JSON.stringify(await req.json()));
      // Neither answers until both have asked, so the two runs are open at the same time.
      if (payloads.length === 2) bothArrived.resolve(undefined);
      await bothArrived.promise;
      return new Response(
        "data: " +
          JSON.stringify({
            id: "f",
            created: 1,
            model: "f",
            object: "chat.completion.chunk",
            choices: [
              {
                index: 0,
                delta: { role: "assistant", content: "Draft" },
                finish_reason: "stop",
              },
            ],
          }) +
          "\n\ndata: [DONE]\n\n",
        { headers: { "content-type": "text/event-stream" } },
      );
    },
  });
  try {
    const planner = createProductionPlanner(
      createOpenAI({ baseURL: gateway.url.href, apiKey: "fixture" }).chat(
        "fixture",
      ),
      (req) => {
        const customer = req.headers.get("x-fixture-customer");
        if (customer !== "A" && customer !== "B") return null;
        return {
          ...grant,
          actor: `actor-${customer}`,
          organization: `org-${customer}`,
          thread: `thread-${customer}`,
          resource: `resource-${customer}`,
          guidance: [
            {
              description: "OpenBot standing role",
              value: `PRIVATE_ROLE_${customer}`,
            },
          ],
        };
      },
    );
    const app = await createHonoServer(
      new Mastra({
        agents: { [plannerId]: planner.agent },
        server: { middleware: [planner.gate] },
      }),
      { tools: {}, browserStream: false },
    );
    await Promise.all(
      ["A", "B"].map(async (customer) => {
        const res = await app.request(`${PLANNER_PATH}/stream`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-fixture-customer": customer,
          },
          body: run(
            `thread-${customer}`,
            `resource-${customer}`,
            `QUESTION_${customer}`,
          ),
        });
        expect(res.status).toBe(200);
        await res.text();
      }),
    );
    expect(payloads.length).toBe(2);
    for (const customer of ["A", "B"]) {
      const own = payloads.filter((p) =>
        p.includes(`PRIVATE_ROLE_${customer}`),
      );
      expect(own.length).toBe(1);
      // On this customer's own question, so swapped guidance fails too.
      expect(own[0]).toContain(`QUESTION_${customer}`);
      expect(own[0]).not.toContain(
        `PRIVATE_ROLE_${customer === "A" ? "B" : "A"}`,
      );
    }
  } finally {
    await gateway.stop(true);
  }
});

test("native agent discovery works without a customer grant", async () => {
  const planner = createProductionPlanner("openai/gpt-4o-mini");
  const app = await createHonoServer(
    new Mastra({
      agents: { [plannerId]: planner.agent },
      server: { middleware: [planner.gate] },
    }),
    { tools: {}, browserStream: false },
  );
  for (const path of ["/api/agents", PLANNER_PATH]) {
    const response = await app.request(path);
    expect(response.status).toBe(200);
    const body = await response.json();
    const agent =
      path === PLANNER_PATH
        ? body
        : new Map<string, typeof body>(Object.entries(body)).get(plannerId);
    expect(agent.name).toBe("Production Assistant");
    expect(agent.instructions).toContain("draft only");
  }
});

test("stopping a run mid-draft cancels the read under way and starts no other", async () => {
  const gateway = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      const chunk = (delta: object, finish_reason: string | null) =>
        `data: ${JSON.stringify({ id: "f", created: 1, model: "f", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
      const call = {
        index: 0,
        id: "call_1",
        type: "function",
        function: {
          name: "composeShootPlan",
          arguments: JSON.stringify({ channels: ["shopify"] }),
        },
      };
      return new Response(
        `${chunk({ role: "assistant", tool_calls: [call] }, null)}${chunk({}, "tool_calls")}data: [DONE]\n\n`,
        { headers: { "content-type": "text/event-stream" } },
      );
    },
  });
  const reading = Promise.withResolvers<undefined>();
  const stopped = Promise.withResolvers<undefined>();
  let references = 0;
  try {
    const planner = createProductionPlanner(
      createOpenAI({ baseURL: gateway.url.href, apiKey: "fixture" }).chat(
        "fixture",
      ),
      () => ({
        ...grant,
        readers: {
          loadChannelSpecs: async (_channels, signal) => {
            signal?.addEventListener(
              "abort",
              () => {
                stopped.resolve(undefined);
              },
              {
                once: true,
              },
            );
            reading.resolve(undefined);
            await stopped.promise;
            return new Map();
          },
          loadTrustedShotReferences: () => {
            references++;
            return Promise.resolve([]);
          },
        },
      }),
    );
    const app = await createHonoServer(
      new Mastra({
        agents: { [plannerId]: planner.agent },
        server: { middleware: [planner.gate] },
      }),
      { tools: {}, browserStream: false },
    );
    const person = new AbortController();
    const res = await app.request(`${PLANNER_PATH}/stream`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: run("thr-1", "res-1"),
      signal: person.signal,
    });
    const text = res.text().catch(() => "");
    await reading.promise;
    person.abort();
    await stopped.promise;
    await text;
    expect(references).toBe(0);
  } finally {
    await gateway.stop(true);
  }
});

type CancellationSignal = ReturnType<typeof Promise.withResolvers<undefined>>;

function cancellationGateway({
  started,
  stopped,
  both,
  finishB,
  cancelled,
}: {
  started: CancellationSignal;
  stopped: CancellationSignal;
  both: CancellationSignal;
  finishB: CancellationSignal;
  cancelled: Set<string>;
}) {
  let arrivals = 0;
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const payload = JSON.stringify(await req.json());
      const customer = payload.includes("QUESTION_A") ? "A" : "B";
      const stop = () => {
        cancelled.add(customer);
        if (customer === "A") stopped.resolve();
      };
      req.signal.addEventListener("abort", stop, { once: true });
      const encoder = new TextEncoder();
      return new Response(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(
              encoder.encode(
                'data: {"id":"f","created":1,"model":"fixture","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"role":"assistant","content":"Draft"},"finish_reason":null}]}\n\n',
              ),
            );
            if (customer === "A") started.resolve();
            if (++arrivals === 2) both.resolve();
            if (customer === "B") {
              await finishB.promise;
              controller.enqueue(
                encoder.encode(
                  'data: {"id":"f","created":1,"model":"fixture","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":" completed"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
                ),
              );
              controller.close();
            }
          },
          cancel: stop,
        }),
        { headers: { "content-type": "text/event-stream" } },
      );
    },
  });
}

async function cancellationAgent(
  client: import("@mastra/client-js").MastraClient,
  customer: string,
) {
  const { getRemoteAgents } = await import("@ag-ui/mastra");
  const agents = await getRemoteAgents({
    mastraClient: client,
    resourceId: `res-${customer}`,
  });
  const agent = new Map(Object.entries(agents)).get(plannerId);
  if (!agent) throw new Error("Production Planner missing from agent roster");
  agent.threadId = `thr-${customer}`;
  agent.messages = [
    { id: `m-${customer}`, role: "user", content: `QUESTION_${customer}` },
  ];
  return agent;
}

async function cancellationServer(
  gateway: ReturnType<typeof cancellationGateway>,
) {
  const planner = createProductionPlanner(
    createOpenAI({ baseURL: gateway.url.href, apiKey: "fixture" }).chat(
      "fixture",
    ),
    async (req) => {
      const body = await req.json();
      const customer = body.memory.resource === "res-A" ? "A" : "B";
      return {
        ...grant,
        actor: `actor-${customer}`,
        organization: `org-${customer}`,
        resource: `res-${customer}`,
        thread: `thr-${customer}`,
      };
    },
  );
  const app = await createHonoServer(
    new Mastra({
      agents: { [plannerId]: planner.agent },
      server: { middleware: [planner.gate] },
    }),
    { tools: {}, browserStream: false },
  );
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (req) => app.fetch(req),
  });
}

test("AG-UI Stop closes only the cancelled customer's active model stream", async () => {
  const { MastraClient } = await import("@mastra/client-js");
  const started = Promise.withResolvers<undefined>();
  const stopped = Promise.withResolvers<undefined>();
  const both = Promise.withResolvers<undefined>();
  const finishB = Promise.withResolvers<undefined>();
  const cancelled = new Set<string>();
  const gateway = cancellationGateway({
    started,
    stopped,
    both,
    finishB,
    cancelled,
  });
  const server = await cancellationServer(gateway);
  try {
    const client = new MastraClient({ baseUrl: server.url.origin, retries: 0 });
    const [a, b] = await Promise.all([
      cancellationAgent(client, "A"),
      cancellationAgent(client, "B"),
    ]);
    const runningA = a.runAgent({}).catch((error) => {
      if (error?.name !== "AbortError") throw error;
    });
    const runningB = b.runAgent({});
    await started.promise;
    await both.promise;
    a.abortRun();
    await stopped.promise;
    expect([...cancelled]).toEqual(["A"]);
    finishB.resolve();
    await Promise.all([runningA, runningB]);
    expect(
      b.messages.some(
        (message) =>
          message.role === "assistant" &&
          String(message.content).includes("completed"),
      ),
    ).toBe(true);
    expect(cancelled.has("B")).toBe(false);
  } finally {
    finishB.resolve();
    await Promise.all([server.stop(true), gateway.stop(true)]);
  }
}, 5000);
