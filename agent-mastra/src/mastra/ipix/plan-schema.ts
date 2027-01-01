import { z } from "zod";
import {
  ChannelSchema,
  EstimateShootBudgetOutputSchema,
  GenerateShotListDraftOutputSchema,
  PlanDeliverablesOutputSchema,
  RecommendShootTypeOutputSchema,
  ShootTypeSchema,
} from "./planning.ts";
import {
  AssumptionSchema,
  MAX_CHANNELS_INPUT,
  MAX_MODEL_COUNT,
  MAX_PLAN_ASSUMPTIONS,
  MAX_PLAN_MISSING_INPUTS,
  MAX_PLAN_WARNINGS,
  MAX_PRODUCT_COUNT,
  MAX_RESULT_TEXT_LENGTH,
  MAX_RISKS,
  MAX_SHORT_TEXT_LENGTH,
  MAX_SHOT_COUNT,
  MAX_TEXT_LENGTH,
} from "./planning-types.ts";
import { MAX_PRODUCT_REFS, ProductRefSchema } from "./product-ref.ts";

/**
 * IPI-1081 · PLAN-001 — the canonical ShootPlan contract.
 *
 * Design: embed each IPI-1049 · TOOL-001 tool's *full* output object as-is
 * (zero remapping — every tool already carries its own status/assumptions/
 * warnings/missingInputs). For the handful of sections none of the four
 * tools compute (objective, media type, location, lighting, set/background,
 * talent, crew, studio, equipment, schedule, campaign context), use one
 * small `PlanField<T>` wrapper so "confirmed | assumed | needs_input" is a
 * real typed distinction everywhere, not just prose — per this task's
 * explicit requirement that unknown production facts can never silently
 * become confirmed facts.
 */
export const PlanFieldStatusSchema = z.enum([
  "confirmed",
  "assumed",
  "needs_input",
]);
export type PlanFieldStatus = z.infer<typeof PlanFieldStatusSchema>;

function planField<T extends z.ZodTypeAny>(valueSchema: T) {
  return z.discriminatedUnion("status", [
    z
      .object({
        status: z.literal("confirmed"),
        value: valueSchema,
        source: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
      })
      .strict(),
    z
      .object({
        status: z.literal("assumed"),
        value: valueSchema,
        source: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
      })
      .strict(),
    z.object({ status: z.literal("needs_input") }).strict(),
  ]);
}
export type PlanField<T> =
  | { status: "confirmed"; value: T; source: string }
  | { status: "assumed"; value: T; source: string }
  | { status: "needs_input" };

export function confirmedField<T>(value: T, source = "operator"): PlanField<T> {
  return { status: "confirmed", value, source };
}
export function assumedField<T>(value: T, source: string): PlanField<T> {
  return { status: "assumed", value, source };
}
export function needsInputField<T>(): PlanField<T> {
  return { status: "needs_input" };
}

// PostgreSQL date columns need real calendar dates, not free-form labels.
export const ScheduleDateSchema = z.iso
  .date()
  .refine((date) => !date.startsWith("0000-"), {
    message: "Schedule year must be positive",
  });

const ScheduleSchema = z.object({
  startDate: ScheduleDateSchema.optional(),
  endDate: ScheduleDateSchema.optional(),
  notes: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
});

// A *confirmed* schedule specifically must carry both dates — notes alone
// (or one date) is a real partial input, not a confirmed schedule. This is
// enforced here, at the schema itself, as a second, independent layer on
// top of compose-shoot-plan.ts's own call-site check (which already never
// constructs a confirmed schedule without both dates) — so the invariant
// holds even if a schedule is ever constructed a different way in future.
const ConfirmedScheduleSchema = ScheduleSchema.refine(
  (schedule) =>
    schedule.startDate !== undefined &&
    schedule.endDate !== undefined &&
    schedule.startDate <= schedule.endDate,
  { message: "A confirmed schedule requires ordered startDate and endDate" },
);

// Required production fields. `brief` and `campaignContext` are optional.
export const REQUIRED_PRODUCTION_FIELDS = [
  "shootName",
  "objective",
  "mediaType",
  "location",
  "lighting",
  "setBackground",
  "talent",
  "crew",
  "studio",
  "equipment",
  "schedule",
] as const;

const planTextSchema = z.string().trim().min(1).max(MAX_TEXT_LENGTH);
const resultTextSchema = z.string().trim().min(1).max(MAX_RESULT_TEXT_LENGTH);

export const ShootPlanSchema = z
  .object({
    // Verified, always-known inputs to the plan (required to call
    // composeShootPlan at all — never a fabrication risk).
    channels: z.array(ChannelSchema).min(1).max(MAX_CHANNELS_INPUT),
    // Older persisted Planner history predates PRODUCTS-001. Normalize that
    // legacy absence to [] so adding ProductRef never invalidates saved plans.
    productRefs: z.array(ProductRefSchema).max(MAX_PRODUCT_REFS).default([]),

    // Sections owned by IPI-1049 · TOOL-001 — embedded whole, unmodified.
    shootTypeResult: RecommendShootTypeOutputSchema,
    deliverablesResult: PlanDeliverablesOutputSchema,
    // null only when there was no trusted reference / no deliverable to build
    // shots from yet — an explicit reference gap, never a fabricated shot list.
    shotListResult: GenerateShotListDraftOutputSchema.nullable(),
    budgetResult: EstimateShootBudgetOutputSchema,
    budgetCeiling: z.number().finite().positive().optional(),

    // Sections no TOOL-001 tool computes. Each is confirmed only when the
    // operator's own request explicitly supplied it (via composeShootPlan's
    // input schema) — model suggestions remain assumptions.
    shootName: planField(planTextSchema).default({ status: "needs_input" }),
    brief: planField(planTextSchema).default({ status: "needs_input" }),
    objective: planField(planTextSchema),
    mediaType: planField(z.enum(["photo", "video", "both"])),
    location: planField(planTextSchema),
    lighting: planField(planTextSchema),
    setBackground: planField(planTextSchema),
    talent: planField(planTextSchema),
    productCount: planField(
      z.number().int().min(1).max(MAX_PRODUCT_COUNT),
    ).optional(),
    modelCount: planField(
      z.number().int().min(0).max(MAX_MODEL_COUNT),
    ).optional(),
    crew: planField(planTextSchema),
    studio: planField(planTextSchema),
    equipment: planField(planTextSchema),
    schedule: planField(ConfirmedScheduleSchema),
    campaignContext: planField(planTextSchema),

    // Roll-ups across every section above — one place to check "is this plan
    // actually complete", instead of a caller re-deriving it from five sources.
    risks: z.array(planTextSchema).max(MAX_RISKS),
    assumptions: z.array(AssumptionSchema).max(MAX_PLAN_ASSUMPTIONS),
    missingInputs: z.array(resultTextSchema).max(MAX_PLAN_MISSING_INPUTS),
    warnings: z.array(resultTextSchema).max(MAX_PLAN_WARNINGS),
    referencesUsed: z
      .array(
        z
          .object({
            id: z.string().min(1).max(MAX_SHORT_TEXT_LENGTH),
            angle: z.string().max(MAX_SHORT_TEXT_LENGTH),
          })
          .strict(),
      )
      .max(MAX_SHOT_COUNT),
    status: z.enum(["complete", "needs_input"]),
  })
  .overwrite((plan) => {
    // Legacy history did not contain a name. Never upgrade a proposed or
    // absent name to a confirmed value or a save-ready plan.
    if (plan.shootName.status === "confirmed") return plan;
    return {
      ...plan,
      status: "needs_input",
      missingInputs: plan.missingInputs.includes("shootName")
        ? plan.missingInputs
        : [...plan.missingInputs, "shootName"],
    };
  })
  .superRefine((plan, ctx) => {
    if (plan.status === "complete") {
      for (const gap of completionGaps(plan)) {
        ctx.addIssue({
          code: "custom",
          path: gap.path,
          message: gap.message,
        });
      }
    }

    const shots = plan.shotListResult?.shots ?? [];
    if (
      shots.length !== plan.referencesUsed.length ||
      shots.some(
        (shot, i) =>
          shot.referenceId !== plan.referencesUsed.at(i)?.id ||
          shot.angle !== plan.referencesUsed.at(i)?.angle,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["referencesUsed"],
        message: "Sources must match the proposed shots",
      });
    }

    for (const [index, shot] of shots.entries()) {
      if (!z.guid().safeParse(shot.referenceId).success) {
        ctx.addIssue({
          code: "custom",
          path: ["shotListResult", "shots", index, "referenceId"],
          message: "Reference ID must be a UUID",
        });
      }
    }
    for (const [index, reference] of plan.referencesUsed.entries()) {
      if (!z.guid().safeParse(reference.id).success) {
        ctx.addIssue({
          code: "custom",
          path: ["referencesUsed", index, "id"],
          message: "Reference ID must be a UUID",
        });
      }
    }

    // Match the existing save_approved_shoot SQL contract without writing.
    if (
      plan.shootTypeResult.shootType !== undefined &&
      !ShootTypeSchema.safeParse(plan.shootTypeResult.shootType).success
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["shootTypeResult", "shootType"],
        message: "Unrecognized shoot type",
      });
    }
    for (const [
      index,
      deliverable,
    ] of plan.deliverablesResult.deliverables.entries()) {
      if (!ChannelSchema.safeParse(deliverable.channel).success) {
        ctx.addIssue({
          code: "custom",
          path: ["deliverablesResult", "deliverables", index, "channel"],
          message: "Unrecognized deliverable channel",
        });
      }
    }
    const availableLinks = new Set(
      plan.deliverablesResult.deliverables.map((_, index) => `d-${index}`),
    );
    for (const [index, shot] of shots.entries()) {
      if (
        shot.deliverableIds.length === 0 ||
        shot.deliverableIds.some((id) => !availableLinks.has(id))
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["shotListResult", "shots", index, "deliverableIds"],
          message: "Shot must link to an existing deliverable",
        });
      }
    }
  });
export type ShootPlan = z.infer<typeof ShootPlanSchema>;

export type CompletionGap = {
  path: (string | number)[];
  message: string;
};

/**
 * One completion rule shared by composition and canonical parsing.
 * A plan is complete only when every required production field is confirmed
 * (model assumptions never count), every planning tool resolved successfully,
 * the shot list is sourced, the budget exists and is within any ceiling, and
 * no missing inputs remain. `brief` and `campaignContext` stay optional.
 */
export function completionGaps(
  plan: Omit<ShootPlan, "status">,
): CompletionGap[] {
  const gaps: CompletionGap[] = [];
  if (plan.missingInputs.length > 0) {
    gaps.push({
      path: ["missingInputs"],
      message: "Complete plan requires no missing inputs",
    });
  }
  for (const field of REQUIRED_PRODUCTION_FIELDS) {
    if (plan[field].status !== "confirmed") {
      gaps.push({
        path: [field, "status"],
        message: `Complete plan requires ${field} to be confirmed`,
      });
    }
  }
  if (
    plan.shootTypeResult.status !== "ok" ||
    plan.shootTypeResult.missingInputs.length > 0
  ) {
    gaps.push({
      path: ["shootTypeResult", "status"],
      message: "Complete plan requires a resolved shoot type",
    });
  }
  if (
    plan.deliverablesResult.status !== "ok" ||
    plan.deliverablesResult.missingInputs.length > 0
  ) {
    gaps.push({
      path: ["deliverablesResult", "status"],
      message: "Complete plan requires resolved deliverables",
    });
  }
  if (
    plan.shotListResult === null ||
    plan.shotListResult.status !== "ok" ||
    plan.shotListResult.missingInputs.length > 0 ||
    plan.shotListResult.shots.length === 0
  ) {
    gaps.push({
      path: ["shotListResult"],
      message: "Complete plan requires a sourced shot list",
    });
  }
  if (
    plan.budgetResult.status !== "ok" ||
    plan.budgetResult.missingInputs.length > 0 ||
    plan.budgetResult.total === undefined ||
    (plan.budgetResult.expenses !== undefined &&
      plan.budgetResult.expensesSource !== "operator")
  ) {
    gaps.push({
      path: ["budgetResult", "status"],
      message: "Complete plan requires a complete budget estimate",
    });
  }
  if (
    plan.budgetCeiling !== undefined &&
    (plan.budgetResult.total === undefined ||
      plan.budgetResult.total > plan.budgetCeiling)
  ) {
    gaps.push({
      path: ["budgetResult", "total"],
      message: `A complete plan requires an estimate within the ceiling of ${plan.budgetCeiling} ${plan.budgetResult.currency ?? "USD"}`,
    });
  }
  return gaps;
}
