import { beforeAll, expect, test } from "bun:test";
import type { RunAgentInput } from "@ag-ui/core";
import { captureBrowserRun } from "../examples/business-intelligence/eval/capture";
import { fromApp } from "../examples/business-intelligence/eval/from-app";
import {
  newConversation,
  runTurn,
} from "../examples/business-intelligence/eval/harness";

let browser: Awaited<ReturnType<typeof captureBrowserRun>>;

beforeAll(async () => {
  const { GlobalRegistrator } = await fromApp<
    typeof import("@happy-dom/global-registrator")
  >("@happy-dom/global-registrator");
  GlobalRegistrator.register();
  browser = await captureBrowserRun("ipix-shoot-fixture").finally(() =>
    GlobalRegistrator.unregister(),
  );
});

async function withShootFixture(
  check: (
    run: (
      operations: object[],
      conversation: ReturnType<typeof newConversation>,
      prompt: string,
    ) => ReturnType<typeof runTurn>,
    create: object,
    update: (total: number) => object,
  ) => Promise<void>,
) {
  const op = (body: object) => ({ version: "1.0", ...body });
  const surfaceId = "shoot-plan";
  const create = op({
    createSurface: {
      surfaceId,
      components: [
        {
          id: "root",
          component: "Column",
          children: ["title", "shots", "total"],
        },
      ],
    },
  });
  const update = (total: number) =>
    op({
      updateComponents: {
        surfaceId,
        components: [
          {
            id: "title",
            component: "Text",
            text: "Synthetic draft — not approved",
          },
          {
            id: "shots",
            component: "Table",
            columns: ["Look", "Photos"],
            rows: ["Ivory", "Sand", "Olive", "Black", "Blue", "White"].map(
              (look) => [look, 4],
            ),
          },
          { id: "total", component: "Text", text: `Estimated USD ${total}` },
        ],
      },
    });
  let operations: object[] = [create, update(5000)];
  let draw = true;
  let serial = 0;
  const stock = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const input = (await request.json()) as RunAgentInput;
      const id = `call-${++serial}`;
      const events = [
        { type: "RUN_STARTED", threadId: input.threadId, runId: input.runId },
        ...(draw
          ? [
              {
                type: "TOOL_CALL_START",
                toolCallId: id,
                toolCallName: "render_ui",
              },
              {
                type: "TOOL_CALL_ARGS",
                toolCallId: id,
                delta: JSON.stringify({ target: "chat", operations }),
              },
              { type: "TOOL_CALL_END", toolCallId: id },
            ]
          : [
              { type: "TEXT_MESSAGE_START", messageId: id, role: "assistant" },
              {
                type: "TEXT_MESSAGE_CONTENT",
                messageId: id,
                delta: "Draft only.",
              },
              { type: "TEXT_MESSAGE_END", messageId: id },
            ]),
        { type: "RUN_FINISHED", threadId: input.threadId, runId: input.runId },
      ];
      draw = false;
      return new Response(
        events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""),
        { headers: { "content-type": "text/event-stream" } },
      );
    },
  });
  try {
    const options = {
      endpoint: { url: `http://127.0.0.1:${stock.port}` },
      bot: {
        id: "ipix-shoot-fixture",
        name: "Shoot fixture",
        instructions: "Synthetic draft only.",
        now: new Date("2026-12-21T12:00:00Z"),
        timeZone: "UTC",
      },
      browser,
      apps: [],
    };
    await check(
      (next, conversation, prompt) => {
        operations = next;
        draw = true;
        return runTurn(conversation, prompt, options);
      },
      create,
      update,
    );
  } finally {
    stock.stop(true);
  }
}

const surfaceId = "shoot-plan";
const op = (body: object) => ({ version: "1.0", ...body });

test("iPix shoot draft accepts forward references and updates the same surface", async () => {
  await withShootFixture(async (run, create, update) => {
    const conversation = newConversation();
    const first = await run([create, update(5000)], conversation, "Plan shoot");

    expect(first.error).toBeUndefined();
    expect(first.created).toEqual([surfaceId]);
    expect(first.surfaces[0]?.rejected).toEqual([]);
    const second = await run([update(5500)], conversation, "Update budget");
    expect(second.error).toBeUndefined();
    expect(second.created).toEqual([]);
    expect(second.surfaces[0]?.rejected).toEqual([]);
    expect(conversation.surfaces.size).toBe(1);
    expect(JSON.stringify(second.surfaces)).toContain("Estimated USD 5500");
  });
});

const invalidCases = [
  [
    "unknown property",
    op({
      updateComponents: {
        surfaceId,
        components: [
          {
            id: "bad",
            component: "Text",
            text: "Invalid",
            listingId: "fake",
          },
        ],
      },
    }),
  ],
  [
    "inline child",
    op({
      updateComponents: {
        surfaceId,
        components: [
          {
            id: "root",
            component: "Column",
            children: [{ id: "bad", component: "Text", text: "Invalid" }],
          },
        ],
      },
    }),
  ],
  [
    "malformed rows",
    op({
      updateComponents: {
        surfaceId,
        components: [
          {
            id: "shots",
            component: "Table",
            columns: ["Look"],
            rows: "invalid",
          },
        ],
      },
    }),
  ],
  [
    "missing reference",
    op({
      updateComponents: {
        surfaceId,
        components: [
          { id: "root", component: "Column", children: ["nonexistent"] },
        ],
      },
    }),
  ],
  [
    "misplaced surfaceId",
    {
      ...op({
        updateComponents: {
          components: [{ id: "total", component: "Text", text: "Invalid" }],
        },
      }),
      surfaceId,
    },
  ],
] as const;

for (const [name, invalid] of invalidCases) {
  // These upstream gaps must reject, but currently do not.
  const register =
    name === "malformed rows" || name === "missing reference"
      ? test.failing
      : test;
  register(`native shoot validation: ${name}`, async () => {
    await withShootFixture(async (run, create, update) => {
      const conversation = newConversation();
      const first = await run(
        [create, update(5000)],
        conversation,
        "Plan shoot",
      );
      expect(first.error).toBeUndefined();
      expect(first.created).toEqual([surfaceId]);
      const before = structuredClone(conversation.surfaces.get(surfaceId));
      expect(before).toBeDefined();
      const result = await run([invalid], conversation, name);
      expect(result.error).toBeUndefined();
      expect(result.calls).toHaveLength(1);
      const outcome = JSON.parse(result.calls[0]!.result);
      expect(outcome.applied).toBe(0);
      expect(outcome.rejected).toHaveLength(1);
      const after = conversation.surfaces.get(surfaceId);
      expect(after?.operations).toEqual(before?.operations);
      // An invalid envelope cannot attribute its rejection to a surface.
      expect(after?.rejected).toHaveLength(
        (before?.rejected.length ?? 0) +
          (name === "misplaced surfaceId" ? 0 : 1),
      );
    });
  });
}

for (const [name, invalid] of invalidCases) {
  if (name !== "malformed rows" && name !== "missing reference") continue;
  test(`native shoot validation setup: ${name}`, async () => {
    await withShootFixture(async (run, create, update) => {
      const conversation = newConversation();
      const first = await run(
        [create, update(5000)],
        conversation,
        "Plan shoot",
      );
      expect(first.error).toBeUndefined();
      expect(first.created).toEqual([surfaceId]);
      expect(first.surfaces[0]?.rejected).toEqual([]);
      const result = await run([invalid], conversation, name);
      expect(result.error).toBeUndefined();
      expect(result.calls).toHaveLength(1);
      const outcome = JSON.parse(result.calls[0]!.result);
      expect(typeof outcome.applied).toBe("number");
      expect(Array.isArray(outcome.rejected)).toBe(true);
    });
  });
}
