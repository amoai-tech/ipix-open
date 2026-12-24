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
import { StreamErrorRetryProcessor } from "@mastra/core/processors";
import {
  type ApiRoute,
  type Handler,
  registerApiRoute,
} from "@mastra/core/server";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { listenPort } from "../../../../shared/listen-port";
import {
  ComposeShootPlanInputSchema,
  composeShootPlan,
  type ShootPlanReaders,
} from "../compose-shoot-plan";
import { ShootPlanSchema } from "../plan-schema";

import {
  isNativeGatewayRoot,
  type NativeModelRoute,
  nativeRouteMatches,
  scopedGatewayFetch,
} from "./model-gateway";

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
  // Supplied only by the trusted server adapter after it has read OpenBot's
  // reserved model-route context for an authenticated run.
  gateway: { token: string; model: string; nativeRoute?: NativeModelRoute };
};
type Authorize = (
  request: Request,
) => PlannerGrant | null | Promise<PlannerGrant | null>;

const GUIDANCE_ROLE = "OpenBot standing role";
const GUIDANCE_TOOLS = "OpenBot granted tools guidance";
const MAX_GUIDANCE_VALUE_LENGTH = 16_000;
const MAX_GUIDANCE_ENTRIES = 2;
const MAX_IDENTIFIER_LENGTH = 200;
export const MAX_REQUEST_BODY_BYTES = 256 * 1024;
const MAX_MESSAGES = 50;
const MAX_MESSAGE_TEXT_LENGTH = 16_000;
const MAX_CONTENT_PARTS = 20;
const MAX_METADATA_FIELDS = 20;
const MAX_METADATA_TEXT_LENGTH = 500;
const MAX_TOOL_CALLS = 20;
const MAX_TOOL_ARGUMENTS_LENGTH = 32_000;
const MAX_TOOL_RESULT_LENGTH = 100_000;
const MAX_PART_VALUE_LENGTH = 100_000;
const MAX_JSON_DEPTH = 6;
const MAX_JSON_ITEMS = 200;
const MAX_JSON_KEY_LENGTH = 100;
const MAX_JSON_STRING_LENGTH = 4000;
const MAX_REQUEST_CONTEXT_ENTRIES = 20;
const MAX_REQUEST_CONTEXT_VALUE_LENGTH = 16_000;

function hasBotKey(request: Request) {
  const key = process.env.BOT_KEY?.trim();
  if (!key) return false;
  const expected = Buffer.from(`Bearer ${key}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const metadataValueSchema = z.union([
  z.string().max(MAX_METADATA_TEXT_LENGTH),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
const metadataSchema = z
  .record(z.string().max(100), metadataValueSchema)
  .refine(
    (value) => Object.keys(value).length <= MAX_METADATA_FIELDS,
    "Metadata has too many fields",
  );

function isBoundedJson(value: unknown, depth = 0): boolean {
  if (depth > MAX_JSON_DEPTH) return false;
  if (typeof value === "string") {
    return value.length <= MAX_JSON_STRING_LENGTH;
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "boolean" || value === null) return true;
  if (Array.isArray(value)) {
    return (
      value.length <= MAX_JSON_ITEMS &&
      value.every((item) => isBoundedJson(item, depth + 1))
    );
  }
  if (typeof value === "object") {
    const entries = Object.entries(value);
    return (
      entries.length <= MAX_JSON_ITEMS &&
      entries.every(
        ([key, item]) =>
          key.length <= MAX_JSON_KEY_LENGTH && isBoundedJson(item, depth + 1),
      )
    );
  }
  return false;
}
const boundedJsonSchema = z
  .unknown()
  .refine(
    (value) => isBoundedJson(value),
    "Value is too large or nested too deeply",
  );
const boundedObjectSchema = z
  .unknown()
  .refine(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      isBoundedJson(value),
    "Value must be a bounded object",
  );

const partIdentity = {
  id: z.string().max(MAX_IDENTIFIER_LENGTH).optional(),
};
const userTextPartSchema = z.strictObject({
  ...partIdentity,
  type: z.literal("text"),
  text: z.string().max(MAX_MESSAGE_TEXT_LENGTH),
  metadata: metadataSchema.optional(),
});
const userImagePartSchema = z.strictObject({
  ...partIdentity,
  type: z.literal("image"),
  image: z.string().max(MAX_PART_VALUE_LENGTH),
  mimeType: z.string().max(100).optional(),
  metadata: metadataSchema.optional(),
});
const userFilePartSchema = z.strictObject({
  ...partIdentity,
  type: z.literal("file"),
  data: z.string().max(MAX_PART_VALUE_LENGTH),
  mimeType: z.string().max(100),
  filename: z.string().max(MAX_IDENTIFIER_LENGTH).optional(),
  metadata: metadataSchema.optional(),
});
const userContentPartSchema = z.union([
  userTextPartSchema,
  userImagePartSchema,
  userFilePartSchema,
]);

const assistantTextPartSchema = z.strictObject({
  ...partIdentity,
  type: z.literal("text"),
  text: z.string().max(MAX_MESSAGE_TEXT_LENGTH),
  metadata: metadataSchema.optional(),
});
const assistantToolCallPartSchema = z.strictObject({
  ...partIdentity,
  type: z.literal("tool-call"),
  toolCallId: z.string().min(1).max(MAX_IDENTIFIER_LENGTH),
  toolName: z.string().min(1).max(100),
  args: boundedObjectSchema,
  metadata: metadataSchema.optional(),
});
const assistantContentPartSchema = z.union([
  assistantTextPartSchema,
  assistantToolCallPartSchema,
]);

const toolResultPartSchema = z.strictObject({
  ...partIdentity,
  type: z.literal("tool-result"),
  toolCallId: z.string().min(1).max(MAX_IDENTIFIER_LENGTH),
  toolName: z.string().max(MAX_IDENTIFIER_LENGTH),
  result: z.union([z.string().max(MAX_TOOL_RESULT_LENGTH), boundedJsonSchema]),
  isError: z.boolean(),
  providerOptions: boundedJsonSchema.optional(),
  metadata: metadataSchema.optional(),
});
const toolTextPartSchema = z.strictObject({
  ...partIdentity,
  type: z.literal("text"),
  text: z.string().max(MAX_MESSAGE_TEXT_LENGTH),
  metadata: metadataSchema.optional(),
});

const messageIdentity = {
  id: z.string().min(1).max(MAX_IDENTIFIER_LENGTH),
  name: z.string().max(MAX_IDENTIFIER_LENGTH).optional(),
  metadata: metadataSchema.optional(),
  subagentRunId: z.string().max(MAX_IDENTIFIER_LENGTH).optional(),
  encryptedValue: z.string().max(MAX_MESSAGE_TEXT_LENGTH).optional(),
};
const userMessageSchema = z.strictObject({
  ...messageIdentity,
  role: z.literal("user"),
  content: z.union([
    z.string().max(MAX_MESSAGE_TEXT_LENGTH),
    z.array(userContentPartSchema).max(MAX_CONTENT_PARTS),
  ]),
});
const systemMessageSchema = z.strictObject({
  ...messageIdentity,
  role: z.literal("system"),
  content: z.string().max(MAX_MESSAGE_TEXT_LENGTH),
});
const developerMessageSchema = z.strictObject({
  ...messageIdentity,
  role: z.literal("developer"),
  content: z.string().max(MAX_MESSAGE_TEXT_LENGTH),
});
const toolCallSchema = z.strictObject({
  id: z.string().min(1).max(MAX_IDENTIFIER_LENGTH),
  type: z.literal("function"),
  function: z.strictObject({
    name: z.string().min(1).max(100),
    arguments: z.string().max(MAX_TOOL_ARGUMENTS_LENGTH),
  }),
  encryptedValue: z.string().max(MAX_MESSAGE_TEXT_LENGTH).optional(),
  metadata: metadataSchema.optional(),
});
const assistantMessageSchema = z.strictObject({
  ...messageIdentity,
  role: z.literal("assistant"),
  content: z
    .union([
      z.string().max(MAX_MESSAGE_TEXT_LENGTH),
      z.array(assistantContentPartSchema).max(MAX_CONTENT_PARTS),
    ])
    .optional(),
  toolCalls: z.array(toolCallSchema).max(MAX_TOOL_CALLS).optional(),
});
const toolMessageSchema = z.strictObject({
  ...messageIdentity,
  role: z.literal("tool"),
  content: z.union([
    z.string().max(MAX_TOOL_RESULT_LENGTH),
    z
      .array(z.union([toolResultPartSchema, toolTextPartSchema]))
      .max(MAX_CONTENT_PARTS),
  ]),
  error: z.string().max(MAX_MESSAGE_TEXT_LENGTH).optional(),
});
const reasoningMessageSchema = z.strictObject({
  ...messageIdentity,
  role: z.literal("reasoning"),
  content: z.string().max(MAX_MESSAGE_TEXT_LENGTH),
});
const messageSchema = z.discriminatedUnion("role", [
  userMessageSchema,
  systemMessageSchema,
  developerMessageSchema,
  assistantMessageSchema,
  toolMessageSchema,
  reasoningMessageSchema,
]);

const guidanceContextEntrySchema = z.strictObject({
  description: z.string().max(MAX_IDENTIFIER_LENGTH),
  value: z.string().max(MAX_REQUEST_CONTEXT_VALUE_LENGTH),
});
const agUiRequestContextSchema = z.strictObject({
  context: z
    .array(guidanceContextEntrySchema)
    .max(MAX_REQUEST_CONTEXT_ENTRIES)
    .optional(),
});

// Only the native draft wire is accepted. The shapes below were checked
// against an actual @ag-ui/mastra client run before being bounded: messages,
// memory {thread, resource}, runId, clientTools {} and
// requestContext["ag-ui"] {context: []}. Reject model overrides, foreign
// memory targets, arbitrary client tools and resume payloads before dispatch.
const runSchema = z.strictObject({
  messages: z.array(messageSchema).min(1).max(MAX_MESSAGES),
  memory: z.strictObject({
    thread: z.string().min(1).max(MAX_IDENTIFIER_LENGTH),
    resource: z.string().min(1).max(MAX_IDENTIFIER_LENGTH),
  }),
  runId: z.string().min(1).max(MAX_IDENTIFIER_LENGTH),
  clientTools: z.strictObject({}).optional(),
  requestContext: z
    .strictObject({ "ag-ui": agUiRequestContextSchema.optional() })
    .optional(),
});

class BodyTooLargeError extends Error {}

async function readBoundedText(
  request: Request,
  maxBytes: number,
): Promise<string> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const trimmed = contentLength.trim();
    if (!/^\d+$/.test(trimmed) || Number(trimmed) > maxBytes) {
      throw new BodyTooLargeError();
    }
  }
  const body = request.body;
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new BodyTooLargeError();
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

function validIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= MAX_IDENTIFIER_LENGTH
  );
}

function validGuidance(entries: PlannerGrant["guidance"]): boolean {
  if (
    !Array.isArray(entries) ||
    entries.length === 0 ||
    entries.length > MAX_GUIDANCE_ENTRIES
  ) {
    return false;
  }
  let roles = 0;
  let tools = 0;
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry.description !== "string" ||
      typeof entry.value !== "string"
    ) {
      return false;
    }
    if (
      entry.value.trim().length === 0 ||
      entry.value.length > MAX_GUIDANCE_VALUE_LENGTH
    ) {
      return false;
    }
    if (entry.description === GUIDANCE_ROLE) roles += 1;
    else if (entry.description === GUIDANCE_TOOLS) tools += 1;
    else return false;
  }
  return roles === 1 && tools <= 1;
}

function validGrant(grant: PlannerGrant | null): grant is PlannerGrant {
  if (!grant || typeof grant !== "object") return false;
  return (
    validIdentifier(grant.actor) &&
    validIdentifier(grant.organization) &&
    validIdentifier(grant.thread) &&
    validIdentifier(grant.resource) &&
    validGuidance(grant.guidance) &&
    typeof grant.gateway?.token === "string" &&
    grant.gateway.token.trim().length > 0 &&
    typeof grant.gateway?.model === "string" &&
    grant.gateway.model.trim().length > 0 &&
    typeof grant.readers?.loadChannelSpecs === "function" &&
    typeof grant.readers?.loadTrustedShotReferences === "function"
  );
}

// Set once by the service, never by a request or grant. Only loopback
// fixtures use plain HTTP. Do not follow redirects with credentials.
function resolveGatewayEndpoint(gatewayBase?: URL): URL | undefined {
  if (!gatewayBase) return undefined;
  const loopback =
    gatewayBase.hostname === "127.0.0.1" || gatewayBase.hostname === "[::1]";
  if (
    gatewayBase.username ||
    gatewayBase.password ||
    (gatewayBase.protocol !== "https:" &&
      !(gatewayBase.protocol === "http:" && loopback))
  ) {
    throw new Error("Invalid Planner gateway");
  }
  const base = new URL(gatewayBase.href);
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  base.search = "";
  base.hash = "";
  return new URL("chat/completions", base);
}

export function createPlanner(authorize: Authorize, gatewayBase?: URL) {
  const endpoint = resolveGatewayEndpoint(gatewayBase);
  // Declare modelGateway only when a fixed gateway root is configured; a Bot
  // admin must still enable "Use this OpenBot's models" for this Bot.
  const supportsModelGateway = Boolean(
    gatewayBase && endpoint && isNativeGatewayRoot(gatewayBase),
  );
  const runGuidanceCapabilities =
    registerMastraRunGuidanceCapabilities(plannerId);
  const runGuidanceHandler = (runGuidanceCapabilities as { handler?: Handler })
    .handler;
  if (runGuidanceHandler === undefined)
    throw new Error("Run-guidance capabilities route has no handler");
  const capabilities: ApiRoute = {
    ...runGuidanceCapabilities,
    handler: (async (context, next) => {
      const response = await runGuidanceHandler(context, next);
      if (!supportsModelGateway || response.status !== 200) return response;
      // Keep the original response usable if the upstream body is not an object.
      const fallback = response.clone();
      const body = (await response.json().catch(() => undefined)) as
        | { custom?: Record<string, unknown> }
        | undefined;
      if (!body || typeof body !== "object") return fallback;
      return context.json({
        ...body,
        custom: {
          ...(body.custom && typeof body.custom === "object"
            ? body.custom
            : {}),
          "openbot.modelGateway": { version: 1 },
        },
      });
    }) satisfies Handler,
  } as ApiRoute;
  const scope = new AsyncLocalStorage<
    PlannerGrant & {
      signal: AbortSignal;
      nativeFetch?: ReturnType<typeof scopedGatewayFetch>;
    }
  >();
  function current() {
    const grant = scope.getStore();
    if (!grant) throw new Error("Planner grant required");
    return grant;
  }
  const draft = createTool({
    id: "composeShootPlan",
    description:
      "Propose a sourced shoot draft. Only channels is required. For unknown optional fields, omit them if allowed by the transmitted schema; use null when the schema requires a nullable field. Never invent values or send empty strings. Missing coverage and costs require review. Never saves.",
    inputSchema: ComposeShootPlanInputSchema,
    outputSchema: ShootPlanSchema,
    execute: async (input, context) => {
      const grant = current();
      // stop() aborts the agent run's tool abortSignal; the inbound request
      // signal may not fire while a tool is still executing. Carry both so a
      // stopped run cancels active readers and starts no later reads.
      const signal = context?.abortSignal
        ? AbortSignal.any([grant.signal, context.abortSignal])
        : grant.signal;
      return composeShootPlan(input, grant.readers, "model", signal);
    },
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
        baseURL: gatewayBase?.href,
        apiKey: gateway?.token,
        fetch: Object.assign(
          async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
            const active = scope.getStore();
            if (!active || !endpoint) {
              throw new Error("Planner grant required");
            }
            const signal = init?.signal
              ? AbortSignal.any([active.signal, init.signal])
              : active.signal;
            if (active.nativeFetch)
              return active.nativeFetch({ ...init, signal });
            return fetch(endpoint, { ...init, signal, redirect: "error" });
          },
          { preconnect: fetch.preconnect },
        ),
      }).chat(gateway?.model ?? "unconfigured");
    },
    // maxProcessorRetries bounds only the processor pipeline, matching the
    // native OpenBot Mastra example; both zero retries disable agent/model-client
    // retries so OpenBot's gateway owns provider retry policy.
    errorProcessors: [new StreamErrorRetryProcessor({ maxRetries: 0 })],
    maxProcessorRetries: 3,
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

          // Bound and consume the request body before authorization so a
          // body-reading authorizer can never buffer an unbounded stream.
          let text: string;
          try {
            text = await readBoundedText(req.clone(), MAX_REQUEST_BODY_BYTES);
          } catch (error) {
            if (error instanceof BodyTooLargeError) {
              return c.json({ error: "Payload Too Large" }, 413);
            }
            return c.json({ error: "Forbidden" }, 403);
          }
          const boundedHeaders = new Headers(req.headers);
          boundedHeaders.delete("content-length");
          const boundedRequest = new Request(req.url, {
            method: req.method,
            headers: boundedHeaders,
            body: text,
            signal: req.signal,
          });
          let grant: PlannerGrant | null;
          try {
            grant = await authorize(boundedRequest);
          } catch {
            return c.json({ error: "Forbidden" }, 403);
          }
          if (!endpoint || !validGrant(grant)) {
            return c.json({ error: "Forbidden" }, 403);
          }
          let parsedBody: unknown;
          try {
            parsedBody = JSON.parse(text);
          } catch {
            return c.json({ error: "Forbidden" }, 403);
          }
          const body = runSchema.safeParse(parsedBody);
          if (
            !body.success ||
            body.data.memory.thread !== grant.thread ||
            body.data.memory.resource !== grant.resource
          )
            return c.json({ error: "Forbidden" }, 403);
          const route = grant.gateway.nativeRoute;
          if (
            route &&
            (!gatewayBase || !nativeRouteMatches(route, gatewayBase))
          )
            return c.json({ error: "Forbidden" }, 403);
          const nativeFetch =
            route && gatewayBase
              ? scopedGatewayFetch(
                  gatewayBase,
                  grant.gateway.token,
                  route.refresh,
                  req.signal,
                )
              : undefined;
          return scope.run({ ...grant, signal: req.signal, nativeFetch }, () =>
            withMastraRunGuidanceAuthority(true, next, {
              "ag-ui": { context: grant.guidance },
            }),
          );
        },
      ],
      apiRoutes: [
        registerApiRoute("/health", {
          method: "GET",
          handler: (c) =>
            Promise.resolve(c.json({ ok: true, harness: "mastra" })),
        }),
        capabilities,
      ],
    },
  });
}

// IPI-1494 owns real authorized readers. A Bot Key alone cannot authorize a run.
export const mastra = createPlanner(() => null);
