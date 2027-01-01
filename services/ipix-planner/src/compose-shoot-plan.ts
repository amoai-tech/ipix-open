import { isValidationError } from "@mastra/core/tools";
import { z } from "zod";
import {
  assumedField,
  completionGaps,
  confirmedField,
  needsInputField,
  REQUIRED_PRODUCTION_FIELDS,
  ScheduleDateSchema,
  type ShootPlan,
  ShootPlanSchema,
} from "./plan-schema";
import {
  ChannelSchema,
  createPlanDeliverables,
  type EstimateShootBudgetOutput,
  EstimateShootBudgetOutputSchema,
  estimateShootBudget,
  type GenerateShotListDraftOutput,
  GenerateShotListDraftOutputSchema,
  generateShotListDraft,
  type LoadChannelSpecs,
  type PlanDeliverablesOutput,
  PlanDeliverablesOutputSchema,
  RatesSchema,
  type RecommendShootTypeOutput,
  RecommendShootTypeOutputSchema,
  recommendShootType,
  ShootTypeSchema,
  TrustedReferenceShotTypeSchema,
} from "./planning";
import {
  CurrencySchema,
  MAX_CHANNELS_INPUT,
  MAX_CREW_COUNT,
  MAX_PRODUCT_NAMES,
  MAX_RISKS,
  MAX_SHOOT_DAYS,
  MAX_TAG_LENGTH,
  MAX_TAGS,
  MAX_TEXT_LENGTH,
  MAX_TRUSTED_REFERENCES,
} from "./planning-types";
import { MAX_PRODUCT_REFS, ProductRefSchema } from "./product-ref";
import type {
  SelectedDeliverable,
  TrustedReferenceShotType,
} from "./shot-list-from-references";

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
    productCount: z.number().int().min(1).max(500).optional(),
    modelCount: z.number().int().min(0).max(100).optional(),
    crewCount: z.number().int().min(1).max(MAX_CREW_COUNT).optional(),
    studioType: z.enum(["rental", "owned", "location", "outdoor"]).optional(),
    shootDays: z.number().int().min(1).max(MAX_SHOOT_DAYS).optional(),
    currency: CurrencySchema.optional(),
    rates: RatesSchema.optional(),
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
    { path: ["currency"], message: "Specify a currency for the ceiling" },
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
// Exported for tests: createTool wraps inputSchema as a StandardSchemaWithJSON
// (no .safeParse()) — the raw Zod schema is what test-level bounds checks
// need direct access to.
export { ComposeShootPlanInputSchema };

/** Structurally required for createTool but never used as authority — every
 *  execute() below is a plain synchronous-composition function; `{} as never`
 *  matches the exact pattern the existing TOOL-001 test suite already uses
 *  (tests/tool-001.test.ts) to call these same tools' execute() directly. */
const NO_CONTEXT = {} as never;

/**
 * Narrow a tool result only after checking for Mastra's ValidationError
 * shape and re-validating with the tool's output schema. Mastra tool
 * `execute()` resolves with a ValidationError object (rather than throwing)
 * when its input or output schema fails, so reading properties before this
 * check can turn a validation error into a property-access crash.
 */
async function run<T>(
  toolId: string,
  schema: z.ZodType<T>,
  promise: Promise<unknown>,
): Promise<T> {
  const value = await promise;
  if (isValidationError(value)) {
    throw new Error(
      `Planning tool ${toolId} rejected its input or output: ${value.message}`,
    );
  }
  return schema.parse(value);
}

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
  if (
    !recommendShootType.execute ||
    !planDeliverables.execute ||
    !generateShotListDraft.execute ||
    !estimateShootBudget.execute
  ) {
    throw new Error("Required planning tool is not executable");
  }

  const shootTypeResult = await run<RecommendShootTypeOutput>(
    "recommendShootType",
    RecommendShootTypeOutputSchema,
    recommendShootType.execute(
      {
        channels,
        brief: input.brief,
        productCategory: input.productCategory,
        brandDnaSummary: input.brandDnaSummary,
      },
      NO_CONTEXT,
    ),
  );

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
  const deliverablesResult = await run<PlanDeliverablesOutput>(
    "planDeliverables",
    PlanDeliverablesOutputSchema,
    planDeliverables.execute(
      {
        channels,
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
      },
      NO_CONTEXT,
    ),
  );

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

  if (
    deliverablesResult.status === "ok" &&
    deliverablesResult.deliverables.length > 0
  ) {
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
      shotListResult = await run<GenerateShotListDraftOutput>(
        "generateShotListDraft",
        GenerateShotListDraftOutputSchema,
        generateShotListDraft.execute(
          {
            selectedDeliverables,
            trustedReferenceShotTypes: references,
            shootType: effectiveShootType,
            brandDnaSummary: input.brandDnaSummary,
            productNames: input.productNames,
            productCategory: input.productCategory,
            modelType: input.modelType,
            styleKeywords: input.styleKeywords,
          },
          NO_CONTEXT,
        ),
      );
      signal?.throwIfAborted();
    }
  }

  const budgetResult = await run<EstimateShootBudgetOutput>(
    "estimateShootBudget",
    EstimateShootBudgetOutputSchema,
    estimateShootBudget.execute(
      {
        crewCount: input.crewCount,
        studioType: input.studioType,
        shotCount: positiveCount(shotListResult?.totalShots),
        totalAssets: positiveCount(deliverablesResult.totalAssets),
        shootDays: input.shootDays,
        currency: input.currency,
        // Model-supplied rates are suggestions, not supplied facts; only an
        // operator request may provide the explicit non-USD rate set.
        rates: origin === "operator" ? input.rates : undefined,
      },
      NO_CONTEXT,
    ),
  );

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
  // Left out when nobody said, so plans saved before these read the same.
  const productCount =
    input.productCount === undefined ? undefined : provided(input.productCount);
  const modelCount =
    input.modelCount === undefined ? undefined : provided(input.modelCount);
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
    ...(productCount === undefined ? {} : { productCount }),
    ...(modelCount === undefined ? {} : { modelCount }),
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
    ...(productCount === undefined ? {} : { productCount }),
    ...(modelCount === undefined ? {} : { modelCount }),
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
