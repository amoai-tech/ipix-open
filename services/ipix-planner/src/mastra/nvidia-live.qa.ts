import assert from "node:assert/strict";
import { getRemoteAgents } from "@ag-ui/mastra";
import { MastraClient } from "@mastra/client-js";
import { createHonoServer } from "@mastra/deployer/server";
import type { ChannelSpec } from "../planning";
import { createPlanner, plannerId } from "./index";

const key = process.env.NVIDIA_API_KEY;
assert(key?.startsWith("nvapi-"), "Approved NVIDIA credential required");
const model = "nvidia/nemotron-3.5-lightning-30b-a3b";
const endpoint = "https://integrate.api.nvidia.com/v1/chat/completions";
const old = process.env.BOT_KEY;
process.env.BOT_KEY = "local-qa-fixture";
let phase = "A";
let reads = 0,
  references = 0;
let hold = false;
const readerStarted = Promise.withResolvers<void>();
const readerStopped = Promise.withResolvers<void>();
const modelStarted = Promise.withResolvers<void>();
const modelStopped = Promise.withResolvers<void>();
const calls: {
  phase: string;
  messages: {
    role: string;
    content?: unknown;
    tool_call_id?: string;
    tool_calls?: { id: string }[];
  }[];
}[] = [];
const gateway = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  idleTimeout: 60,
  async fetch(req) {
    if (
      req.method !== "POST" ||
      new URL(req.url).pathname !== "/chat/completions" ||
      req.headers.get("authorization") !== "Bearer fixture"
    )
      return new Response(null, { status: 403 });
    const body = await req.json();
    assert.equal(body.model, model);
    assert(calls.length < 12, "QA request budget exceeded");
    calls.push({ phase, messages: body.messages });
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ ...body, max_tokens: 2048 }),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(45000)]),
    });
    console.log("Provider HTTP", response.status);
    if (phase === "D" && response.ok && response.body) {
      const reader = response.body.getReader();
      const first = await reader.read();
      assert(
        !first.done && first.value.length > 0,
        "No active provider stream",
      );
      req.signal.addEventListener(
        "abort",
        () => {
          void reader
            .cancel()
            .catch(() => {})
            .finally(() => modelStopped.resolve());
        },
        { once: true },
      );
      modelStarted.resolve();
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(first.value);
          },
          cancel() {
            return reader.cancel().finally(() => modelStopped.resolve());
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      );
    }
    if (!response.ok)
      return new Response("Provider rejected QA request", {
        status: response.status,
      });
    return new Response(response.body, {
      headers: {
        "content-type":
          response.headers.get("content-type") ?? "text/event-stream",
      },
    });
  },
});
let server: ReturnType<typeof Bun.serve> | undefined;
const deadline = setTimeout(() => {
  console.error("QA deadline exceeded");
  process.exit(1);
}, 240000);
try {
  const fixture = createPlanner(
    () => ({
      actor: "qa-actor",
      organization: "qa-org",
      thread: "thread",
      resource: "resource",
      gateway: { token: "fixture", model },
      guidance: [
        {
          description: "OpenBot standing role",
          value: `ROLE_${phase} Fictional fashion production assistant.`,
        },
        {
          description: "OpenBot granted tools guidance",
          value: `TOOLS_${phase} Use composeShootPlan for drafts only.`,
        },
      ],
      readers: {
        loadChannelSpecs: async (_channels, signal) => {
          reads++;
          if (hold) {
            readerStarted.resolve();
            await new Promise<void>((resolve) => {
              if (signal?.aborted) resolve();
              else
                signal?.addEventListener("abort", () => resolve(), {
                  once: true,
                });
            });
            readerStopped.resolve();
          }
          return new Map<string, ChannelSpec>();
        },
        loadTrustedShotReferences: async () => {
          references++;
          return [];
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
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 60,
    fetch: (req) => app.fetch(req),
  });
  const client = new MastraClient({
    baseUrl: server.url.origin,
    headers: { authorization: "Bearer local-qa-fixture" },
    retries: 0,
  });
  async function fresh(
    prompt = "Call composeShootPlan with only shootName Solara Swim and channels [shopify]. Omit all other optional fields; do not invent product references. After the result, explicitly report its status needs_input if that is the actual status. Never save.",
  ) {
    const agent = (
      await getRemoteAgents({ mastraClient: client, resourceId: "resource" })
    )[plannerId];
    agent.threadId = "thread";
    agent.messages = [
      { id: crypto.randomUUID(), role: "user", content: prompt },
    ];
    return agent;
  }
  async function run() {
    const agent = await fresh();
    const events: {
      type: string;
      toolCallId?: string;
      toolCallName?: string;
      content?: string;
      delta?: string;
    }[] = [];
    await agent.runAgent(
      {},
      {
        onEvent: ({ event }) => {
          events.push(event);
        },
      },
    );
    const wire = JSON.stringify(events);
    assert(wire.includes("TOOL_CALL_START"), "Native tool call missing");
    assert(
      wire.includes("TOOL_CALL_RESULT") && wire.includes("needs_input"),
      "Actual draft result missing",
    );
    assert(
      wire.includes("RUN_FINISHED") && !wire.includes("RUN_ERROR"),
      "Run not completed",
    );
    const successful = events.filter(
      (e) =>
        e.type === "TOOL_CALL_RESULT" &&
        JSON.stringify(e).includes("needs_input"),
    );
    assert.equal(successful.length, 1, "Expected one successful draft result");
    const id = successful[0].toolCallId;
    assert(
      id &&
        events.some(
          (e) =>
            e.type === "TOOL_CALL_START" &&
            e.toolCallId === id &&
            e.toolCallName === "composeShootPlan",
        ),
      "Successful tool identity mismatch",
    );
    assert(
      calls
        .filter((c) => c.phase === phase)
        .some((c) =>
          c.messages.some(
            (m) =>
              m.role === "tool" &&
              m.tool_call_id === id &&
              JSON.stringify(m.content).includes("needs_input"),
          ),
        ),
      "Successful result not sent to model",
    );
    const final = events
      .filter((e) => e.type === "TEXT_MESSAGE_CONTENT")
      .map((e) => e.delta ?? "")
      .join("");
    assert(
      /needs[_ -]input/i.test(final),
      "Final response did not report actual draft status",
    );
    console.log(
      "PASS native tool call, exact successful result identity and grounded status",
      phase,
    );
  }
  await run();
  assert.equal(reads, 1);
  assert.equal(references, 1);
  const first = calls.filter((c) => c.phase === "A");
  assert(first.length >= 2);
  const ids = first.flatMap((c) =>
    c.messages.flatMap((m) => m.tool_calls?.map((t) => t.id) ?? []),
  );
  assert(
    first
      .slice(1)
      .some((c) =>
        c.messages.some(
          (m) => m.role === "tool" && ids.includes(m.tool_call_id ?? ""),
        ),
      ),
    "Matching tool continuation missing",
  );
  console.log("PASS actual tool execution and matching continuation");
  phase = "B";
  hold = true;
  const agent = await fresh();
  const running = agent.runAgent({}).catch((e) => {
    if (e?.name !== "AbortError") throw e;
  });
  await Promise.race([
    readerStarted.promise,
    running.then(() => {
      throw Error("Reader not reached");
    }),
    Bun.sleep(50000).then(() => {
      throw Error("Reader timeout");
    }),
  ]);
  agent.abortRun();
  await Promise.race([
    readerStopped.promise,
    Bun.sleep(3000).then(() => {
      throw Error("Reader abort not observed");
    }),
  ]);
  await Promise.race([
    running,
    Bun.sleep(3000).then(() => {
      throw Error("Run not settled");
    }),
  ]);
  assert.equal(references, 1);
  console.log(
    "PASS live-triggered tool cancellation; no subsequent reference read",
  );
  phase = "C";
  hold = false;
  await run();
  assert.equal(reads, 3);
  assert.equal(references, 2);
  phase = "D";
  const active = await fresh(
    "Write a long fictional fashion campaign description. Do not call tools.",
  );
  const activeRun = active.runAgent({}).catch((e) => {
    if (e?.name !== "AbortError") throw e;
  });
  await Promise.race([
    modelStarted.promise,
    activeRun.then(() => {
      throw Error("Model stream not reached");
    }),
    Bun.sleep(50000).then(() => {
      throw Error("Model start timeout");
    }),
  ]);
  active.abortRun();
  await Promise.race([
    modelStopped.promise,
    Bun.sleep(3000).then(() => {
      throw Error("Upstream reader cancellation missing");
    }),
  ]);
  await Promise.race([
    activeRun,
    Bun.sleep(3000).then(() => {
      throw Error("Active model run not settled");
    }),
  ]);
  assert.equal(reads, 3);
  assert.equal(references, 2);
  console.log("PASS active live provider stream cancellation");
  for (const call of calls) {
    const system = JSON.stringify(
      call.messages.filter((m) => m.role === "system"),
    );
    for (const marker of ["ROLE_", "TOOLS_"]) {
      assert.equal(
        system.split(marker + call.phase).length,
        2,
        "Guidance missing or duplicated",
      );
      for (const other of ["A", "B", "C", "D"].filter((x) => x !== call.phase))
        assert(!system.includes(marker + other), "Stale guidance");
    }
  }
  console.log(
    "PASS changed guidance exactly once per model request and recovery; calls",
    calls.length,
  );
} catch {
  console.error("FAIL live QA; inspect sanitized checkpoints above");
  process.exitCode = 1;
} finally {
  clearTimeout(deadline);
  server?.stop(true);
  gateway.stop(true);
  if (old === undefined) delete process.env.BOT_KEY;
  else process.env.BOT_KEY = old;
}
