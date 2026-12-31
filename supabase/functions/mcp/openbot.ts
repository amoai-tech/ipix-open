import { createHmac } from "node:crypto";
import type { McpServer } from "npm:@modelcontextprotocol/server@2.6.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";
import { z } from "zod";

import { costSummary } from "../../../agent-mastra/src/mastra/ipix/cost-summary.ts";
import { PlanRequestSchema, planFor } from "./draft.ts";
import { failed } from "./tool.ts";

export type OpenBotSettings = {
  app: string;
  approvalsUrl: string;
  approvalsKey: string;
  signingKey: string;
};

const PRODUCTION = {
  location: true,
  lighting: true,
  setBackground: true,
  modelType: true,
  talent: true,
  crew: true,
  crewCount: true,
  studio: true,
  studioType: true,
  equipment: true,
} as const;
const SCHEDULE = {
  shootDays: true,
  scheduleStartDate: true,
  scheduleEndDate: true,
  scheduleNotes: true,
} as const;
const MONEY = { currency: true, budgetCeiling: true, rates: true } as const;

// What the card shows. In groups, because OpenBot v1.4.5 drops every field after the twentieth from it.
// Money is written as people read it, and the total is there to be allowed too.
const SaveRequestSchema = PlanRequestSchema.omit({
  ...PRODUCTION,
  ...SCHEDULE,
  ...MONEY,
  expenses: true,
}).extend({
  production: PlanRequestSchema.pick(PRODUCTION).optional(),
  schedule: PlanRequestSchema.pick(SCHEDULE).optional(),
  budget: PlanRequestSchema.pick(MONEY).extend({
    expenses: z
      .array(
        z.strictObject({
          label: z.string().trim().min(1).max(120),
          amount: z
            .number()
            .min(0)
            .max(1_000_000)
            .multipleOf(0.01)
            .describe("In whole currency units, not cents: 480 means 480.00"),
        }),
      )
      .min(1)
      .max(20)
      .optional(),
    total: z
      .number()
      .min(0)
      .describe("The draft's total in whole currency units, not cents"),
  }),
});

/** A draft as save_shoot_plan takes it, so the card shows that draft and not a model's retyping. */
export function saveArguments(
  request: z.infer<typeof PlanRequestSchema>,
  total: number,
) {
  const { expenses, ...flat } = request;
  const group = (keys: object) => {
    const kept = Object.entries(flat).filter(
      ([key, value]) => key in keys && value !== undefined,
    );
    return kept.length ? Object.fromEntries(kept) : undefined;
  };
  return SaveRequestSchema.parse({
    ...Object.fromEntries(
      Object.entries(flat).filter(
        ([key]) => !(key in PRODUCTION || key in SCHEDULE || key in MONEY),
      ),
    ),
    production: group(PRODUCTION),
    schedule: group(SCHEDULE),
    budget: {
      ...group(MONEY),
      expenses: expenses?.map(({ label, amountMinor }) => ({
        label,
        amount: amountMinor / 100,
      })),
      total,
    },
  });
}

const ApprovalsSchema = z.object({
  approvals: z.array(
    z.object({ id: z.string().min(1), args: z.unknown(), usedAt: z.string() }),
  ),
});

/**
 * The approval OpenBot is carrying out at this moment for this person, this tool and exactly these
 * values. OpenBot marks it in its own database before it calls here, so none means nobody allowed it.
 */
async function approvalFor(
  settings: OpenBotSettings,
  person: { id: string; googleId: string | null },
  tool: string,
  request: z.infer<typeof SaveRequestSchema>,
) {
  const response = await fetch(settings.approvalsUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-ipix-approvals-key": settings.approvalsKey,
    },
    body: JSON.stringify({
      userId: person.id,
      googleId: person.googleId,
      tool,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { approvals } = ApprovalsSchema.parse(await response.json());
  // Both sides go through the tool's own schema, which writes the keys in one order.
  const asked = JSON.stringify(request);
  return approvals.find(({ args }) => {
    const allowed = SaveRequestSchema.safeParse(args);
    return allowed.success && JSON.stringify(allowed.data) === asked;
  });
}

/** OpenBot cuts what it shows on a card at these sizes, and nobody can allow what they were not shown. */
function fitsCard(value: unknown, depth = 0): boolean {
  if (typeof value === "string") return value.length <= 2_000;
  if (typeof value !== "object" || value === null) return true;
  const parts = Object.values(value);
  return (
    depth < 4 &&
    parts.length <= 20 &&
    parts.every((part) => fitsCard(part, depth + 1))
  );
}

const REFUSED: Record<string, string> = {
  FORBIDDEN:
    "Not saved: only an owner or editor of the brand's company can save a shoot.",
};
const NO_APPROVAL =
  "Not saved: OpenBot has no approval from this person for exactly these values. It needs Allow once on OpenBot's card.";

/** Saves a shoot the person has just allowed on OpenBot's own card. */
export function registerSaveTool(
  server: McpServer,
  supabase: SupabaseClient,
  person: { id: string; googleId: string | null },
  settings: OpenBotSettings,
): void {
  const tool = `${settings.app}/save_shoot_plan`;
  server.registerTool(
    "save_shoot_plan",
    {
      description:
        "Save a photoshoot plan the person has agreed to in this conversation. Call it only when they ask to save or approve the plan, with exactly the values in save from the latest draft_shoot_plan answer, and never send them to another page for it. OpenBot shows them these values and asks for Allow once; do not ask for approval yourself as well. If they deny it, nothing is saved. To change a plan, draft it again first. Nothing is booked or paid.",
      inputSchema: SaveRequestSchema,
      annotations: {
        readOnlyHint: false,
        // OpenBot asks before an action marked this way, also when nobody set Always ask on it.
        destructiveHint: true,
        openWorldHint: false,
      },
    },
    async (request) => {
      if (!fitsCard(request)) {
        return failed(
          "Not saved: this plan is too long for OpenBot's card to show in full. Use at most 20 items in a list and shorter text.",
        );
      }
      let approval: Awaited<ReturnType<typeof approvalFor>>;
      try {
        approval = await approvalFor(settings, person, tool, request);
      } catch (error) {
        console.error(
          "Checking OpenBot's approval failed",
          (error as Error).message,
        );
        return failed(
          "Not saved: iPix could not check the approval. Try again later.",
        );
      }
      if (!approval) return failed(NO_APPROVAL);
      const { production, schedule, budget, ...rest } = request;
      const { total, expenses, ...money } = budget;
      // "operator": the person allowed exactly these values on the card. Without that, nothing is saved.
      const planned = await planFor(
        supabase,
        person.id,
        {
          ...rest,
          ...production,
          ...schedule,
          ...money,
          ...(expenses && {
            expenses: expenses.map(({ label, amount }) => ({
              label,
              amountMinor: Math.round(amount * 100),
            })),
          }),
        },
        "operator",
      );
      if ("refusal" in planned) return planned.refusal;
      const { brandId, input, brandDna, plan } = planned;
      if (plan.status !== "complete") {
        return failed(
          `Not saved. Still needed: ${plan.missingInputs.join("; ")}`,
        );
      }
      if (plan.budgetResult.total !== total) {
        return failed(
          `Not saved: the total the person was shown (${total}) is not this plan's total (${plan.budgetResult.total ?? "none"}). Draft it again and use that total.`,
        );
      }
      const payload = JSON.stringify({
        actorId: person.id,
        tool,
        approval: { id: approval.id, usedAt: approval.usedAt },
        brandId,
        request: input,
        plan: { ...plan, request: input, brandDna },
      });
      const signature = createHmac("sha256", settings.signingKey)
        .update(payload)
        .digest("hex");
      const { data, error } = await supabase.rpc(
        "save_openbot_approved_shoot",
        { p_payload: payload, p_signature: signature },
      );
      if (error) {
        console.error("save_shoot_plan failed", error.code);
        return failed(
          "iPix could not confirm whether this was saved. Ask the person to check before trying again.",
        );
      }
      if (!data.ok) {
        return failed(REFUSED[data.code] ?? `Not saved (${data.code}).`);
      }
      const result = {
        saved: true,
        shootId: data.shootId as string,
        brand: request.brand,
        shootName: input.shootName,
        costs: costSummary(plan.budgetResult, input.budgetCeiling),
      };
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
        structuredContent: result,
      };
    },
  );
}
