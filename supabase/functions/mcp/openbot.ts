import { createHmac } from "node:crypto";
import type { McpServer } from "npm:@modelcontextprotocol/server@2.6.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";
import { z } from "zod";

import { costSummary } from "../../../agent-mastra/src/mastra/ipix/cost-summary.ts";
import {
  fromFieldValues,
  PLAN_FIELDS,
  type PlanFieldName,
  type PlanFieldValues,
  toFieldValues,
} from "../../../agent-mastra/src/mastra/ipix/plan-fields.ts";
import { PlanRequestSchema, planFor, type WorkedOutPlan } from "./draft.ts";
import { failed } from "./tool.ts";

export type OpenBotSettings = {
  app: string;
  approvalsUrl: string;
  approvalsKey: string;
  signingKey: string;
};

const SECTIONS = {
  shoot: [
    "shootName",
    "objective",
    "brief",
    "channels",
    "shootType",
    "mediaType",
    "imageCount",
    "videoCount",
    "productCount",
    "modelCount",
    "productCategory",
    "productNames",
    "modelType",
    "styleKeywords",
    "campaignContext",
    "risks",
  ],
  production: [
    "scheduleStartDate",
    "scheduleEndDate",
    "shootDays",
    "location",
    "lighting",
    "setBackground",
    "studio",
    "studioType",
    "talent",
    "crew",
    "crewCount",
    "equipment",
    "scheduleNotes",
  ],
  costs: [
    "currency",
    "budgetCeiling",
    "expenses",
    "crewDayRate",
    "studioDayRate",
    "equipmentDayRate",
    "postPerAsset",
  ],
} satisfies Record<string, PlanFieldName[]>;
type Section = keyof typeof SECTIONS;
const sections = Object.keys(SECTIONS) as Section[];

// Text, one "Label: value" a line, because it is what OpenBot v1.4.5 shows whole: its card drops every
// field after the twentieth, the names inside a group, and what comes after 2,000 characters.
const lines = z.string().min(1).max(2_000);
const SaveRequestSchema = z.strictObject({
  brand: PlanRequestSchema.shape.brand,
  shoot: lines,
  production: lines.optional(),
  costs: lines,
  total: z.string().max(100),
});
type SaveRequest = z.infer<typeof SaveRequestSchema>;

function textOf(values: PlanFieldValues) {
  return Object.fromEntries(
    sections.flatMap((section) => {
      const text = SECTIONS[section].flatMap(
        (name) =>
          values[name]
            ?.split("\n")
            .map((line) => `${PLAN_FIELDS[name].label}: ${line}`) ?? [],
      );
      return text.length ? [[section, text.join("\n")]] : [];
    }),
  );
}

// Characters that draw as a new line, turn text around or show nothing, so a card could mislead.
const HIDDEN =
  /[^\P{Cc}\n]|[\p{Zl}\p{Zp}\p{Bidi_Control}\u{200B}\u{2060}\u{FEFF}]/u;

/** The amounts nobody gave, for the Bot: a save would write them, and the card cannot show them. */
function unstatedAmounts(plan: WorkedOutPlan) {
  const usual = plan.deliverablesResult.deliverables.filter((d) => d.assumed);
  return usual.length
    ? `This plan cannot be saved from the chat yet: nobody said how many of these they want: ${usual
        .map((d) => `${d.channel} ${d.format}`)
        .join(
          ", ",
        )}. Ask the person for the number of images and videos, or leave that channel out, then draft it again.`
    : undefined;
}

/** The values in the text, or nothing when it says anything they would not say back word for word. */
function valuesOf(request: SaveRequest) {
  if (sections.some((section) => HIDDEN.test(request[section] ?? "")))
    return undefined;
  const values: PlanFieldValues = {};
  for (const section of sections) {
    for (const line of request[section]?.split("\n") ?? []) {
      const name = SECTIONS[section].find((each) =>
        line.startsWith(`${PLAN_FIELDS[each].label}: `),
      );
      if (!name) return undefined;
      const value = line.slice(PLAN_FIELDS[name].label.length + 2);
      const before = values[name];
      values[name] = before === undefined ? value : `${before}\n${value}`;
    }
  }
  const read = fromFieldValues(values);
  const again = textOf(toFieldValues(read.request));
  return read.problems.length === 0 &&
    sections.every((section) => again[section] === request[section])
    ? PlanRequestSchema.safeParse({ ...read.request, brand: request.brand })
        .data
    : undefined;
}

/** A draft as save_shoot_plan takes it, or why not, for the Bot, when a card could not show all of it. */
export function saveArguments(
  request: z.infer<typeof PlanRequestSchema>,
  total: string,
  plan: WorkedOutPlan,
): SaveRequest | string {
  const unstated = unstatedAmounts(plan);
  if (unstated) return unstated;
  const values = toFieldValues(request);
  const { data, error } = SaveRequestSchema.safeParse({
    brand: request.brand,
    ...textOf(values),
    total,
  });
  if (error) {
    const long = [...new Set(error.issues.map(({ path }) => path[0]))];
    return `This plan cannot be saved from the chat yet: OpenBot's card shows at most 2,000 characters of each part, and this is too long: ${long.join(", ")}. Tell the person, agree what to shorten, then draft it again.`;
  }
  const read = valuesOf(data);
  return read && JSON.stringify(toFieldValues(read)) === JSON.stringify(values)
    ? data
    : "This plan cannot be saved from the chat yet: OpenBot's card could not show every value word for word. Tell the person, and draft it again with plain text: no blank lines or extra spaces.";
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

const REFUSED: Record<string, string> = {
  FORBIDDEN:
    "Not saved: only an owner or editor of the brand's company can save a shoot.",
};
const UNREADABLE =
  "Not saved: these values are not as draft_shoot_plan wrote them. Draft the plan again and pass on its save unchanged.";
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
      const values = valuesOf(request);
      if (!values) return failed(UNREADABLE);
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
      // "operator": the person allowed exactly these values on the card. Without that, nothing is saved.
      const planned = await planFor(supabase, person.id, values, "operator");
      if ("refusal" in planned) return planned.refusal;
      const { brandId, input, brandDna, plan } = planned;
      if (plan.status !== "complete") {
        return failed(
          `Not saved. Still needed: ${plan.missingInputs.join("; ")}`,
        );
      }
      const unstated = unstatedAmounts(plan);
      if (unstated) return failed(unstated);
      const costs = costSummary(plan.budgetResult, input.budgetCeiling);
      if (costs?.total !== request.total) {
        return failed(
          `Not saved: the total the person was shown (${request.total}) is not this plan's total (${costs?.total ?? "none"}). Draft it again and use that total.`,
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
        costs,
        ...(data.replayed && {
          note: "This same plan was saved less than ten minutes ago, so this is that shoot and no second one was made. Tell the person.",
        }),
      };
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
        structuredContent: result,
      };
    },
  );
}
