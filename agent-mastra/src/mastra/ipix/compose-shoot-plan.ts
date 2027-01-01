import { z } from "zod";
import { MODEL_TYPES, PRODUCT_CATEGORIES } from "./plan-fields.ts";
import {
  assumedField,
  completionGaps,
  confirmedField,
  needsInputField,
  REQUIRED_PRODUCTION_FIELDS,
  ScheduleDateSchema,
  type ShootPlan,
  ShootPlanSchema,
} from "./plan-schema.ts";
import {
  AssetCountSchema,
  BudgetExpensesSchema,
  ChannelSchema,
  createPlanDeliverables,
  estimateShootBudget,
  type GenerateShotListDraftOutput,
  generateShotListDraft,
  type LoadChannelSpecs,
  RatesSchema,
  recommendShootType,
  ShootTypeSchema,
  TrustedReferenceShotTypeSchema,
} from "./planning.ts";
import {
  CurrencySchema,
  MAX_CHANNELS_INPUT,
  MAX_CREW_COUNT,
  MAX_MODEL_COUNT,
  MAX_PRODUCT_COUNT,
  MAX_PRODUCT_NAMES,
  MAX_RISKS,
  MAX_SHOOT_DAYS,
  MAX_TAG_LENGTH,
  MAX_TAGS,
  MAX_TEXT_LENGTH,
  MAX_TRUSTED_REFERENCES,
} from "./planning-types.ts";
import { MAX_PRODUCT_REFS, ProductRefSchema } from "./product-ref.ts";
import type {
  SelectedDeliverable,
  TrustedReferenceShotType,
} from "./shot-list-from-references.ts";

/**
 * Deterministic, draft-only planning core. Each invocation receives its
 * reference readers explicitly. The future trusted server boundary must
 * authenticate the actor and authorize those readers before calling this
 * function; neither model inputs nor these reader types establish identity.
 * No persistence, model call, approval, booking or external action here.
 */
const ComposeShootPlanInputSchema = z
  .object({
    channels: z.array(ChannelSchema).min(1).max(MAX_CHANNELS_INPUT),
    objective: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    shootName: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    brief: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    productCategory: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    brandDnaSummary: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    styleKeywords: z
      .array(z.string().trim().min(1).max(MAX_TAG_LENGTH))
      .max(MAX_TAGS)
      .optional(),
    // Talent/model class used only to rank trusted references by compatibility
    // (e.g. "human", "product", "flat"). Deliberately separate from `talent`
    // below, which is free-text production detail, not a comparable class.
    modelType: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    productNames: z
      .array(z.string().trim().min(1).max(MAX_TEXT_LENGTH))
      .max(MAX_PRODUCT_NAMES)
      .optional(),
    productRefs: z.array(ProductRefSchema).max(MAX_PRODUCT_REFS).optional(),
    shootType: ShootTypeSchema.optional(),
    mediaType: z.enum(["photo", "video", "both"]).optional(),
    imageCount: AssetCountSchema.optional().describe(
      "Finished images wanted in total, across all channels",
    ),
    videoCount: AssetCountSchema.optional().describe(
      "Finished videos wanted in total, across all channels",
    ),
    productCount: z
      .number()
      .int()
      .min(1)
      .max(MAX_PRODUCT_COUNT)
      .optional()
      .describe("How many different products or looks are photographed"),
    modelCount: z
      .number()
      .int()
      .min(0)
      .max(MAX_MODEL_COUNT)
      .optional()
      .describe("How many models appear: 0 for products alone"),
    crewCount: z.number().int().min(1).max(MAX_CREW_COUNT).optional(),
    studioType: z.enum(["rental", "owned", "location", "outdoor"]).optional(),
    shootDays: z.number().int().min(1).max(MAX_SHOOT_DAYS).optional(),
    currency: CurrencySchema.optional(),
    rates: RatesSchema.optional(),
    expenses: BudgetExpensesSchema.optional(),
    budgetCeiling: z.number().finite().positive().optional(),
    location: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    lighting: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    setBackground: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    talent: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    crew: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    studio: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    equipment: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    scheduleStartDate: ScheduleDateSchema.optional(),
    scheduleEndDate: ScheduleDateSchema.optional(),
    scheduleNotes: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    campaignContext: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
    risks: z
      .array(z.string().trim().min(1).max(MAX_TEXT_LENGTH))
      .max(MAX_RISKS)
      .optional(),
  })
  .refine(
    (input) =>
      input.budgetCeiling === undefined || input.currency !== undefined,
    {
      path: ["currency"],
      message: "A budget ceiling needs its currency, such as 4000 USD.",
    },
  )
  .refine(
    ({ scheduleStartDate, scheduleEndDate }) =>
      !scheduleStartDate ||
      !scheduleEndDate ||
      scheduleStartDate <= scheduleEndDate,
    {
      path: ["scheduleEndDate"],
      message: "Schedule end date cannot precede start date",
    },
  );
export type ComposeShootPlanInput = z.infer<typeof ComposeShootPlanInputSchema>;
// Exported for tests that check input bounds directly.
export { ComposeShootPlanInputSchema };

/**
 * What an assistant is offered, on the MCP tool and the Planner alike: the same rules, with the
 * units and words it would otherwise guess. A person's own request is not held to these.
 */
export const AssistantPlanInputSchema = ComposeShootPlanInputSchema.safeExtend({
  channels: ComposeShootPlanInputSchema.shape.channels.describe(
    "Where the images or videos will be used. If the person has not said, ask them that one question before drafting: never guess",
  ),
  // The rule that a ceiling needs a currency is not in the listed schema, so it is said on both.
  budgetCeiling: ComposeShootPlanInputSchema.shape.budgetCeiling.describe(
    "The most the person will spend, in whole currency units, not cents: 5000 means 5,000. Always pass currency with it: '4000 USD' is budgetCeiling 4000 and currency USD",
  ),
  currency: ComposeShootPlanInputSchema.shape.currency.describe(
    "Required whenever budgetCeiling or expenses is given. If the person named an amount without a currency, ask which one",
  ),
  productNames: ComposeShootPlanInputSchema.shape.productNames.describe(
    "Names of real products the person or the brand gave. Never placeholders: leave out if unnamed",
  ),
  productCategory: z
    .enum(PRODUCT_CATEGORIES)
    .optional()
    .describe("Kind of product. Swimwear and fashion are clothing"),
  modelType: z
    .enum(MODEL_TYPES)
    .optional()
    .describe("How much of a model is in frame, not how many models"),
});

export type ShootPlanReaders = {
  loadChannelSpecs: LoadChannelSpecs;
  loadTrustedShotReferences: (
    signal?: AbortSignal,
  ) => Promise<TrustedReferenceShotType[]>;
};

// Zero means no priced work yet, not a valid positive budget input.
function positiveCount(count: number | undefined): number | undefined {
  return count !== undefined && count > 0 ? count : undefined;
}

function invalidReferenceMessage(
  issues: readonly {
    path: readonly PropertyKey[];
    message: string;
  }[],
): string {
  return issues
    .map((issue) => {
      const path = issue.path.length
        ? issue.path.map(String).join(".")
        : "reference";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

export async function composeShootPlan(
  rawInput: ComposeShootPlanInput,
  readers: ShootPlanReaders,
  origin: "operator" | "model" = "operator",
  signal?: AbortSignal,
): Promise<ShootPlan> {
  const input = ComposeShootPlanInputSchema.parse(rawInput);
  signal?.throwIfAborted();

  const planDeliverables = createPlanDeliverables(async (channels) => {
    signal?.throwIfAborted();
    const specs = await readers.loadChannelSpecs(channels, signal);
    signal?.throwIfAborted();
    return specs;
  });
  const channels = input.channels;

  const shootTypeResult = await recommendShootType.execute({
    channels,
    brief: input.brief,
    productCategory: input.productCategory,
    brandDnaSummary: input.brandDnaSummary,
  });

  // The operator's explicit shootType is authoritative — it's what
  // deliverables/shots/budget are actually computed against below, so the
  // embedded shootTypeResult must agree instead of silently disagreeing
  // with its own recommendation. Overriding here (rather than skipping the
  // recommend call) keeps the original recommendation visible as a warning.
  // A model-supplied shootType is only a suggestion and never an operator
  // confirmation, so it must not promote the recommendation to `ok`.
  if (origin === "operator" && input.shootType) {
    const recommended = shootTypeResult.shootType;
    shootTypeResult.status = "ok";
    shootTypeResult.shootType = input.shootType;
    shootTypeResult.candidates = [input.shootType];
    shootTypeResult.missingInputs = [];
    delete shootTypeResult.confidence;
    shootTypeResult.rationale = "Shoot type explicitly selected for review.";
    if (recommended && recommended !== input.shootType) {
      shootTypeResult.warnings = [
        ...shootTypeResult.warnings,
        `Requested shootType "${input.shootType}" overrides the recommender's independent suggestion "${recommended}".`,
      ];
    }
  } else if (origin === "model" && input.shootType) {
    shootTypeResult.warnings = [
      ...shootTypeResult.warnings,
      `Model-suggested shootType "${input.shootType}" was not treated as operator confirmation.`,
    ];
  }

  const effectiveShootType =
    shootTypeResult.status === "ok" ? shootTypeResult.shootType : undefined;

  signal?.throwIfAborted();
  const deliverablesResult = await planDeliverables.execute({
    channels,
    imageCount: input.imageCount,
    videoCount: input.videoCount,
    shootType: effectiveShootType as
      | z.infer<typeof ShootTypeSchema>
      | undefined,
    brandDna:
      input.productCategory || input.styleKeywords
        ? {
            productCategory: input.productCategory,
            styleKeywords: input.styleKeywords,
          }
        : undefined,
  });

  if (origin === "operator") {
    deliverablesResult.deliverables = deliverablesResult.deliverables.map(
      (d) =>
        d.source === "model" ? { ...d, source: "operator", assumed: false } : d,
    );
  }

  // Trusted references: read-only, live table. Empty is a real reference
  // gap — surfaced as a missing input below, never invented shots.
  signal?.throwIfAborted();
  const rawReferences = await readers.loadTrustedShotReferences(signal);
  signal?.throwIfAborted();
  if (!Array.isArray(rawReferences)) {
    throw new Error("Trusted reference reader returned an invalid result");
  }
  if (rawReferences.length > MAX_TRUSTED_REFERENCES) {
    throw new Error(
      `Too many trusted references: received ${rawReferences.length}, maximum is ${MAX_TRUSTED_REFERENCES}`,
    );
  }
  const parsedReferences = z
    .array(TrustedReferenceShotTypeSchema)
    .safeParse(rawReferences);
  if (!parsedReferences.success) {
    throw new Error(
      `Invalid trusted references: ${invalidReferenceMessage(parsedReferences.error.issues)}`,
    );
  }
  const references = parsedReferences.data;
  const referenceGapWarnings: string[] = [];
  let shotListResult: GenerateShotListDraftOutput | null = null;

  // A request no channel can meet still gets shots for the rest of it.
  if (deliverablesResult.deliverables.length > 0) {
    if (references.length === 0) {
      referenceGapWarnings.push(
        "No trusted shot references are currently available — the shot list cannot be generated yet.",
      );
    } else {
      const selectedDeliverables: SelectedDeliverable[] =
        deliverablesResult.deliverables.map((d, i) => ({
          id: `d-${i}`,
          channel: d.channel,
          format: d.format,
          quantity: d.quantity,
        }));
      signal?.throwIfAborted();
      shotListResult = await generateShotListDraft.execute({
        selectedDeliverables,
        trustedReferenceShotTypes: references,
        shootType: effectiveShootType,
        brandDnaSummary: input.brandDnaSummary,
        productNames: input.productNames,
        productCategory: input.productCategory,
        modelType: input.modelType,
        styleKeywords: input.styleKeywords,
      });
      signal?.throwIfAborted();
    }
  }

  const estimatedBudget = await estimateShootBudget.execute({
    crewCount: input.crewCount,
    studioType: input.studioType,
    shotCount: positiveCount(shotListResult?.totalShots),
    totalAssets: positiveCount(deliverablesResult.totalAssets),
    shootDays: input.shootDays,
    scheduledDays:
      input.scheduleStartDate && input.scheduleEndDate
        ? (Date.parse(input.scheduleEndDate) -
            Date.parse(input.scheduleStartDate)) /
            86_400_000 +
          1
        : undefined,
    currency: input.currency,
    // Model rates are forwarded with expenses only to reject mixed modes.
    // Otherwise only operator rates are accepted.
    rates: origin === "operator" || input.expenses ? input.rates : undefined,
    expenses: input.expenses,
  });

  const budgetResult =
    origin === "operator" && estimatedBudget.expenses
      ? {
          ...estimatedBudget,
          expensesSource: "operator" as const,
          assumptions: estimatedBudget.assumptions.filter(
            (assumption) => assumption.key !== "expenses",
          ),
        }
      : estimatedBudget;

  function provided<T>(value: T) {
    return origin === "model"
      ? assumedField(value, "model")
      : confirmedField(value);
  }
  const shootName = input.shootName
    ? provided(input.shootName)
    : needsInputField<string>();
  const brief = input.brief ? provided(input.brief) : needsInputField<string>();
  const objective = input.objective
    ? provided(input.objective)
    : needsInputField<string>();
  const mediaType = input.mediaType
    ? provided(input.mediaType)
    : needsInputField<"photo" | "video" | "both">();
  const location = input.location
    ? provided(input.location)
    : needsInputField<string>();
  const lighting = input.lighting
    ? provided(input.lighting)
    : needsInputField<string>();
  const setBackground = input.setBackground
    ? provided(input.setBackground)
    : needsInputField<string>();
  const talent = input.talent
    ? provided(input.talent)
    : needsInputField<string>();
  const crew = input.crew ? provided(input.crew) : needsInputField<string>();
  const studio = input.studio
    ? provided(input.studio)
    : needsInputField<string>();
  const equipment = input.equipment
    ? provided(input.equipment)
    : needsInputField<string>();
  // A schedule is only "confirmed" once both dates are known — notes alone
  // (or a single date) is a real partial input, but reporting it as
  // confirmed would let the overall plan claim "complete" while the
  // schedule is actually still missing a required date.
  const schedule =
    input.scheduleStartDate && input.scheduleEndDate
      ? provided({
          startDate: input.scheduleStartDate,
          endDate: input.scheduleEndDate,
          notes: input.scheduleNotes,
        })
      : needsInputField<{
          startDate?: string;
          endDate?: string;
          notes?: string;
        }>();
  const campaignContext = input.campaignContext
    ? provided(input.campaignContext)
    : needsInputField<string>();

  const productionFields = {
    shootName,
    objective,
    mediaType,
    location,
    lighting,
    setBackground,
    talent,
    crew,
    studio,
    equipment,
    schedule,
  };
  const localMissingInputs = REQUIRED_PRODUCTION_FIELDS.filter(
    (field) => productionFields[field].status !== "confirmed",
  );
  // Brief and campaign context are optional; absence is not a required gap.
  // Both remain typed PlanFields rather than invented confirmed facts.

  const missingInputs = [
    ...shootTypeResult.missingInputs,
    ...deliverablesResult.missingInputs,
    ...(shotListResult?.missingInputs ?? []),
    ...referenceGapWarnings,
    ...budgetResult.missingInputs,
    ...(budgetResult.expenses && origin === "model"
      ? ["Review proposed itemized expenses with the operator"]
      : []),
    ...localMissingInputs,
  ];
  if (
    input.budgetCeiling !== undefined &&
    budgetResult.total !== undefined &&
    budgetResult.total > input.budgetCeiling
  ) {
    missingInputs.push(
      `Revise estimate above ceiling of ${input.budgetCeiling} ${input.currency ?? "USD"}`,
    );
  }
  const warnings = [
    ...shootTypeResult.warnings,
    ...deliverablesResult.warnings,
    ...(shotListResult?.warnings ?? []),
    ...budgetResult.warnings,
  ];
  const assumptions = [
    ...shootTypeResult.assumptions,
    ...deliverablesResult.assumptions,
    ...(shotListResult?.assumptions ?? []),
    ...budgetResult.assumptions,
  ];

  const draft: Omit<ShootPlan, "status"> = {
    channels,
    productRefs: input.productRefs ?? [],
    shootTypeResult,
    deliverablesResult,
    shotListResult,
    budgetResult,
    budgetCeiling: input.budgetCeiling,
    shootName,
    brief,
    objective,
    mediaType,
    location,
    lighting,
    setBackground,
    talent,
    // Left out when nobody said, so plans saved before these read the same.
    ...(input.productCount === undefined
      ? {}
      : { productCount: provided(input.productCount) }),
    ...(input.modelCount === undefined
      ? {}
      : { modelCount: provided(input.modelCount) }),
    crew,
    studio,
    equipment,
    schedule,
    campaignContext,
    risks: input.risks ?? [],
    assumptions,
    missingInputs,
    warnings,
    referencesUsed:
      shotListResult?.shots.map((s) => ({
        id: s.referenceId,
        angle: s.angle,
      })) ?? [],
  };
  const status =
    completionGaps(draft).length === 0 ? "complete" : "needs_input";
  const plan: ShootPlan = { ...draft, status };

  // Re-validate the fully composed object against the same schema the
  // Planner's tool call is bound to — a defense-in-depth check that this
  // function's own output can never silently drift from ShootPlanSchema.
  return ShootPlanSchema.parse(plan);
}
