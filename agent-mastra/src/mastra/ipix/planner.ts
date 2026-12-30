import { AsyncLocalStorage } from "node:async_hooks";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import {
  ComposeShootPlanInputSchema,
  composeShootPlan,
  type ShootPlanReaders,
} from "./compose-shoot-plan";
import { ShootPlanSchema } from "./plan-schema";

export const plannerId = "production-planner";
export const PLANNER_PATH = `/api/agents/${plannerId}`;

// Only a server-side adapter may issue this grant, after checking current
// membership and binding the request to the actor's resource and thread.
// Native OpenBot supplies model, guidance, memory and approvals; the grant
// carries identity and the authorized readers only.
export type PlannerGrant = {
  actor: string;
  organization: string;
  resource: string;
  thread: string;
  readers: ShootPlanReaders;
  guidance?: readonly { description: string; value: string }[];
};
type Authorize = (
  request: Request,
) => PlannerGrant | null | Promise<PlannerGrant | null>;

const GUIDANCE_ROLE = "OpenBot standing role";
const GUIDANCE_TOOLS = "OpenBot granted tools guidance";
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

function validGrant(grant: PlannerGrant | null): grant is PlannerGrant {
  if (!grant || typeof grant !== "object") return false;
  return (
    validGuidance(grant.guidance) &&
    validIdentifier(grant.actor) &&
    validIdentifier(grant.organization) &&
    validIdentifier(grant.thread) &&
    validIdentifier(grant.resource) &&
    typeof grant.readers?.loadChannelSpecs === "function" &&
    typeof grant.readers?.loadTrustedShotReferences === "function"
  );
}

const PLANNER_INSTRUCTIONS =
  "Use composeShootPlan for a draft only. Report its missing inputs, assumptions, costs and source references. Never claim approval, complete coverage or a save.";

/** Only the trusted authorizer may supply guidance. */
function validGuidance(entries: PlannerGrant["guidance"]): boolean {
  if (entries === undefined) return true;
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 2)
    return false;
  return (
    entries.every(
      (entry) =>
        entry &&
        [GUIDANCE_ROLE, GUIDANCE_TOOLS].includes(entry.description) &&
        typeof entry.value === "string" &&
        entry.value.trim().length > 0 &&
        entry.value.length <= 16_000,
    ) &&
    entries.filter((entry) => entry.description === GUIDANCE_ROLE).length ===
      1 &&
    entries.filter((entry) => entry.description === GUIDANCE_TOOLS).length <= 1
  );
}

type ModelFactory = ConstructorParameters<typeof Agent>[0]["model"];

/**
 * The Production Planner as a native agent of the existing OpenBot Mastra server. It reuses the
 * server's model routing (the `model` passed in), the server token check, OpenBot guidance and
 * memory. `gate` is the only way in: with the default authorizer every run is refused.
 */
export function createProductionPlanner(
  model: ModelFactory,
  authorize: Authorize = () => null,
) {
  const scope = new AsyncLocalStorage<PlannerGrant & { signal: AbortSignal }>();
  const current = () => {
    const grant = scope.getStore();
    if (!grant) throw new Error("Planner grant required");
    return grant;
  };
  const draft = createTool({
    id: "composeShootPlan",
    description:
      "Propose a sourced shoot draft. Only channels is required. Omit unknown optional fields; do not send null or placeholder values. Never invent values or send empty strings. Missing coverage and costs require review. Never saves.",
    // Preserve optional fields for OpenAI-compatible NVIDIA tool calls.
    // Server-side Zod validation remains strict.
    strict: false,
    inputSchema: ComposeShootPlanInputSchema,
    outputSchema: ShootPlanSchema,
    execute: async (input, context) => {
      const grant = current();
      // stop() aborts the tool abortSignal; carry both it and the request signal.
      const signal = context?.abortSignal
        ? AbortSignal.any([grant.signal, context.abortSignal])
        : grant.signal;
      return composeShootPlan(input, grant.readers, "model", signal);
    },
  });
  const agent = new Agent({
    id: plannerId,
    name: "Production Assistant",
    instructions: () =>
      [
        PLANNER_INSTRUCTIONS,
        ...(scope.getStore()?.guidance ?? []).map((entry) =>
          entry.value.trim(),
        ),
      ].join("\n\n"),
    model,
    maxRetries: 0,
    // Planner runs are request-bound: disconnect must abort, not detach.
    durable: false,
    defaultOptions: { maxSteps: 3 },
    tools: { composeShootPlan: draft },
  });

  /** Hono middleware: the server token was already checked; this adds the customer grant. */
  const gate = async (
    c: {
      req: { raw: Request };
      json: (body: unknown, status?: 401 | 403 | 413) => Response;
    },
    next: () => Promise<void>,
  ) => {
    const req = c.req.raw;
    const url = new URL(req.url);
    // The router decodes percent-encoding before matching, so decode the same way; an
    // undecodable path on a write is refused rather than guessed at.
    let path: string;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      return req.method === "GET"
        ? next()
        : c.json({ error: "Forbidden" }, 403);
    }
    const mine = path === PLANNER_PATH || path.startsWith(`${PLANNER_PATH}/`);
    // Any other write that names the Planner, in the path or as ?agentId= (memory routes), is refused.
    if (!mine) {
      const names =
        path.includes(plannerId) ||
        url.searchParams.getAll("agentId").includes(plannerId);
      return names && req.method !== "GET"
        ? c.json({ error: "Forbidden" }, 403)
        : next();
    }
    if (req.method === "GET") return next();
    if (req.method !== "POST" || path !== `${PLANNER_PATH}/stream`) {
      return c.json({ error: "Forbidden" }, 403);
    }
    // Bound and consume the body before authorization so an authorizer can never buffer an unbounded stream.
    let text: string;
    try {
      text = await readBoundedText(req.clone(), MAX_REQUEST_BODY_BYTES);
    } catch (error) {
      return error instanceof BodyTooLargeError
        ? c.json({ error: "Payload Too Large" }, 413)
        : c.json({ error: "Forbidden" }, 403);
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
    if (req.signal.aborted || !validGrant(grant))
      return c.json({ error: "Forbidden" }, 403);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return c.json({ error: "Forbidden" }, 403);
    }
    const body = runSchema.safeParse(parsed);
    if (
      !body.success ||
      body.data.memory.thread !== grant.thread ||
      body.data.memory.resource !== grant.resource
    ) {
      return c.json({ error: "Forbidden" }, 403);
    }
    return scope.run(
      {
        ...grant,
        guidance: grant.guidance?.map((entry) => ({ ...entry })),
        signal: req.signal,
      },
      next,
    );
  };
  return { agent, gate };
}
