import { describe, expect, test } from "bun:test";
import { request as httpsRequest } from "node:https";
import { waitUntil } from "../support/wait-until";

/**
 * Opt-in live regression, not part of the credential-free CI proof.
 * Reference: OpenBot v1.2.22 api/openapi/learning.yaml and conversations.yaml.
 * Uses only staging and a real authorized session or the existing QA API key.
 */
const organization = "/api/v2/organizations/default";
const enabled = process.env.OPENBOT_LIVE_IPIX_NO_LEARNING === "1";
const cookie = process.env.OPENBOT_SMOKE_COOKIE;
const key = process.env.OPENBOT_API_KEY_STAGING;

type Route = "learning" | "bots" | "create" | "messages" | "refusals";

function requestPath(
  route: Route,
  conversationId?: string,
  query?: URLSearchParams,
) {
  const fixed = {
    learning: "/settings/learning",
    bots: "/bots",
    create: "/conversations",
  };
  let path: string;
  if (route === "messages" || route === "refusals") {
    // Conversation identifiers are opaque, single path segments.
    if (!conversationId || !/^[A-Za-z0-9_-]{1,256}$/.test(conversationId)) {
      throw new Error("Invalid QA conversation identifier");
    }
    const suffix = route === "messages" ? "messages" : "refused-turns";
    path = `/conversations/${conversationId}/${suffix}`;
  } else {
    path = fixed[route];
  }
  return `${organization}${path}${query?.size ? `?${query.toString()}` : ""}`;
}

function requireSuccess(status: number, route: Route) {
  // Native HTTPS does not follow redirects. Reject every non-2xx response.
  if (status < 200 || status >= 300) throw new Error(`${route} HTTP ${status}`);
}

function request<T>(
  route: Route,
  options: {
    conversationId?: string;
    body?: object;
    query?: URLSearchParams;
  } = {},
): Promise<T> {
  if (!cookie && !key)
    throw new Error("Authorized staging credential required");
  const { conversationId, body, query } = options;
  const path = requestPath(route, conversationId, query);
  const payload = body ? JSON.stringify(body) : undefined;
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        protocol: "https:",
        hostname: "ipix-open-staging-staging.up.railway.app",
        port: 443,
        path,
        method: body ? "POST" : "GET",
        headers: {
          ...(cookie ? { cookie } : { authorization: `Bearer ${key}` }),
          ...(payload
            ? {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(payload),
                "Idempotency-Key": crypto.randomUUID(),
              }
            : {}),
        },
        signal: AbortSignal.timeout(10_000),
      },
      (response) => {
        response.setEncoding("utf8");
        let raw = "";
        response.on("data", (chunk: string) => {
          raw += chunk;
        });
        response.on("error", reject);
        response.on("end", () => {
          try {
            requireSuccess(response.statusCode ?? 0, route);
            resolve(JSON.parse(raw) as T);
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.on("error", reject);
    req.end(payload);
  });
}

test("staging QA routes reject unsafe identifiers and redirect responses", () => {
  expect(requestPath("learning")).toBe(`${organization}/settings/learning`);
  expect(
    requestPath(
      "messages",
      "channel_qa",
      new URLSearchParams({ botId: "bot-a" }),
    ),
  ).toBe(`${organization}/conversations/channel_qa/messages?botId=bot-a`);
  for (const id of [
    "..",
    "../bots",
    "//example.com",
    "x?query",
    "x#fragment",
    "x%2f",
  ]) {
    expect(() => requestPath("messages", id)).toThrow(
      "Invalid QA conversation identifier",
    );
  }
  for (const status of [301, 302, 307, 308, 401, 500]) {
    expect(() => requireSuccess(status, "messages")).toThrow();
  }
  expect(() => requireSuccess(200, "messages")).not.toThrow();
});

type Message = {
  id: string;
  role: string;
  botId: string | null;
  text: string;
  status: string;
};

async function messages(conversationId: string, botId: string) {
  return (
    await request<{ messages: Message[] }>("messages", {
      conversationId,
      query: new URLSearchParams({ botId }),
    })
  ).messages;
}

async function turn(
  conversationId: string,
  botId: string,
  prompt: string,
  expected: string,
) {
  const previous = new Set(
    (await messages(conversationId, botId)).map((m) => m.id),
  );
  const id = crypto.randomUUID();
  await request("messages", {
    conversationId,
    body: { id, botId, text: prompt },
  });
  // One shared wait (tests/support/wait-until.ts): a minute, checked every 2 s.
  return waitUntil(
    async () => {
      const history = await messages(conversationId, botId);
      const replies = history.filter(
        (m) => m.role === "bot" && m.botId === botId && !previous.has(m.id),
      );
      if (replies.some((m) => m.status === "failed")) {
        throw new Error("Bot run failed");
      }
      const reply = replies.find((m) => m.status === "completed");
      if (reply) {
        // Diagnostic flags and length identify the failure without logging live reply text.
        expect({
          learningContainerMissing: /learning container was not found/i.test(
            reply.text,
          ),
          echoedExpectedMarker: reply.text.includes(expected),
          replyLength: reply.text.length,
        }).toMatchObject({
          learningContainerMissing: false,
          echoedExpectedMarker: true,
        });
        expect(history.filter((m) => m.id === id)).toHaveLength(1);
        return reply.id;
      }
      const refused = await request<{
        refusedTurns: { code: string; message: { id: string } | null }[];
      }>("refusals", { conversationId, query: new URLSearchParams({ botId }) });
      const refusal = refused.refusedTurns.find((r) => r.message?.id === id);
      if (refusal) throw new Error(`Bot refused: ${refusal.code}`);
      return undefined;
    },
    "a completed AI reply",
    { within: 60_000, every: 2_000 },
  );
}

async function findBot(name: string) {
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ search: name });
    if (cursor) query.set("cursor", cursor);
    const page: {
      bots: { id: string; name: string }[];
      nextCursor: string | null;
    } = await request("bots", { query });
    const found = page.bots.find((bot) => bot.name === name);
    if (found) return found;
    cursor = page.nextCursor;
    if (cursor) {
      if (seen.has(cursor)) throw new Error("Repeated Bot listing cursor");
      seen.add(cursor);
    }
  } while (cursor);
  return undefined;
}

describe.skipIf(!enabled)("iPix staging without Learning", () => {
  test("administrator readback explicitly disables Learning", async () => {
    const { settings } = await request<{
      settings: { enabled: boolean; defaultTarget: unknown };
    }>("learning");
    expect(settings.enabled).toBe(false);
    expect(settings.defaultTarget).toBeNull();
  });

  for (const name of [
    "Production Assistant",
    "Brand Knowledge",
    "Chief of Staff",
  ]) {
    test(`${name} completes two turns and retains history`, async () => {
      const bot = await findBot(name);
      if (!bot) throw new Error(`Required QA Bot not available: ${name}`);
      const created = await request<{
        id?: string;
        conversation?: { id: string };
      }>("create", { body: { botIds: [bot.id] } });
      const conversationId = created.conversation?.id ?? created.id;
      if (!conversationId) throw new Error("No conversation id");
      const marker = `IPIX-QA-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const first = await turn(
        conversationId,
        bot.id,
        `This is a synthetic QA test. Remember this marker for the next message and reply only with the marker: ${marker}. No tools or actions.`,
        marker,
      );
      const second = await turn(
        conversationId,
        bot.id,
        "Reply only with the synthetic marker from my previous message. No tools or actions.",
        marker,
      );
      const history = await messages(conversationId, bot.id);
      expect(history.some((m) => m.id === first)).toBe(true);
      expect(history.some((m) => m.id === second)).toBe(true);
    }, 180_000);
  }
});
