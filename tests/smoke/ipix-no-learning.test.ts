import { describe, expect, test } from "bun:test";

/**
 * Opt-in live regression, not part of the credential-free CI proof.
 * Reference: OpenBot v1.2.22 api/openapi/learning.yaml and conversations.yaml.
 * Uses only staging and a real authorized session or the existing QA API key.
 */
const staging = "https://ipix-open-staging-staging.up.railway.app";
const organization = "/api/v2/organizations/default";
const enabled = process.env.OPENBOT_LIVE_IPIX_NO_LEARNING === "1";
const cookie = process.env.OPENBOT_SMOKE_COOKIE;
const key = process.env.OPENBOT_API_KEY_STAGING;

async function request<T>(
  path: string,
  body?: object,
  query?: URLSearchParams,
): Promise<T> {
  if (!cookie && !key)
    throw new Error("Authorized staging credential required");
  // A conversation id changes only the path, never the credential destination.
  const url = new URL(staging);
  url.pathname = `${organization}${path}`;
  if (url.origin !== staging || !url.pathname.startsWith(`${organization}/`)) {
    throw new Error("Invalid staging QA request path");
  }
  if (query) url.search = query.toString();
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      ...(cookie ? { cookie } : { authorization: `Bearer ${key}` }),
      ...(body
        ? {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          }
        : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`${path.split("/").at(-1)} HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

type Message = {
  id: string;
  role: string;
  botId: string | null;
  text: string;
  status: string;
};

async function messages(conversation: string, botId: string) {
  return (
    await request<{ messages: Message[] }>(
      `${conversation}/messages`,
      undefined,
      new URLSearchParams({ botId }),
    )
  ).messages;
}

async function turn(
  conversation: string,
  botId: string,
  prompt: string,
  expected: string,
) {
  const previous = new Set(
    (await messages(conversation, botId)).map((m) => m.id),
  );
  const id = crypto.randomUUID();
  await request(`${conversation}/messages`, { id, botId, text: prompt });
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const history = await messages(conversation, botId);
    const replies = history.filter(
      (m) => m.role === "bot" && m.botId === botId && !previous.has(m.id),
    );
    if (replies.some((m) => m.status === "failed")) {
      throw new Error("Bot run failed");
    }
    const reply = replies.find(
      (m) => m.status === "completed" && m.text.trim(),
    );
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
      refusedTurns: { code: string; message: { id: string } }[];
    }>(
      `${conversation}/refused-turns`,
      undefined,
      new URLSearchParams({ botId }),
    );
    const refusal = refused.refusedTurns.find((r) => r.message.id === id);
    if (refusal) throw new Error(`Bot refused: ${refusal.code}`);
    await Bun.sleep(2_000);
  }
  throw new Error("No completed AI reply before deadline");
}

describe.skipIf(!enabled)("iPix staging without Learning", () => {
  test("administrator readback explicitly disables Learning", async () => {
    const { settings } = await request<{
      settings: { enabled: boolean; defaultTarget: unknown };
    }>("/settings/learning");
    expect(settings.enabled).toBe(false);
    expect(settings.defaultTarget).toBeNull();
  });

  for (const name of [
    "Production Assistant",
    "Brand Knowledge",
    "Chief of Staff",
  ]) {
    test(`${name} completes two turns and retains history`, async () => {
      const { bots } = await request<{
        bots: { id: string; name: string }[];
      }>("/bots");
      const bot = bots.find((b) => b.name === name);
      if (!bot) throw new Error(`Required QA Bot not available: ${name}`);
      const created = await request<{
        id?: string;
        conversation?: { id: string };
      }>("/conversations", { botIds: [bot.id] });
      const conversationId = created.conversation?.id ?? created.id;
      if (!conversationId) throw new Error("No conversation id");
      const conversation = `/conversations/${encodeURIComponent(conversationId)}`;
      const marker = `IPIX-QA-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const first = await turn(
        conversation,
        bot.id,
        `This is a synthetic QA test. Remember this marker for the next message and reply only with the marker: ${marker}. No tools or actions.`,
        marker,
      );
      const second = await turn(
        conversation,
        bot.id,
        "Reply only with the synthetic marker from my previous message. No tools or actions.",
        marker,
      );
      const history = await messages(conversation, bot.id);
      expect(history.some((m) => m.id === first)).toBe(true);
      expect(history.some((m) => m.id === second)).toBe(true);
    }, 180_000);
  }
});
