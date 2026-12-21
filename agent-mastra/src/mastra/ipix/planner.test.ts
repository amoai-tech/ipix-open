import { expect, test } from "bun:test";
import { mastra } from "../index";
import {
  createProductionPlanner,
  PLANNER_PATH,
  type PlannerGrant,
} from "./planner";

const readers = {
  loadChannelSpecs: async () => [],
  loadTrustedShotReferences: async () => [],
} as unknown as PlannerGrant["readers"];
const grant: PlannerGrant = {
  actor: "actor-1",
  organization: "org-1",
  resource: "res-1",
  thread: "thr-1",
  readers,
};
const run = (thread: string, resource: string) =>
  JSON.stringify({
    messages: [{ id: "m1", role: "user", content: "plan six looks" }],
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
      json: (_b, s = 200) => {
        status = s;
        return new Response(null, { status: s });
      },
    },
    async () => {
      passed = true;
    },
  );
  return { passed, status };
};

test("the Planner is registered on the native Mastra server beside the openbot agent", () => {
  expect(Object.keys(mastra.listAgents()).sort()).toEqual([
    "openbot",
    "production-planner",
  ]);
});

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
