/**
 * The iPix package's Production Assistant runs on this service, under the cost rule (IPI-1493): the
 * agent the package names is served, told its brief and OpenBot's guidance, and stopped at a cost
 * nobody gave. The real Mastra server and AI SDK, against a model on loopback.
 */
import { afterAll, expect, test } from "bun:test";

let prompt = "";
const provider = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const { messages } = (await request.json()) as {
      messages: { role: string; content: unknown }[];
    };
    prompt = JSON.stringify(messages.filter(({ role }) => role === "system"));
    const chunk = (delta: unknown, finish_reason: string | null = null) =>
      `data: ${JSON.stringify({ id: "chat", object: "chat.completion.chunk", created: 0, model: "test", choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
    return new Response(
      [
        chunk({ content: "Here is a plan.\nA crew day is " }),
        chunk({ content: "$1,500.\n" }),
        chunk({}, "stop"),
        "data: [DONE]\n\n",
      ].join(""),
      { headers: { "content-type": "text/event-stream" } },
    );
  },
});
afterAll(() => provider.stop(true));

Object.assign(process.env, {
  MASTRA_TELEMETRY_DISABLED: "true",
  MANAGED_AGENT_TOKEN: "test-managed-token",
  CONNECTED_BOT_TOKEN: "test-connected-token",
  BOT_PROVIDER: "openai",
  BOT_MODEL: "gpt-4.1-mini",
  OPENAI_API_KEY: "test",
  OPENAI_BASE_URL: new URL("/v1", provider.url).toString(),
  IPIX_PRODUCTION_ASSISTANT_ENABLED: "true",
});
const { createHonoServer } = await import("@mastra/deployer/server");
// Its own copy: which agents are served is settled at import, and other tests import it without the flag.
const own = "../index.ts?production-assistant";
// eslint-disable-next-line no-unsanitized/method -- a fixed path written above, never input
const { mastra } = (await import(own)) as typeof import("../index.ts");
const app = await createHonoServer(mastra, { browserStream: false, tools: {} });

const root = new URL("../../../../config/ipix/", import.meta.url);
const read = async (name: string) =>
  Bun.YAML.parse(await Bun.file(new URL(name, root)).text());

test("the package's Production Assistant is served here, on OpenBot's managed address", async () => {
  const { agents } = (await read("agents.yaml")) as {
    agents: Record<string, unknown>[];
  };
  const packaged = agents.find(({ id }) => id === "production-assistant");
  // The server sends its own token only to this address, and leaves the Bot out while it is unset.
  expect(packaged).toMatchObject({
    type: "remote-mastra",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the package's own placeholder
    endpoint: "${MANAGED_AGENT_AG_UI_URL:-}",
  });
  const id = String(packaged?.remote_agent_id);
  const headers = { "x-openbot-agent-token": "test-managed-token" };
  for (const path of [`/api/agents/${id}`, `/${id}/capabilities`]) {
    expect((await app.request(path)).status).toBe(401);
    expect((await app.request(path, { headers })).status).toBe(200);
  }
  const { channels } = (await read("channels.yaml")) as {
    channels: { permitted_agents: string[] }[];
  };
  expect(channels[0]?.permitted_agents).toContain("production-assistant");
});

test("a Bot connected with its own key is still offered one agent, so OpenBot can match it", async () => {
  const listed = async (headers: Record<string, string>) => {
    const response = await app.request("/api/agents", { headers });
    expect(response.status).toBe(200);
    return Object.keys((await response.json()) as object).sort();
  };
  const managed = { "x-openbot-agent-token": "test-managed-token" };
  const connected = { authorization: "Bearer test-connected-token" };
  expect(await listed(managed)).toEqual(["openbot", "production-assistant"]);
  expect(await listed(connected)).toEqual(["openbot"]);
  expect(await listed({ ...managed, ...connected })).toEqual(["openbot"]);
  expect((await app.request("/api/agents")).status).toBe(401);
});

test("it is told its brief and OpenBot's guidance, and stops at a cost nobody gave", async () => {
  const response = await app.request(
    "/api/agents/production-assistant/stream",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-openbot-agent-token": "test-managed-token",
      },
      body: JSON.stringify({
        messages: [
          {
            role: "user",
            content: "Plan a shoot: 30 images, at most USD 5,000.",
          },
        ],
        requestContext: {
          "ag-ui": {
            context: [
              { description: "OpenBot standing role", value: "Standing role" },
            ],
          },
        },
      }),
    },
  );
  const wire = await response.text();
  expect(response.status, wire).toBe(200);
  expect(wire).toContain("Here is a plan.");
  expect(wire).toContain("I stopped this answer");
  expect(wire).not.toContain("1,500");
  expect(prompt).toContain("draft_shoot_plan");
  expect(prompt).toContain("Standing role");
});
