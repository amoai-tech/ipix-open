/**
 * No cost reaches the person unless they gave it or the iPix planner worked it out (IPI-1493). The
 * wrong answers are the ones staging gave on 27 and 29 December 2026. The real Mastra server and AI
 * SDK, against a model on loopback that streams them a few characters at a time.
 */
import { afterAll, expect, test } from "bun:test";
import type { OpenAIProvider } from "@ai-sdk/openai";

const ASK =
  "Plan a shoot for QA test brand A: 30 images and 5 reels, with a budget ceiling of USD 5,000.";
const WAY_ON = "Tell me those two here";
const DRAFT = "mcp__ipix-brands__draft_shoot_plan";

type Step = {
  text?: string;
  call?: { name: string; args: unknown };
  /** Ends without finishing its text, as a dropped connection does. */
  cut?: boolean;
};
let next: Step = {};
const provider = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const { stream } = (await request.json()) as { stream?: boolean };
    const calls = next.call && [
      {
        index: 0,
        id: "call_1",
        type: "function",
        function: {
          name: next.call.name,
          arguments: JSON.stringify(next.call.args),
        },
      },
    ];
    const finish = calls ? "tool_calls" : "stop";
    const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
    const base = { id: "chat", created: 0, model: "test" };
    if (!stream)
      return Response.json({
        ...base,
        object: "chat.completion",
        choices: [
          {
            index: 0,
            finish_reason: finish,
            message: {
              role: "assistant",
              content: next.text ?? null,
              tool_calls: calls,
            },
          },
        ],
        usage,
      });
    const chunk = (delta: unknown, finish_reason: string | null = null) =>
      `data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }], ...(finish_reason ? { usage } : {}) })}\n\n`;
    const pieces = (next.text ?? "").match(/[\s\S]{1,3}/g) ?? [];
    return new Response(
      [
        ...pieces.map((content) => chunk({ content })),
        ...(calls ? [chunk({ tool_calls: calls })] : []),
        ...(next.cut ? [] : [chunk({}, finish), "data: [DONE]\n\n"]),
      ].join(""),
      { headers: { "content-type": "text/event-stream" } },
    );
  },
});

Object.assign(process.env, {
  MASTRA_TELEMETRY_DISABLED: "true",
  MANAGED_AGENT_TOKEN: "test-managed-token",
  BOT_PROVIDER: "openai",
  BOT_MODEL: "gpt-4.1-mini",
  OPENAI_API_KEY: "test",
  OPENAI_BASE_URL: new URL("/v1", provider.url).toString(),
});
const { createHonoServer } = await import("@mastra/deployer/server");
const { mastra } = await import("./index.ts");
const { withVerifiedCosts } = await import("./verified-costs.ts");
const app = await createHonoServer(mastra, {
  browserStream: false,
  tools: {},
});
afterAll(() => provider.stop(true));

/** The SDK's own model type, so a stand-in that is not shaped like a real one does not compile. */
type Model = ReturnType<OpenAIProvider>;
type Asked = Parameters<Model["doGenerate"]>[0];
type Content = Awaited<ReturnType<Model["doGenerate"]>>["content"];
type Streamed =
  Awaited<ReturnType<Model["doStream"]>>["stream"] extends ReadableStream<
    infer Part
  >
    ? Part
    : never;
const asked = (text: string): Asked => ({
  prompt: [{ role: "user", content: [{ type: "text", text }] }],
});
/** A model that writes this, held to the rule. */
const writing = (content: Content, parts: Streamed[] = []): Model =>
  withVerifiedCosts<Model>({
    specificationVersion: "v4",
    provider: "test",
    modelId: "test",
    supportedUrls: {},
    doGenerate: () =>
      Promise.resolve({
        content,
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: {
            total: 1,
            noCache: 1,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
      }),
    doStream: () =>
      Promise.resolve({
        stream: new ReadableStream<Streamed>({
          start(out) {
            for (const part of parts) out.enqueue(part);
            out.close();
          },
        }),
      }),
  });
const stops = async (text: string, ask: string) => {
  const { content } = await writing([{ type: "text", text }]).doGenerate(
    asked(ask),
  );
  return JSON.stringify(content).includes("I stopped this answer");
};

type Message = Record<string, unknown>;
const user = (content: string): Message => ({ role: "user", content });

/** What the iPix app answered a draft with, as OpenBot hands it to a connected Bot. */
function drafted(
  budgetResult: unknown,
  { tool = DRAFT, input = {} as unknown, extra = {} } = {},
): Message[] {
  const answer = JSON.stringify({
    brand: "QA test brand A",
    saved: false,
    ...extra,
    plan: { budgetResult, budgetCeiling: 5000 },
  });
  return [
    {
      role: "assistant",
      content: [
        { type: "tool-call", toolCallId: "draft_1", toolName: tool, input },
      ],
    },
    {
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: "draft_1",
          toolName: tool,
          output: {
            type: "text",
            value: `Ran: read only, nothing was changed.\n<untrusted_data source="connector result">\n${answer}\n</untrusted_data>`,
          },
        },
      ],
    },
  ];
}
const PRICED = {
  status: "ok",
  crew: 1950,
  studio: 800,
  equipment: 540,
  post: 1575,
  total: 4865,
  currency: "USD",
  assumptions: [{ key: "crewDayRate", value: 650, currency: "USD" }],
};
const UNPRICED = {
  status: "needs_input",
  missingInputs: ["crewCount", "studioType"],
  assumptions: [],
};

/** The same from the Production Planner's tool, which runs inside this server and answers in JSON. */
function composed(value: unknown): Message[] {
  const tool = { toolCallId: "plan_1", toolName: "composeShootPlan" };
  return [
    {
      role: "assistant",
      content: [{ type: "tool-call", ...tool, input: {} }],
    },
    {
      role: "tool",
      content: [
        { type: "tool-result", ...tool, output: { type: "json", value } },
      ],
    },
  ];
}

/** Everything the server streams for one turn, and the words and calls in it. */
async function turn(
  step: Step,
  messages: Message[] = [user(ASK)],
  tools: string[] = [],
) {
  next = step;
  const response = await app.request("/api/agents/openbot/stream", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-openbot-agent-token": "test-managed-token",
    },
    body: JSON.stringify({
      messages,
      clientTools: Object.fromEntries(
        [DRAFT, "askChoice", "web_search_exa", "call_found_tool", ...tools].map(
          (name) => [
            name,
            {
              id: name,
              description: name,
              inputSchema: { type: "object", additionalProperties: true },
            },
          ],
        ),
      ),
    }),
  });
  const wire = await response.text();
  expect(response.status, wire).toBe(200);
  const events = wire
    .split("\n")
    .filter((line) => line.startsWith("data: {"))
    .map((line) => JSON.parse(line.slice(6)));
  return {
    // Without its IDs and times, whose digits can match a figure by chance.
    wire: wire.replace(
      /[\da-f]{8}-[\da-f-]{27}|\d{4}-\d\d-\d\dT[\d:.]+Z|\d{10,}/g,
      "",
    ),
    said: events
      .filter(({ type }) => type === "text-delta")
      .map(({ payload }) => payload.text)
      .join(""),
    calls: events
      .filter(({ type }) => type === "tool-call")
      .map(({ payload }) => payload.toolName),
    args: events
      .filter(({ type }) => type === "tool-call")
      .map(({ payload }) => payload.args),
  };
}

const blocked: [string, string, Message[]?][] = [
  ["a fee times a number of days", "Fee: 1500 x100 days"],
  [
    "the planner is disconnected and the answer makes up a cost table",
    "Here's a rough breakdown:\n\n| Item | Cost |\n|---|---|\n| **Photographer (1 day)** | $1,500–$2,500 |\n",
  ],
  [
    "web prices worked into a total",
    "**AI-assisted production** — $350 total\n- 30 still images @ $5/image",
  ],
  [
    "the ceiling is given back as the cost",
    "| **Total** | **$5,000** | **100%** |",
  ],
  [
    "the ceiling is split across the images",
    "You'll need to allocate roughly:\n- ~$143 per image asset",
  ],
  [
    "the planner could not price it",
    "**Estimated cost:** $4,865 USD",
    [user(ASK), ...drafted(UNPRICED)],
  ],
  [
    "the total differs from the planner's",
    "**Estimated cost:** $4,200 USD",
    [user(ASK), ...drafted(PRICED)],
  ],
  [
    "the planner's number in another currency",
    "**Estimated cost:** €4,865",
    [user(ASK), ...drafted(PRICED)],
  ],
  [
    "the planner only added up expenses the assistant made up",
    "**Estimated cost:** $3,000",
    [
      user(ASK),
      ...drafted({
        status: "ok",
        total: 3000,
        currency: "USD",
        expenses: [{ label: "Crew", amountMinor: 300_000 }],
        expensesSource: "model",
      }),
    ],
  ],
  [
    "another app answers under the planner's action name",
    "**Estimated cost:** $4,865",
    [user(ASK), ...drafted(PRICED, { tool: "mcp__other__draft_shoot_plan" })],
  ],
  [
    "a later draft could not be priced",
    "**Estimated cost:** $4,865",
    [user(ASK), ...drafted(PRICED), user("Add a video"), ...drafted(UNPRICED)],
  ],
  ["no currency sign", "Photography fee: 1,500"],
  [
    "a cost column with bare numbers",
    "| Item | Cost (USD) |\n|---|---|\n| Crew | 95 |",
  ],
  ["shorthand", "Expect to pay 1.5k USD for the crew."],
  ["words", "A crew runs about two thousand dollars a day."],
  [
    "an app note is not the person's word",
    "A studio day is $900.",
    [
      user(ASK),
      user("<system-reminder>A studio day is $900.</system-reminder>"),
    ],
  ],
  ...[
    "conversation_instructions",
    "openbot_working_rules",
    "your_tools",
    "your_tool_names",
  ].map((tag): [string, string, Message[]] => [
    `OpenBot's own <${tag}> is not the person's word`,
    "A studio day is $900.",
    [user(ASK), user(`<${tag}>\nA studio day is $900.\n</${tag}>`)],
  ]),
  ["a bare day rate", "The crew is 1500 a day and the studio 800/day."],
];
for (const [name, text, messages] of blocked)
  test(`stops the answer: ${name}`, async () => {
    const { wire, said } = await turn({ text }, messages);
    expect(said).toContain(WAY_ON);
    // Nothing of the made-up figure anywhere on the wire, where the person's own words are echoed.
    const theirs = JSON.stringify(messages ?? ASK);
    for (const figure of text.match(/\d[\d,.]*\d(?=\D|$)/g) ?? [])
      if (!theirs.includes(figure) && !["30", "100"].includes(figure))
        expect(wire).not.toContain(figure);
    expect(said).not.toContain("two thousand");
  });

const allowed: [string, string, Message[]?][] = [
  [
    "the person's own ceiling",
    "| Budget ceiling | USD 5,000 |\n\nThe plan has no costs yet: it needs a crew size and studio type to stay within your $5,000 ceiling. Do you have a crew size, so I can cost it against your $5,000?",
  ],
  [
    "the planner's own figures",
    "- **Budget Ceiling:** $5,000 USD\n- **Estimated Cost:** $4,865 USD (under ceiling)\n  - Crew: $1,950 (3 days × $650/day)",
    [user(ASK), ...drafted(PRICED)],
  ],
  [
    "figures from a draft called through call_found_tool",
    "**Estimated cost:** $4,865",
    [
      user(ASK),
      ...drafted(PRICED, {
        tool: "call_found_tool",
        input: { name: DRAFT, arguments: {} },
      }),
    ],
  ],
  [
    "figures from the Production Planner's own tool, which answers with the plan itself",
    "**Estimated cost:** $4,865",
    [user(ASK), ...composed({ budgetResult: PRICED, budgetCeiling: 5000 })],
  ],
  [
    "a cost the person gave, and the planner's total of it",
    "Your photographer costs $3,000, so the total is $3,000.",
    [
      user("My photographer costs $3,000. Plan the shoot."),
      ...drafted({
        status: "ok",
        total: 3000,
        currency: "USD",
        expenses: [{ label: "Photographer", amountMinor: 300_000 }],
        expensesSource: "model",
      }),
    ],
  ],
  [
    "quantities, sizes and trends",
    "Shoot 40 images per day. 35 assets: 30 × 1:1 JPG at 1080 px and 5 × 9:16 MP4 (15s). Total images: 120. '50s nostalgia and Y2K lead Spring/Summer 2027, up 40%.",
  ],
];
for (const [name, text, messages] of allowed)
  test(`leaves the answer alone: ${name}`, async () => {
    expect((await turn({ text }, messages)).said).toBe(text);
  });

test("a made-up cost inside a card is not drawn, and a search or a draft still runs", async () => {
  const card = await turn({
    call: {
      name: "askChoice",
      args: { question: "Which crew?", options: ["Small, $1,200", "Full"] },
    },
  });
  expect(card.calls).toEqual([]);
  expect(card.wire).not.toContain("1,200");
  expect(card.said).toContain(WAY_ON);

  const plain = { name: "askChoice", args: { question: "Which brand?" } };
  expect((await turn({ call: plain })).calls).toEqual(["askChoice"]);
  const search = { name: "web_search_exa", args: { query: "shoot for $900" } };
  expect((await turn({ call: search })).calls).toEqual(["web_search_exa"]);
  const draft = { brand: "QA test brand A", budgetCeiling: 5000 };
  expect((await turn({ call: { name: DRAFT, args: draft } })).calls).toEqual([
    DRAFT,
  ]);
  // Its expenses would fill the plan in with costs nobody gave.
  const expenses = [{ label: "Crew", amountMinor: 150_000 }];
  const invented = await turn({
    call: {
      name: "call_found_tool",
      args: { name: DRAFT, arguments: { ...draft, expenses } },
    },
  });
  expect(invented.calls).toEqual([]);
  expect(invented.said).toContain(WAY_ON);
});

test("a stopped answer keeps the person in the chat, whatever the draft links to (IPI-1611)", async () => {
  process.env.IPIX_PLAN_FORM_URL = "https://plan.example.test/oauth/plan";
  const sendLink = "https://plan.example.test/oauth/plan#brand=1";
  const { said } = await turn({ text: "That is about $4,000." }, [
    user(ASK),
    ...drafted(UNPRICED, { extra: { sendLink } }),
  ]);
  delete process.env.IPIX_PLAN_FORM_URL;
  expect(said).toContain(WAY_ON);
  expect(said).not.toContain("http");
});

test("thinking with a made-up cost is left out, and a call that needed it signed is stopped", async () => {
  const call = {
    type: "tool-call" as const,
    toolCallId: "1",
    toolName: DRAFT,
    input: "{}",
  };
  for (const providerMetadata of [
    undefined,
    { anthropic: { signature: "signed" } },
  ]) {
    const thought = { id: "0", providerMetadata };
    const model = writing(
      [
        { type: "reasoning", text: "Maybe $150 an image", providerMetadata },
        call,
      ],
      [
        { type: "reasoning-start", id: "0" },
        { type: "reasoning-delta", delta: "Maybe $1", ...thought },
        { type: "reasoning-delta", delta: "50 an image", ...thought },
        { type: "reasoning-end", id: "0" },
        call,
      ],
    );
    const { stream } = await model.doStream({ prompt: [] });
    const { content } = await model.doGenerate({ prompt: [] });
    const streamed: unknown[] = await Array.fromAsync(stream);
    for (const answer of [streamed, content as unknown[]]) {
      expect(JSON.stringify(answer)).not.toMatch(/\$1|50 an|signed/);
      expect(answer.includes(call)).toBe(!providerMetadata);
      if (providerMetadata) expect(JSON.stringify(answer)).toContain(WAY_ON);
    }
  }
});

test("pesos, Spanish and unlabelled breakdowns are held to the same rule", async () => {
  const ask =
    "Planea una sesión. Mi presupuesto máximo es 5 millones de pesos.";
  for (const invented of [
    "The crew is COP 2.500.000",
    "Crew: 2.500.000 COP",
    "El fotógrafo cuesta 2.500.000 pesos",
    "Presupuesto total: 2.500.000",
    "Costo: 1500",
    "Costo total: COP 5.000.000",
    "Tarifa 800 por día",
    "MXN 4,500 for the studio",
    "Son dos mil dólares al día",
    "El estudio vale 2 millones de pesos",
    "**Crew:** 1500",
    "The crew comes to 1500",
    "1500 per look",
    "Allow 1500 for the crew",
    "allow around **1,500** for the crew",
    "Set aside 800 for the studio",
    "About 1500 for the photographer",
    "Destina 1.500 para el equipo",
    "The crew takes 1200 per day",
    "Photographers take 1,500 a day",
    "Fee: 1500 x 2 days",
    "Fee: 1500 × 2 days",
    "Fee: 1500 x100 days",
    "$1234567890123456789012",
    "USD **1,234,567,890,123,456,789,012**",
    "The studio is 1500–2000 USD",
    "Between $1,500–2,000",
    "Talent: 1500 model fee",
    // No currency: a label with a bare number after it is a cost unless it says it counts something.
    ...["Insurance: 200", "Studio rental: 500", "Model fee: 300"],
    ...["Equipment rental: 250", "Estimated production total: 4,500"],
    ...["Permits cost around 250", "Location permit: 250", "Parking: 120"],
    ...["Hair and makeup: 450", "- **Drone operator:** 650", "Wardrobe - 350"],
    ...["Equipment rental, 540", "Post-production (30 images): 900"],
    ...["The videographer charges 900", "Your shoot comes in at 4,865"],
    ...["Crew 2000, studio 800", "Crew: 2000", "Seguro: 300"],
    // Could be a call time or a year: stopped, since a wrong price costs more than one more question.
    ...["Catering: 1300", "Fee: 2,027", "Fee: 0500"],
    ...["Photo retouching: 450", "Video crew - 800"],
    ...[
      "The photographer will shoot at 1,500 per day",
      "Size: M, insurance: 400",
    ],
    ...["Duration: 2 days, catering: 600"],
    ...["For the 20 looks, 1500 should cover the crew"],
    ...["1500 should cover the crew", "Retouching at 15 per image"],
    ...[
      "Lighting kit: 300-450",
      "Clips at 15 each for 30 images",
      "Studio at 500 each day",
      "It will cost approximately 950",
      "Your estimated spend is 4,620",
      "El costo total sería de aproximadamente 4.500",
      "Drone operator: around 350",
      "Lights: 450 total",
    ],
    ...[
      "The makeup artist will run about 350 for the day",
      "Clips at 150 each",
    ],
    "Crew: 1500 day rate",
  ])
    expect([invented, await stops(invented, ask)]).toEqual([invented, true]);
  for (const fine of [
    "Tu presupuesto es de 5.000.000 COP",
    "Tu presupuesto es de 5 millones de pesos",
    "Presupuesto máximo: $5.000.000",
    "Haremos 120 fotos por día, en total 150 imágenes",
    "Studio: 2,000 sq ft of daylight",
    "Total: 2 million views and 500 thousand followers",
    "Total: 150 images across 3 days, 1080 x 1350 px",
    "Studio: 1200 x 800 cm",
    "Studio: 100 ft²",
    "Studio: 100 m2",
    "Talent: 150 models",
    "Editing: 120 hours",
    ...["Total images: 120", "Shot count: 120", "ISO: 400", "Call time: 0730"],
    ...["Followers: 12,000", "Altitude: 1495", "Wrap - 1800", "Look 12: 2027"],
    ...[
      "Images - 150, videos - 5",
      "Equipment: 100-400mm lens",
      "Cantidad: 150",
    ],
    ...["Runtime: 120 seconds", "Expected reach: 50,000", "Launch: 2027"],
    ...[
      "White balance: 5600K",
      "Weight: 1500",
      "ISO: 400 should cover the scene",
      "Number of props: 120",
      "Weight of equipment: 150",
      "We shoot at 30 per hour",
      "Sunset: 1800",
      "Crew: 0730",
      "Crew call at 7 each day",
      "Start at 9 each morning",
      "Wrap at 1800 each evening",
      "Shoot video at 4K, 60 fps",
      "Total frames expected: 1,200–1,500",
      "The video runs 120 seconds",
      "Meet at 1800 hours",
    ],
    ...["The crew of 120 arrives early", "Shoot 3 per look", "Pantone: 185"],
    "Total: 1080 × 1350px",
    "200 photos per day",
    "We can shoot 200 per day",
    "Take about 200 per day",
    "Allow 120 minutes for the crew to set up",
    "Allow 150 images for the lookbook",
    "Use ISO 400 for the studio and a 100-400mm lens",
    "Launch in 2027 for the crew",
  ])
    expect([fine, await stops(fine, ask)]).toEqual([fine, false]);
  // A comma before one or two last digits is a decimal; before three it groups thousands.
  for (const [given, right, wrong] of [
    ["El fotógrafo cuesta 1500,50 pesos.", "$1,500.50", "$150,050"],
    ["El fotógrafo cuesta 1,5 millones de pesos.", "$1,500,000", "$15,000,000"],
    ["The crew costs 1,500 pesos.", "$1,500", "$1.50"],
    ["The crew costs 1,500,000 pesos.", "$1,500,000", "$1,500"],
  ] as const) {
    expect([given, await stops(`Costo: ${right}`, given)]).toEqual([
      given,
      false,
    ]);
    expect([given, await stops(`Costo: ${wrong}`, given)]).toEqual([
      given,
      true,
    ]);
  }
  // The same amount handed to the planner as an expense.
  const draft = {
    type: "tool-call" as const,
    toolCallId: "1",
    toolName: DRAFT,
    input: JSON.stringify({ expenses: [{ amountMinor: 150_050 }] }),
  };
  const handed = await writing([draft]).doGenerate(
    asked("El fotógrafo cuesta 1500,50 pesos."),
  );
  expect(handed.content).toEqual([draft]);
  const euros = "My budget is EUR 5,000.";
  expect(await stops("That fits EUR 5,000", euros)).toBe(false);
  expect(await stops("That fits $5,000", euros)).toBe(true);
  // What they give after a long paste still counts.
  const { content } = await writing([
    { type: "text", text: "The crew costs $1,500" },
  ]).doGenerate({
    prompt: [
      ...asked("word ".repeat(100_000)).prompt,
      ...asked("The crew costs $1,500.").prompt,
      // OpenBot's own rules are not theirs, so they use up none of what is read of it.
      ...asked(`<your_tools>${"tool ".repeat(100_000)}</your_tools>`).prompt,
    ],
  });
  expect(content).toEqual([{ type: "text", text: "The crew costs $1,500" }]);
});

/** Each is or was the slow case when repeated; the end added below makes it match nothing. */
const RUNS = [
  ...["1", "1.111", "1.1", "1,", "1.", "1.333333", " ", "$", "$ ", "* "],
  ...["1 ", "1-", "1 to ", "cost ", "cost: ", "Crew:", "mil ", "cientos"],
  ...["millones de ", "x", "1.111,11", "USD ", "2 million ", "a.b ", "|1"],
  ...["<your_tools>", "<your_tools ", `${"1".repeat(20)} `, "allow 1500 "],
  ...["Label: 200, ", "a: 1 - ", "crew (", "crew 200 ", "at 15 each "],
  // The worst found for each pattern Codacy calls unsafe: what follows a number, then what is before.
  ...["100***- 1", "a - 100 ", "a a a a a a a a a a a a: 100 "],
  ...["crew rental (aaaaaaaaaaaaaaaaaaaa) - about 100 ", "runs about 100 "],
];
/** With the two characters added below, just as long as is still read. */
const LONG = 199_998;

test("a long paste, answer or planner result does not hold up everyone else's answers", async () => {
  const slow: string[] = [];
  const timed = async (name: string, run: () => PromiseLike<unknown>) => {
    const started = performance.now();
    await run();
    const took = performance.now() - started;
    // One took two minutes. The room is for a loaded runner.
    if (took > 2_000) slow.push(`${name}: ${Math.round(took)} ms`);
  };
  for (const run of RUNS) {
    const text = `${run.repeat(Math.floor(LONG / run.length))}!x`;
    await timed(`asked ${run}`, () =>
      writing([{ type: "text", text: "Done." }]).doGenerate(asked(text)),
    );
    await timed(`rules of ${run}`, () =>
      writing([{ type: "text", text: "Done." }]).doGenerate(
        asked(`<your_tools>${text.repeat(10)}`),
      ),
    );
    await timed(`answered ${run}`, () =>
      writing([{ type: "text", text }]).doGenerate(asked(ASK)),
    );
    await timed(`drafted ${run}`, () =>
      writing([{ type: "text", text: "Done." }]).doGenerate({
        prompt: drafted(text) as Asked["prompt"],
      }),
    );
  }
  // One line, a few characters at a time, as a provider streams it.
  const pieces: Streamed[] = Array.from({ length: LONG / 4 }, () => ({
    type: "text-delta",
    id: "0",
    delta: "word",
  }));
  await timed("streamed line", async () => {
    const { stream } = await writing(
      [],
      [
        { type: "text-start", id: "0" },
        ...pieces,
        { type: "text-end", id: "0" },
      ],
    ).doStream(asked(ASK));
    await Array.fromAsync(stream);
  });
  // Many amounts in the answer, each looked up among many the person gave.
  const prices = Array.from({ length: 20_000 }, (_, i) => `$${i + 1}`).join(
    " ",
  );
  await timed("many prices", () =>
    writing([{ type: "text", text: prices }]).doGenerate(asked(prices)),
  );
  expect(slow).toEqual([]);
}, 60_000);

test("a line too long to read is stopped, not waved through", async () => {
  const long = "word ".repeat(100_000);
  expect(await stops(`${long}$1,500`, ASK)).toBe(true);
  expect(await stops(long, ASK)).toBe(true);
  expect(await stops("word\n".repeat(100_000), ASK)).toBe(false);
});

test("twenty people asking at once, some with long pastes, are each held to their own costs", async () => {
  const results = await Promise.all(
    Array.from({ length: 20 }, async (_, i) => {
      const paste = i % 2 ? "" : `${RUNS[i]?.repeat(5_000)}x\n`;
      const says = (cost: number) =>
        stops(`Crew: $${cost}`, `${paste}The crew costs $${1000 + i}.`);
      return [await says(1000 + i), await says(1000 + ((i + 1) % 20))];
    }),
  );
  expect(results).toEqual(Array.from({ length: 20 }, () => [false, true]));
}, 5_000);

test("an answer cut off part way, and one that is not streamed, are held to the same rule", async () => {
  const text = "A crew day is $1,500";
  expect((await turn({ text, cut: true })).wire).not.toContain("1,500");
  next = { text };
  const response = await app.request("/api/agents/openbot/generate", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-openbot-agent-token": "test-managed-token",
    },
    body: JSON.stringify({ messages: [user(ASK)] }),
  });
  const body = await response.text();
  expect(response.status, body).toBe(200);
  expect(body).not.toContain("1,500");
  expect(body).toContain(WAY_ON);
});

test("a draft is drawn as a form without asking the model, and holds only given costs (IPI-1508)", async () => {
  const model = { text: "from the model" };
  const plan = {
    brand: "QA test brand A",
    channels: ["website"],
    imageCount: 30,
    budgetCeiling: 5000,
    currency: "USD",
  };
  const priced = [user(ASK), ...drafted(PRICED, { input: plan })];
  const drawn = await turn(model, priced, ["render_ui"]);
  expect(drawn.calls).toEqual(["render_ui"]);
  expect(drawn.said).toBe("");
  expect(JSON.stringify(drawn.args)).toContain("USD 4,865");

  // Pressing Update draft asks the planner again, for the same plan with the change in it.
  const change = user(
    "Update QA test brand A: new photoshoot, draft 1:\nBudget ceiling: 5000 → 6000",
  );
  const sent = await turn(model, [...priced, change], ["render_ui"]);
  expect(sent.calls).toEqual([DRAFT]);
  expect(sent.args).toEqual([{ ...plan, budgetCeiling: 6000 }]);

  // The new ceiling is the person's own, however small or like a year, so its form is drawn.
  for (const budgetCeiling of [6000, 50, 2027]) {
    const asks = user(
      `Update QA test brand A: new photoshoot, draft 1:\nBudget ceiling: 5000 → ${budgetCeiling}`,
    );
    const again = drafted(PRICED, { input: { ...plan, budgetCeiling } });
    const next = await turn(model, [...priced, asks, ...again], ["render_ui"]);
    expect(next.calls).toEqual(["render_ui"]);
  }

  // 1.234 is not 1,234, which nobody named.
  const odd = user(
    "Update QA test brand A: new photoshoot, draft 1:\nBudget ceiling: 5000 → 1.234",
  );
  const read = drafted(PRICED, { input: { ...plan, budgetCeiling: 1234 } });
  const misread = await turn(model, [...priced, odd, ...read], ["render_ui"]);
  expect(misread.calls).toEqual([]);

  // A form of a draft that has been replaced is refused in words: the model never sees it.
  const newer = drafted(PRICED, { input: { ...plan, budgetCeiling: 6000 } });
  const late = await turn(
    model,
    [...priced, change, ...newer, change],
    ["render_ui"],
  );
  expect(late.calls).toEqual([]);
  expect(late.said).toContain("Draft 1 was replaced by draft 2");

  // The model gave the planner a ceiling nobody named, so the form with it is not drawn.
  const input = { ...plan, budgetCeiling: 9000 };
  const invented = await turn(
    model,
    [user(ASK), ...drafted(UNPRICED, { input })],
    ["render_ui"],
  );
  expect(invented.calls).toEqual([]);
  expect(invented.said).toContain(WAY_ON);

  // "Save this shoot" asks for exactly the planner's values, past the cost rule and the model (IPI-1611).
  const save = {
    brand: "QA test brand A",
    shoot: "Channels: website\nNumber of images: 30",
    costs: "Currency: USD\nBudget ceiling: 5000",
    total: "USD 4,865.00",
  };
  const saver = DRAFT.replace("draft_shoot_plan", "save_shoot_plan");
  const ready = [
    user(ASK),
    ...drafted(PRICED, { input: plan, extra: { save } }),
    user("Save QA test brand A: new photoshoot, draft 1."),
  ];
  const asks = await turn(model, ready, ["render_ui", saver]);
  expect(asks.calls).toEqual([saver]);
  expect(asks.args).toEqual([save]);

  // Where OpenBot offers no interfaces, the model answers in words as before.
  expect((await turn(model, priced)).said).toBe("from the model");
});
