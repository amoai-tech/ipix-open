import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { getRemoteAgents } from "@ag-ui/mastra";
import { createOpenAI } from "@ai-sdk/openai";
import { MastraClient } from "@mastra/client-js";
import { Mastra } from "@mastra/core/mastra";
import { createHonoServer } from "@mastra/deployer/server";
import {
  createProductionPlanner,
  plannerId,
} from "../../src/mastra/ipix/planner";
import type { ChannelSpec } from "../../src/mastra/ipix/planning";
import {
  cancelOnce,
  cancelProviderReader,
  observeActiveReader,
  requireLiveQA,
} from "./qa-guards";
import {
  cleanupQA,
  createProviderPacer,
  createRequestBudget,
  qaFailure,
} from "./qa-live-control";
import { nvidiaQARequest } from "./qa-nvidia";
import {
  nvidiaProvider,
  requiredNvidiaModels,
  requiredScenarios,
  validNvidiaEvidence,
} from "./qa-nvidia-evidence";
import {
  finalDraftText,
  verifyDraftResult,
  verifyMissingDraft,
} from "./qa-results";
import { createDeadline, withTimeout } from "./qa-timeout";

// Approved live QA only: IPIX_LIVE_QA=1 bun --no-env-file test/qa/nvidia-live.qa.ts
// Inject NVIDIA_API_KEY securely; never load a project .env here.
const key = requireLiveQA(process.env);
const revision = Bun.spawnSync(["git", "rev-parse", "HEAD"]);
const clean = Bun.spawnSync(["git", "status", "--porcelain"]);
assert.equal(revision.exitCode, 0, "QA revision unavailable");
assert.equal(clean.exitCode, 0, "QA worktree status unavailable");
assert.equal(
  clean.stdout.toString().trim(),
  "",
  "QA requires a clean worktree",
);
const identity = {
  lockSha256: new Bun.CryptoHasher("sha256")
    .update(
      await Bun.file(new URL("../../bun.lock", import.meta.url)).arrayBuffer(),
    )
    .digest("hex"),
  revision: revision.stdout.toString().trim(),
  core: (
    await Bun.file(
      new URL("../../node_modules/@mastra/core/package.json", import.meta.url),
    ).json()
  ).version,
};
const model = process.env.IPIX_QA_MODEL ?? nvidiaProvider.model;
assert(
  requiredNvidiaModels.some((allowed) => allowed === model),
  "Unsupported QA model",
);
const endpoint = nvidiaProvider.endpoint;
const old = process.env.BOT_KEY;
process.env.BOT_KEY = "local-qa-fixture";
let phase = "A";
let reads = 0,
  references = 0;
let hold = false;
const limit = Number(process.env.IPIX_QA_REQUEST_LIMIT ?? "15");
assert(
  Number.isInteger(limit) && limit > 0 && limit <= 15,
  "Invalid QA request limit",
);
const budget = createRequestBudget(limit);
const pacer = createProviderPacer(Date.now, (ms, signal) =>
  sleep(ms, undefined, { signal }),
);
const readerStarted = Promise.withResolvers<boolean>();
const readerStopped = Promise.withResolvers<boolean>();
const modelStarted = Promise.withResolvers<boolean>();
const modelStopped = Promise.withResolvers<boolean>();
const calls: {
  phase: string;
  messages: {
    role: string;
    content?: unknown;
    tool_call_id?: string;
    tool_calls?: { id: string }[];
  }[];
}[] = [];
async function holdProviderStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  upstream: AbortSignal,
) {
  const reader = body.getReader();
  const first = await reader.read();
  assert(!first.done && first.value.length > 0, "No active provider stream");
  const activity = observeActiveReader(reader, signal);
  void activity.observation.catch(() => {
    modelStopped.reject(new Error("Provider reader cancellation failed"));
  });
  const cancel = cancelOnce(async () => {
    await activity.beginCancellation();
    await cancelProviderReader(reader, upstream, signal);
  });
  const observeCancellation = async () => {
    try {
      activity.assertActive();
      await cancel();
      await activity.observation;
      activity.assertActive();
      modelStopped.resolve(true);
    } catch {
      modelStopped.reject(new Error("Provider reader cancellation failed"));
    } finally {
      signal.removeEventListener("abort", onRequestAbort);
    }
  };
  // Attach a handler immediately, including before the test awaits this signal.
  void modelStopped.promise.catch(() => {
    console.error("Provider cancellation failed");
  });
  const onRequestAbort = () => {
    void observeCancellation();
  };
  signal.addEventListener("abort", onRequestAbort, { once: true });
  if (signal.aborted) onRequestAbort();
  modelStarted.resolve(true);
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(first.value);
      },
      cancel() {
        return observeCancellation();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}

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
    const waiting = AbortSignal.any([req.signal, deadline.signal]);
    await pacer.wait(waiting);
    if (!budget.take()) {
      return new Response("QA request budget exceeded", { status: 429 });
    }
    if (deadline.signal.aborted) return new Response(null, { status: 503 });
    calls.push({ phase, messages: body.messages });
    const upstream = AbortSignal.any([
      req.signal,
      deadline.signal,
      AbortSignal.timeout(45000),
    ]);
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(nvidiaQARequest(body, true)),
      signal: upstream,
    });
    pacer.observe(response.status, response.headers.get("retry-after"));
    console.log("Provider HTTP", response.status);
    if (phase === "D" && response.ok && response.body) {
      return holdProviderStream(response.body, req.signal, upstream);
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
let stopServer: (() => void) | undefined;
let abortActive: (() => void) | undefined;
const deadline = createDeadline(300000, () => {
  try {
    abortActive?.();
  } finally {
    try {
      stopServer?.();
    } finally {
      gateway.stop(true);
    }
  }
});
async function fresh(
  client: MastraClient,
  prompt = "Call composeShootPlan with only shootName Solara Swim and channels [shopify]. For every other field required by the transmitted schema, use null if nullable; otherwise omit optional fields. Do not invent product references. After the result, return only JSON with status, budgetTotal (null if unavailable), and productRefs copied from the actual result. Never save.",
) {
  const agent = (
    await getRemoteAgents({ mastraClient: client, resourceId: "resource" })
  )["production-planner"];
  agent.threadId = "thread";
  agent.messages = [{ id: crypto.randomUUID(), role: "user", content: prompt }];
  return agent;
}
async function run(client: MastraClient) {
  const agent = await fresh(client);
  const events: {
    type: string;
    toolCallId?: string;
    toolCallName?: string;
    content?: string;
    delta?: string;
  }[] = [];
  abortActive = () => {
    agent.abortRun();
  };
  await agent.runAgent(
    {},
    {
      onEvent: ({ event }) => {
        events.push(event);
      },
    },
  );
  assert(
    events.some((e) => e.type === "RUN_FINISHED") &&
      !events.some((e) => e.type === "RUN_ERROR"),
    "Run not completed",
  );
  const draftCall = events.find(
    (e) =>
      e.type === "TOOL_CALL_START" && e.toolCallName === "composeShootPlan",
  );
  assert(draftCall?.toolCallId, "Native tool call missing");
  const draftCallId = draftCall.toolCallId;
  assert(
    events.some(
      (e) => e.type === "TOOL_CALL_RESULT" && e.toolCallId === draftCallId,
    ),
    "Actual draft result missing",
  );
  const plan = verifyDraftResult(
    events,
    calls.filter((c) => c.phase === phase).map((c) => c.messages),
  );
  const final = finalDraftText(events);
  verifyMissingDraft(plan, final);
  console.log(
    "PASS native tool call, exact successful result identity and grounded status",
    phase,
  );
}

try {
  const planner = createProductionPlanner(
    createOpenAI({ baseURL: gateway.url.href, apiKey: "fixture" }).chat(model),
    (req) =>
      req.headers.get("authorization") === "Bearer local-qa-fixture"
        ? {
            actor: "qa-actor",
            organization: "qa-org",
            thread: "thread",
            resource: "resource",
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
                  readerStarted.resolve(true);
                  await new Promise<void>((resolve) => {
                    if (signal?.aborted) resolve();
                    else
                      signal?.addEventListener(
                        "abort",
                        () => {
                          resolve();
                        },
                        {
                          once: true,
                        },
                      );
                  });
                  readerStopped.resolve(true);
                }
                return new Map<string, ChannelSpec>();
              },
              loadTrustedShotReferences: () => {
                references++;
                return Promise.resolve([]);
              },
            },
          }
        : null,
  );
  const fixture = new Mastra({
    agents: { [plannerId]: planner.agent },
    server: { middleware: [planner.gate] },
  });
  const app = await createHonoServer(fixture, {
    tools: {},
    browserStream: false,
  });
  const listener = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 60,
    fetch: (req) => app.fetch(req),
  });
  stopServer = () => {
    listener.stop(true);
  };
  const client = new MastraClient({
    baseUrl: listener.url.origin,
    headers: { authorization: "Bearer local-qa-fixture" },
    retries: 0,
  });
  await run(client);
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
  const agent = await fresh(client);
  abortActive = () => {
    agent.abortRun();
  };
  let toolAttempted = false;
  const running = agent
    .runAgent(
      {},
      {
        onEvent: ({ event }) => {
          if (event.type === "TOOL_CALL_START") toolAttempted = true;
        },
      },
    )
    .catch((e) => {
      if (e?.name !== "AbortError") throw e;
    });
  await withTimeout(
    Promise.race([
      readerStarted.promise,
      running.then(() => {
        throw Error(
          toolAttempted
            ? "Tool attempted but reader not reached"
            : "Reader not reached",
        );
      }),
    ]),
    50000,
    "Reader timeout",
  ).catch((error: unknown) => {
    if (
      toolAttempted &&
      error instanceof Error &&
      error.message === "Reader timeout"
    )
      throw new Error("Tool attempted but reader not reached");
    throw error;
  });
  agent.abortRun();
  await withTimeout(readerStopped.promise, 3000, "Reader abort not observed");
  await withTimeout(running, 3000, "Run not settled");
  assert.equal(references, 1);
  console.log(
    "PASS live-triggered tool cancellation; no subsequent reference read",
  );
  phase = "C";
  hold = false;
  await run(client);
  assert.equal(reads, 3);
  assert.equal(references, 2);
  phase = "D";
  const active = await fresh(
    client,
    "Write a long fictional fashion campaign description. Do not call tools.",
  );
  abortActive = () => {
    active.abortRun();
  };
  const activeRun = active.runAgent({}).catch((e) => {
    if (e?.name !== "AbortError") throw e;
  });
  await withTimeout(
    Promise.race([
      modelStarted.promise,
      activeRun.then(() => {
        throw Error("Model stream not reached");
      }),
    ]),
    50000,
    "Model start timeout",
  );
  active.abortRun();
  await withTimeout(
    modelStopped.promise,
    3000,
    "Upstream reader cancellation missing",
  );
  await withTimeout(activeRun, 3000, "Active model run not settled");
  assert.equal(reads, 3);
  assert.equal(references, 2);
  console.log("PASS local live-provider response stream cancellation");
  phase = "E";
  await run(client);
  assert.equal(reads, 4);
  assert.equal(references, 3);
  console.log("PASS recovery after active model cancellation");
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
      for (const other of ["A", "B", "C", "D", "E"].filter(
        (x) => x !== call.phase,
      ))
        assert(!system.includes(marker + other), "Stale guidance");
    }
  }
  assert(!deadline.signal.aborted, "QA deadline exceeded");
  assert(!budget.exceeded, "QA request budget exceeded");
  console.log(
    "PASS changed guidance exactly once per model request and recovery; calls",
    calls.length,
  );
} catch (error) {
  // Only report fixed assertion messages from this source, never provider details.
  const message = qaFailure(
    deadline.signal,
    budget.exceeded,
    error,
    pacer.coolingDown,
  );
  const safeMessages = new Set([
    "QA deadline exceeded",
    "QA request budget exceeded",
    "Structured draft mismatch",
    "No valid structured draft",
    "Duplicate valid structured drafts",
    "Structured draft tool identity mismatch",
    "Structured draft continuation missing",
    "Duplicate structured draft continuations",
    "Duplicate structured draft results",
    "Missing draft contains invented values",
    "Final draft summary mismatch",
    "Reader not reached",
    "Tool attempted but reader not reached",
    "Reader timeout",
    "Provider cooldown",
    "Reader abort not observed",
    "Run not settled",
    "Model stream not reached",
    "Model start timeout",
    "Upstream reader cancellation missing",
    "Provider reader cancellation failed",
    "Active model run not settled",
    "Native tool call missing",
    "Actual draft result missing",
    "Run not completed",
    "Expected one successful draft result",
    "Successful tool identity mismatch",
    "Successful result not sent to model",
    "Final response did not report actual draft status",
    "Matching tool continuation missing",
    "Guidance missing or duplicated",
    "Stale guidance",
  ]);
  console.error(
    "FAIL live QA",
    phase,
    safeMessages.has(message)
      ? message
      : "Unexpected error or assertion; inspect sanitized checkpoints",
  );
  process.exitCode = 1;
} finally {
  try {
    cleanupQA([
      () => {
        deadline.dispose();
      },
      () => {
        abortActive?.();
      },
      () => {
        if (!deadline.signal.aborted) stopServer?.();
      },
      () => {
        if (!deadline.signal.aborted) gateway.stop(true);
      },
      () => {
        if (old === undefined) delete process.env.BOT_KEY;
        else process.env.BOT_KEY = old;
      },
    ]);
  } catch {
    console.error("FAIL QA cleanup");
    process.exitCode = 1;
  }
}

// Emit only after every assertion and cleanup succeeded. This is local QA evidence,
// not an upstream model-lock result or an independently signed attestation.
if (process.exitCode === undefined || process.exitCode === 0) {
  const evidence = {
    provider: nvidiaProvider.id,
    model,
    endpoint,
    ...identity,
    mode: "live" as const,
    exitCode: 0,
    scenarios: requiredScenarios,
    requests: budget.count,
  };
  assert(
    validNvidiaEvidence(evidence, { ...identity, model }),
    "Invalid QA evidence",
  );
  console.log("NVIDIA_QA_EVIDENCE", JSON.stringify(evidence));
}
