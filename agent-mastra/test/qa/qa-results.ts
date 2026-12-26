import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import type { z } from "zod";
import { ShootPlanSchema } from "../../src/mastra/ipix/plan-schema";

type Plan = z.infer<typeof ShootPlanSchema>;
type Event = {
  type: string;
  toolCallId?: string;
  toolCallName?: string;
  content?: unknown;
  delta?: string;
};
type Message = { role: string; tool_call_id?: string; content?: unknown };

function decode(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  return value;
}

export function verifyDraftResult(
  events: Event[],
  requests: Message[][],
): Plan {
  const results = events
    .filter((e) => e.type === "TOOL_CALL_RESULT")
    .flatMap((e) => {
      const raw = decode(e.content);
      const parsed = ShootPlanSchema.safeParse(raw);
      return parsed.success ? [{ e, raw, plan: parsed.data }] : [];
    });
  assert(results.length > 0, "No valid structured draft");
  assert(results.length === 1, "Duplicate valid structured drafts");
  const { e, raw, plan } = results[0];
  const allResults = events.filter(
    (event) => event.type === "TOOL_CALL_RESULT",
  );
  assert(
    allResults.filter((result) => result.toolCallId === e.toolCallId).length ===
      1,
    "Duplicate structured draft results",
  );
  assert(
    e.toolCallId &&
      events.some(
        (start) =>
          start.type === "TOOL_CALL_START" &&
          start.toolCallId === e.toolCallId &&
          start.toolCallName === "composeShootPlan",
      ),
    "Structured draft tool identity mismatch",
  );
  const matchingByRequest = requests.map((request) =>
    request.filter((m) => m.role === "tool" && m.tool_call_id === e.toolCallId),
  );
  const matching = matchingByRequest.flat();
  assert(matching.length > 0, "Structured draft continuation missing");
  assert(
    matchingByRequest.every((request) => request.length <= 1),
    "Duplicate structured draft continuations",
  );
  assert(
    matching.every((m) => isDeepStrictEqual(decode(m.content), raw)),
    "Structured draft mismatch",
  );
  return plan;
}

export function verifyMissingDraft(plan: Plan, final: string): void {
  assert(
    plan.status === "needs_input" &&
      plan.budgetResult.total === undefined &&
      plan.productRefs.length === 0 &&
      plan.referencesUsed.length === 0,
    "Missing draft contains invented values",
  );
  assert(
    isDeepStrictEqual(
      decode(final.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, "$1")),
      {
        status: plan.status,
        budgetTotal: null,
        productRefs: [],
      },
    ),
    "Final draft summary mismatch",
  );
}

export function finalDraftText(events: Event[]): string {
  const lastResult = events.findLastIndex(
    (event) => event.type === "TOOL_CALL_RESULT",
  );
  assert(lastResult >= 0, "Structured draft continuation missing");
  return events
    .slice(lastResult + 1)
    .filter((event) => event.type === "TEXT_MESSAGE_CONTENT")
    .map((event) => event.delta ?? "")
    .join("");
}
