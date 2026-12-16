import { AsyncLocalStorage } from "node:async_hooks";
import { timingSafeEqual } from "node:crypto";
import {
  mastraRunGuidanceProcessor,
  registerMastraRunGuidanceCapabilities,
  withMastraRunGuidanceAuthority,
} from "@ag-ui/mastra/run-guidance";
import { createOpenAI } from "@ai-sdk/openai";
import { Agent } from "@mastra/core/agent";
import { Mastra } from "@mastra/core/mastra";
import { registerApiRoute } from "@mastra/core/server";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { listenPort } from "../../../../shared/listen-port";
import {
  ComposeShootPlanInputSchema,
  composeShootPlan,
  type ShootPlanReaders,
} from "../compose-shoot-plan";
import { ShootPlanSchema } from "../plan-schema";

export const plannerId = "production-planner";

// Only a server-side adapter may issue this grant, after checking current
// membership and binding the request to the actor's resource and thread.
// No shared memory, database credentials or fallback provider.
export type PlannerGrant = {
  actor: string;
  organization: string;
  resource: string;
  thread: string;
  readers: ShootPlanReaders;
  guidance: { description: string; value: string }[];
  gateway: { url: string; token: string; model: string };
};
type Authorize = (request: Request) => Promise<PlannerGrant | null>;

function hasBotKey(request: Request) {
  const key = process.env.BOT_KEY?.trim();
  if (!key) return false;
  const expected = Buffer.from(`Bearer ${key}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Only the native draft wire is accepted. Reject model overrides, foreign
// memory targets, arbitrary client tools and resume payloads before dispatch.
const runSchema = z.strictObject({
  messages: z.array(z.unknown()).min(1),
  memory: z.strictObject({
    thread: z.string().min(1),
    resource: z.string().min(1),
  }),
  runId: z.string().min(1),
  clientTools: z.strictObject({}).optional(),
  requestContext: z
    .object({ "ag-ui": z.unknown().optional() })
    .strict()
    .optional(),
});

export function createPlanner(authorize: Authorize) {
  const scope = new AsyncLocalStorage<PlannerGrant & { signal: AbortSignal }>();
  function current() {
    const grant = scope.getStore();
    if (!grant) throw new Error("Planner grant required");
    return grant;
  }
  const draft = createTool({
    id: "composeShootPlan",
    description:
      "Propose a sourced shoot draft. Missing coverage and costs require review. Never saves.",
    inputSchema: ComposeShootPlanInputSchema,
    outputSchema: ShootPlanSchema,
    execute: async (input) =>
      composeShootPlan(input, current().readers, "model"),
  });
  const agent = new Agent({
    id: plannerId,
    name: "Production Assistant",
    instructions:
      "Use composeShootPlan for a draft only. Report its missing inputs, assumptions, costs and source references. Never claim approval, complete coverage or a save.",
    model: () => {
      // Discovery resolves a model outside a run. Only a granted request
      // can reach a gateway, and Stop must also cancel its upstream fetch.
      const grant = scope.getStore();
      const gateway = grant?.gateway;
      return createOpenAI({
        baseURL: gateway?.url,
        apiKey: gateway?.token,
        fetch: Object.assign(
          async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
            if (!grant) throw new Error("Planner grant required");
            const signal = init?.signal
              ? AbortSignal.any([grant.signal, init.signal])
              : grant.signal;
            return fetch(input, { ...init, signal });
          },
          { preconnect: fetch.preconnect },
        ),
      }).chat(gateway?.model ?? "unconfigured");
    },
    maxRetries: 0,
    defaultOptions: { maxSteps: 3 },
    inputProcessors: [mastraRunGuidanceProcessor],
    tools: { composeShootPlan: draft },
  });
  const port = listenPort(process.env.PORT, 4213);
  if (!port.ok) throw new Error(port.reason);
  const path = `/api/agents/${plannerId}`;
  return new Mastra({
    agents: { [plannerId]: agent },
    server: {
      host: "0.0.0.0",
      port: port.port,
      middleware: [
        async (c, next) => {
          const req = c.req.raw;
          const url = new URL(req.url);
          if (req.method === "GET" && url.pathname === "/health") return next();
          if (!hasBotKey(req)) return c.json({ error: "Unauthorized" }, 401);
          if (
            req.method === "GET" &&
            ["/api/agents", path, `/${plannerId}/capabilities`].includes(
              url.pathname,
            )
          )
            return next();
          if (req.method !== "POST" || url.pathname !== `${path}/stream`)
            return c.json({ error: "Forbidden" }, 403);
          const grant = await authorize(req.clone());
          if (
            !grant?.actor ||
            !grant.gateway?.token ||
            !grant.gateway.url ||
            !grant.gateway.model ||
            !grant.organization ||
            !grant.thread ||
            !grant.resource
          )
            return c.json({ error: "Forbidden" }, 403);
          const body = runSchema.safeParse(
            await req
              .clone()
              .json()
              .catch(() => null),
          );
          if (
            !body.success ||
            body.data.memory.thread !== grant.thread ||
            body.data.memory.resource !== grant.resource
          )
            return c.json({ error: "Forbidden" }, 403);
          return scope.run({ ...grant, signal: req.signal }, () =>
            withMastraRunGuidanceAuthority(true, next, {
              "ag-ui": { context: grant.guidance },
            }),
          );
        },
      ],
      apiRoutes: [
        registerApiRoute("/health", {
          method: "GET",
          handler: async (c) => c.json({ ok: true, harness: "mastra" }),
        }),
        registerMastraRunGuidanceCapabilities(plannerId),
      ],
    },
  });
}

// IPI-1494 owns real authorized readers. A Bot Key alone cannot authorize a run.
export const mastra = createPlanner(async () => null);
