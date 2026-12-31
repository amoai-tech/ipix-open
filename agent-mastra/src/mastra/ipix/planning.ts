import { z } from "zod";
import {
  buildShotListFromReferences,
  type SelectedDeliverable,
  type TrustedReferenceShotType,
} from "./shot-list-from-references.ts";
// Reference data must be supplied by an authorized server-side reader.
export type ChannelSpec = {
  aspectRatioLabel: string;
  acceptedFormat: string;
  backgroundRequired: string | null;
};
export type LoadChannelSpecs = (
  channels: readonly string[],
  signal?: AbortSignal,
) => Promise<Map<string, ChannelSpec>>;

import { planningTool } from "./planning-tool.ts";
import {
  type Assumption,
  CurrencySchema,
  DEFAULT_ASSETS_PER_SHOT,
  emptyResult,
  MAX_CHANNEL_FIT,
  MAX_CHANNELS_INPUT,
  MAX_CREW_COUNT,
  MAX_DAY_RATE,
  MAX_DELIVERABLE_QUANTITY,
  MAX_POST_PER_ASSET,
  MAX_PRODUCT_NAMES,
  MAX_PROJECTED_SHOTS,
  MAX_SELECTED_DELIVERABLES,
  MAX_SHOOT_DAYS,
  MAX_SHORT_TEXT_LENGTH,
  MAX_SHOT_COUNT,
  MAX_SHOT_DESCRIPTION_LENGTH,
  MAX_SHOT_NOTES_LENGTH,
  MAX_TAG_LENGTH,
  MAX_TAGS,
  MAX_TEXT_LENGTH,
  MAX_TOTAL_ASSETS,
  MAX_TRUSTED_REFERENCES,
  planningResultFields,
} from "./planning-types.ts";

/**
 * IPI-1049 · TOOL-001 — four compute-only Planner tools, adapted from Lumina
 * (amoai-tech/luminaai@main, app/src/mastra/tools/{recommendShootType,
 * planDeliverables, generateShotListDraft, estimateShootBudget}.ts).
 *
 * Deliberately NOT wired to Supabase: a task-verifier audit (2026-09-05) found
 * live reference tables (`platforms`, `image_specs`, `image_type_defs`,
 * `recommendation_rules`) that overlap conceptually with the channel/rule
 * data below, all safely authenticated-readable. Left as documented
 * `ipix_default_v1` constants per this task's explicit "no Supabase/network
 * imports for these four tools" contract — wiring them in is a follow-up
 * decision for whoever owns that reconciliation (see PR description), not a
 * silent scope change here. `platforms.slug` in the live schema is coarser
 * (e.g. "instagram") than the channel granularity below (instagram_feed vs
 * _story vs _reel) — reconciling that split is part of the same follow-up.
 */

const CHANNELS = [
  "instagram_feed",
  "instagram_story",
  "instagram_reel",
  "tiktok",
  "pinterest",
  "amazon",
  "shopify",
  "facebook",
  "youtube",
  "website",
] as const;
// Exported for IPI-1081 · PLAN-001's composeShootPlan input schema, which
// needs the identical channel/bounds contract — not a new taxonomy.
export const ChannelSchema = z.enum(CHANNELS);
// Bounds and shared contracts live in planning-types.ts. CHANNELS has only
// 10 distinct values, but nothing stops a caller from repeating one far past
// what dedupeChannels needs to see — the raw array is bounded there so
// validation/dedup never iterates an arbitrarily large duplicate list.

/** De-dupes a validated channel array — a repeated channel is one target, not two. */
function dedupeChannels(channels: readonly string[]): string[] {
  return [...new Set(channels)];
}

const DEFAULT_SOURCE = "ipix_default_v1";
// Live Supabase platforms/image_specs/recommendation_rules reference data —
// see src/lib/shoot/channel-specs.ts for the exact read path/evidence.
const REFERENCE_SOURCE = "ipix_reference_v1";

// Shared with planDeliverables.shootType so an unrecognized/misspelled value
// fails Zod validation structurally instead of being silently ignored.
const SHOOT_TYPES = [
  "ecommerce_pdp",
  "editorial",
  "ugc_style",
  "lookbook",
  "campaign",
  "packshot",
] as const;
export const ShootTypeSchema = z.enum(SHOOT_TYPES);

// ---------------------------------------------------------------------------
// 1. recommendShootType
// ---------------------------------------------------------------------------

// ipix_default_v1 taxonomy — not yet confirmed against a live canonical
// source (see file header). shoots.shoot_type in the live schema is a
// different, unrelated enum (photography/video/hybrid); do not conflate them.
const SHOOT_TYPE_CHANNEL_AFFINITY: Record<string, string[]> = {
  ecommerce_pdp: ["shopify", "amazon", "website"],
  editorial: ["instagram_feed", "pinterest", "facebook"],
  ugc_style: ["instagram_reel", "tiktok"],
  lookbook: ["instagram_feed", "pinterest", "instagram_story"],
  campaign: ["instagram_feed", "instagram_reel", "facebook", "youtube"],
  packshot: ["shopify", "amazon"],
};

const SHOOT_TYPE_BRIEF_BOOSTERS = new Map(
  Object.entries({
    ecommerce_pdp: [
      "pdp",
      "product detail",
      "listing",
      "ecommerce",
      "e-commerce",
    ],
    editorial: ["editorial", "story", "magazine", "fashion", "lifestyle"],
    ugc_style: ["ugc", "user generated", "authentic", "organic", "creator"],
    lookbook: ["lookbook", "collection", "seasonal", "catalog"],
    campaign: ["campaign", "brand awareness", "hero", "launch"],
    packshot: [
      "packshot",
      "pack shot",
      "packaging",
      "white background",
      "white bg",
    ],
  }),
);

export const RecommendShootTypeInputSchema = z.object({
  channels: z.array(ChannelSchema).min(1).max(MAX_CHANNELS_INPUT),
  brief: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
  productCategory: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
  brandDnaSummary: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
});
export const RecommendShootTypeOutputSchema = z.object({
  ...planningResultFields,
  shootType: z.string().max(MAX_SHORT_TEXT_LENGTH).optional(),
  candidates: z.array(z.string().max(MAX_SHORT_TEXT_LENGTH)).max(10),
  confidence: z.enum(["high", "medium", "low"]).optional(),
  rationale: z.string().max(MAX_TEXT_LENGTH).optional(),
});
export type RecommendShootTypeOutput = z.infer<
  typeof RecommendShootTypeOutputSchema
>;

export const recommendShootType = planningTool({
  id: "recommendShootType",
  description:
    "Recommend a shoot type (ecommerce_pdp, editorial, ugc_style, lookbook, campaign, packshot) from " +
    "channels, brief, and brand context. Returns needs_input with candidates when signal is tied or absent " +
    "— never silently defaults to ecommerce.",
  inputSchema: RecommendShootTypeInputSchema,
  outputSchema: RecommendShootTypeOutputSchema,
  execute: (input) => {
    const { brief = "", productCategory = "", brandDnaSummary = "" } = input;
    const channels = dedupeChannels(input.channels);
    // "clothing" is the shot library's word for what the boosters below call fashion.
    const sector = /^clothing$/i.test(productCategory) ? "fashion" : "";
    const contextText =
      `${brief} ${productCategory} ${sector} ${brandDnaSummary}`.toLowerCase();

    const scores = new Map<string, number>();
    for (const [type, matchChannels] of Object.entries(
      SHOOT_TYPE_CHANNEL_AFFINITY,
    )) {
      const affinity = channels.filter((c) => matchChannels.includes(c)).length;
      const boosters = SHOOT_TYPE_BRIEF_BOOSTERS.get(type) ?? [];
      scores.set(
        type,
        affinity + (boosters.some((kw) => contextText.includes(kw)) ? 1 : 0),
      );
    }

    const maxScore = Math.max(...scores.values());
    const topTypes = [...scores.entries()]
      .filter(([, score]) => score === maxScore)
      .map(([type]) => type);

    if (maxScore === 0) {
      return Promise.resolve({
        ...emptyResult("needs_input", [
          "No channel or brief/brand signal matched any shoot type — provide channels or a brief describing the shoot's purpose (e.g. ecommerce, editorial, campaign).",
        ]),
        candidates: Object.keys(SHOOT_TYPE_CHANNEL_AFFINITY),
      });
    }
    if (topTypes.length > 1) {
      return Promise.resolve({
        ...emptyResult("needs_input", [
          `Tied signal between ${topTypes.join(", ")} — provide a brief or narrow the channel list to disambiguate.`,
        ]),
        candidates: topTypes,
      });
    }

    const shootType = topTypes[0];
    const confidence: "high" | "medium" | "low" =
      maxScore >= 2 ? "high" : "medium";
    return Promise.resolve({
      ...emptyResult("ok"),
      shootType,
      candidates: [shootType],
      confidence,
      rationale: `Best match for channels [${channels.join(", ")}]${brief ? " and brief context" : ""} based on channel-type affinity and brand context.`,
    });
  },
});

// ---------------------------------------------------------------------------
// 2. planDeliverables
// ---------------------------------------------------------------------------

// ipix_default_v1 — see file header; not yet reconciled with the live
// platforms/image_specs/image_type_defs reference tables.
const CHANNEL_DELIVERABLE_DEFAULTS = new Map<
  string,
  { format: string; quantity: number }[]
>(
  Object.entries({
    instagram_feed: [{ format: "1:1 JPG", quantity: 10 }],
    instagram_story: [{ format: "9:16 JPG", quantity: 8 }],
    instagram_reel: [{ format: "9:16 MP4 :15s", quantity: 5 }],
    tiktok: [{ format: "9:16 MP4 :30s", quantity: 5 }],
    pinterest: [{ format: "2:3 JPG", quantity: 6 }],
    amazon: [
      { format: "1:1 JPG white-bg", quantity: 8 },
      { format: "lifestyle JPG", quantity: 4 },
    ],
    shopify: [
      { format: "1:1 JPG white-bg", quantity: 6 },
      { format: "lifestyle JPG", quantity: 4 },
    ],
    facebook: [{ format: "4:5 JPG", quantity: 5 }],
    youtube: [{ format: "16:9 MP4 :60s", quantity: 2 }],
    website: [
      { format: "16:9 JPG hero", quantity: 3 },
      { format: "1:1 JPG card", quantity: 6 },
    ],
  }),
);

const DeliverableSchema = z.object({
  channel: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
  format: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
  // formatSource: which provenance the `format` string itself came from —
  // "ipix_reference_v1" (live Supabase platforms/image_specs data) for the
  // one primary format line per channel Supabase covers, "ipix_default_v1"
  // for every other line (multi-format channels' secondary lines, and any
  // channel Supabase doesn't own, e.g. "website"). Independent of
  // source/assumed below, which describe the *quantity* — the format and
  // the quantity can have different provenance on the same line.
  formatSource: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
  quantity: z.number().int().positive().max(MAX_DELIVERABLE_QUANTITY),
  // "operator" or "model" when the request named the number, otherwise the default it came from.
  source: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
  assumed: z.boolean(),
});

/** How many finished images or videos were asked for, across every chosen channel. */
export const AssetCountSchema = z
  .number()
  .int()
  .min(1)
  .max(MAX_DELIVERABLE_QUANTITY);

const isVideoFormat = (format: string) => /MP4|video/i.test(format);

/** Splits an exact total over lines in proportion to their usual amounts; the parts add up to it. */
function shareOut(total: number, usual: number[]): number[] {
  const all = usual.reduce((sum, amount) => sum + amount, 0);
  let seen = 0;
  let given = 0;
  return usual.map((amount) => {
    seen += amount;
    const part = Math.round((total * seen) / all) - given;
    given += part;
    return part;
  });
}

export const PlanDeliverablesInputSchema = z.object({
  channels: z.array(ChannelSchema).min(1).max(MAX_CHANNELS_INPUT),
  shootType: ShootTypeSchema.optional(),
  imageCount: AssetCountSchema.optional(),
  videoCount: AssetCountSchema.optional(),
  brandDna: z
    .object({
      productCategory: z.string().trim().min(1).max(MAX_TEXT_LENGTH).optional(),
      styleKeywords: z
        .array(z.string().trim().min(1).max(MAX_TAG_LENGTH))
        .max(MAX_TAGS)
        .optional(),
    })
    .optional(),
});
export const PlanDeliverablesOutputSchema = z.object({
  ...planningResultFields,
  deliverables: z.array(DeliverableSchema).max(MAX_SELECTED_DELIVERABLES),
  totalAssets: z.number().int().nonnegative().max(MAX_TOTAL_ASSETS),
});
export type PlanDeliverablesOutput = z.infer<
  typeof PlanDeliverablesOutputSchema
>;

export const createPlanDeliverables = (loadChannelSpecs: LoadChannelSpecs) =>
  planningTool({
    id: "planDeliverables",
    description:
      "Derive a reviewable deliverable set (format + quantity per channel) from target channels and " +
      "optional shoot type / brand context. imageCount and videoCount are met exactly; any other quantity " +
      "is an explicit ipix_default assumption, not confirmed business truth.",
    inputSchema: PlanDeliverablesInputSchema,
    outputSchema: PlanDeliverablesOutputSchema,
    execute: async (input) => {
      const { brandDna, shootType } = input;
      const channels = dedupeChannels(input.channels);
      const isPackshot =
        shootType === "packshot" || shootType === "ecommerce_pdp";
      const isVideoHeavy =
        brandDna?.styleKeywords?.some((k) => /video|motion|reel/i.test(k)) ??
        false;

      // Authenticated, read-only reference lookup (channel -> canonical
      // platform/image-type spec) — best-effort; an empty map here just means
      // every channel falls back to its own hardcoded default below.
      const channelSpecs = await loadChannelSpecs(channels);

      const usual = channels.flatMap((channel) => {
        const defaults = CHANNEL_DELIVERABLE_DEFAULTS.get(channel);
        if (!defaults) throw new Error("No defaults for validated channel");
        const spec = channelSpecs.get(channel);
        return defaults.map((d, lineIndex) => {
          // Supabase's image_specs covers one canonical image type per
          // channel — only the first (primary) line of a multi-line channel
          // (e.g. amazon's "lifestyle" second shot) has live reference data;
          // every other line keeps the ipix_default format string.
          const useReference = lineIndex === 0 && spec !== undefined;
          const format = useReference
            ? `${spec.aspectRatioLabel} ${spec.acceptedFormat}${spec.backgroundRequired === "pure_white" ? " white-bg" : ""}`
            : d.format;
          const isWhiteBg = useReference
            ? spec.backgroundRequired === "pure_white"
            : d.format.includes("white-bg");
          return {
            channel,
            format,
            formatSource: useReference ? REFERENCE_SOURCE : DEFAULT_SOURCE,
            quantity:
              isPackshot && isWhiteBg
                ? d.quantity + 2
                : isVideoHeavy && isVideoFormat(format)
                  ? d.quantity + 1
                  : d.quantity,
            source: DEFAULT_SOURCE,
            assumed: true,
          };
        });
      });

      const missingInputs: string[] = [];
      const requested = new Map<(typeof usual)[number], number>();
      for (const [kind, count, video] of [
        ["images", input.imageCount, false],
        ["videos", input.videoCount, true],
      ] as const) {
        if (count === undefined) continue;
        const lines = usual.filter((d) => isVideoFormat(d.format) === video);
        if (!lines.length) {
          missingInputs.push(
            `${count} ${kind} requested, but none of the chosen channels takes ${kind}: add a channel that does`,
          );
        }
        const parts = shareOut(
          count,
          lines.map((d) => d.quantity),
        );
        for (const [index, line] of lines.entries()) {
          requested.set(line, parts[index] as number);
        }
      }
      const deliverables = usual.flatMap((line) => {
        const quantity = requested.get(line);
        if (quantity === undefined) return [line];
        // "model" until the caller knows a person asked for it.
        return quantity > 0 ? [{ ...line, quantity, source: "model" }] : [];
      });

      const defaulted = deliverables.filter((d) => d.source === DEFAULT_SOURCE);
      const dropped = channels.filter(
        (channel) => !deliverables.some((d) => d.channel === channel),
      );
      return {
        ...emptyResult(
          missingInputs.length ? "needs_input" : "ok",
          missingInputs,
        ),
        warnings: [
          ...(defaulted.length
            ? [
                `Usual amounts are used where no number was given: ${defaulted
                  .map((d) => `${d.quantity} × ${d.channel} ${d.format}`)
                  .join(", ")}`,
              ]
            : []),
          ...(dropped.length
            ? [`Too few were requested to cover: ${dropped.join(", ")}`]
            : []),
        ],
        deliverables,
        totalAssets: deliverables.reduce((sum, d) => sum + d.quantity, 0),
      };
    },
  });

// ---------------------------------------------------------------------------
// 3. generateShotListDraft
// ---------------------------------------------------------------------------

const SelectedDeliverableSchema = z.object({
  id: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH).optional(),
  channel: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
  format: z.string().max(MAX_SHORT_TEXT_LENGTH).optional(),
  quantity: z.number().int().positive().max(MAX_DELIVERABLE_QUANTITY),
});

export const TrustedReferenceShotTypeSchema = z.object({
  id: z.guid(),
  angle: z.string().max(MAX_SHORT_TEXT_LENGTH),
  description: z.string().max(MAX_TEXT_LENGTH),
  channelFit: z
    .array(z.string().max(MAX_SHORT_TEXT_LENGTH))
    .max(MAX_CHANNEL_FIT),
  background: z.string().max(MAX_SHORT_TEXT_LENGTH).nullable().optional(),
  // Compatibility metadata for deterministic IPI-1081 · PLAN-001 reference
  // selection (see src/lib/shoot/shot-list-from-references.ts). All optional:
  // the public.shot_type_references_view projection is nullable and a
  // missing value means "unknown", which must never filter a reference out
  // (that would fabricate a gap) or manufacture a match (that would
  // fabricate compatibility).
  category: z.string().max(MAX_SHORT_TEXT_LENGTH).nullable().optional(),
  subcategory: z.string().max(MAX_SHORT_TEXT_LENGTH).nullable().optional(),
  modelType: z.string().max(MAX_SHORT_TEXT_LENGTH).nullable().optional(),
  tags: z
    .array(z.string().max(MAX_TAG_LENGTH))
    .max(MAX_TAGS)
    .nullable()
    .optional(),
});

const ShotSchema = z.object({
  shotNumber: z.number().int().min(1).max(MAX_SHOT_COUNT),
  description: z.string().max(MAX_SHOT_DESCRIPTION_LENGTH),
  angle: z.string().max(MAX_SHORT_TEXT_LENGTH),
  lighting: z.string().max(MAX_SHORT_TEXT_LENGTH),
  deliverableIds: z
    .array(z.string().max(MAX_SHORT_TEXT_LENGTH))
    .min(1)
    .max(MAX_SELECTED_DELIVERABLES),
  notes: z.string().max(MAX_SHOT_NOTES_LENGTH).optional(),
  referenceId: z.string().min(1).max(MAX_SHORT_TEXT_LENGTH),
});

export function projectedShotCount(
  selectedDeliverables: readonly { quantity: number }[],
): number {
  return selectedDeliverables.reduce(
    (sum, deliverable) =>
      sum +
      Math.max(1, Math.ceil(deliverable.quantity / DEFAULT_ASSETS_PER_SHOT)),
    0,
  );
}

export const GenerateShotListDraftInputSchema = z
  .object({
    selectedDeliverables: z
      .array(SelectedDeliverableSchema)
      .min(
        1,
        "At least one selected deliverable is required before generating a shot list",
      )
      .max(MAX_SELECTED_DELIVERABLES),
    trustedReferenceShotTypes: z
      .array(TrustedReferenceShotTypeSchema)
      .min(
        1,
        "trustedReferenceShotTypes is required — the real trusted-reference provider is a separate upstream task; pass known reference rows explicitly until then",
      )
      .max(MAX_TRUSTED_REFERENCES),
    shootType: z.string().max(MAX_SHORT_TEXT_LENGTH).optional(),
    brandDnaSummary: z.string().max(MAX_TEXT_LENGTH).optional(),
    productNames: z
      .array(z.string().trim().min(1).max(MAX_TEXT_LENGTH))
      .max(MAX_PRODUCT_NAMES)
      .optional(),
    // Optional operator-known context used to rank trusted references by
    // semantic compatibility, not channel alone. Absent means unknown, which
    // never filters a reference out and never invents a match.
    productCategory: z.string().max(MAX_TEXT_LENGTH).optional(),
    modelType: z.string().max(MAX_TEXT_LENGTH).optional(),
    styleKeywords: z
      .array(z.string().max(MAX_TEXT_LENGTH))
      .max(MAX_PRODUCT_NAMES)
      .optional(),
  })
  .superRefine((input, ctx) => {
    const projected = projectedShotCount(input.selectedDeliverables);
    if (projected > MAX_PROJECTED_SHOTS) {
      ctx.addIssue({
        code: "custom",
        path: ["selectedDeliverables"],
        message: `Projected shot count ${projected} exceeds the maximum of ${MAX_PROJECTED_SHOTS}; reduce deliverable quantities or split the request.`,
      });
    }
  });
export const GenerateShotListDraftOutputSchema = z
  .object({
    ...planningResultFields,
    shots: z.array(ShotSchema).max(MAX_SHOT_COUNT),
    totalShots: z.number().int().min(0).max(MAX_SHOT_COUNT),
  })
  .refine((output) => output.totalShots === output.shots.length, {
    path: ["totalShots"],
    message: "totalShots must equal the number of generated shots",
  });
export type GenerateShotListDraftOutput = z.infer<
  typeof GenerateShotListDraftOutputSchema
>;

export const generateShotListDraft = planningTool({
  id: "generateShotListDraft",
  description:
    "Generate a shot list draft from selected deliverables and trusted reference shot types. Requires " +
    "selectedDeliverables (reviewed, not yet formally approved) and trustedReferenceShotTypes as explicit " +
    "input — the real trusted-reference provider is owned by IPI-1081 · PLAN-001, not this tool. Never " +
    "invents a shot angle; every shot keeps its source referenceId.",
  inputSchema: GenerateShotListDraftInputSchema,
  outputSchema: GenerateShotListDraftOutputSchema,
  execute: async (input) => {
    const {
      selectedDeliverables,
      trustedReferenceShotTypes,
      productNames = [],
      productCategory,
      modelType,
      styleKeywords,
    } = input;

    const { shots, uncoveredDeliverableWarnings, uncoveredProductWarnings } =
      buildShotListFromReferences(
        selectedDeliverables as SelectedDeliverable[],
        trustedReferenceShotTypes as TrustedReferenceShotType[],
        productNames,
        { productCategory, modelType, styleKeywords },
      );

    // An uncovered deliverable means no trusted reference fits that channel —
    // that's missing business input (a reference gap), not a successful
    // draft; report needs_input with the partial shots still attached rather
    // than status: "ok" hiding the gap inside warnings.
    if (
      uncoveredDeliverableWarnings.length > 0 ||
      uncoveredProductWarnings.length > 0
    ) {
      return {
        ...emptyResult("needs_input", [
          ...uncoveredDeliverableWarnings,
          ...(uncoveredDeliverableWarnings.length > 0
            ? [
                "Provide a compatible trustedReferenceShotTypes entry for the channel(s) above, or drop them from selectedDeliverables.",
              ]
            : []),
          ...uncoveredProductWarnings,
          ...(uncoveredProductWarnings.length > 0
            ? [
                "Review the shot assignments and provide sourced coverage for each requested look.",
              ]
            : []),
        ]),
        shots,
        totalShots: shots.length,
      };
    }

    return {
      ...emptyResult("ok"),
      shots,
      totalShots: shots.length,
    };
  },
});

// ---------------------------------------------------------------------------
// 4. estimateShootBudget
// ---------------------------------------------------------------------------

// ipix_default_v1 — reference values only, not durable business truth (Correction 3).
const DEFAULT_STUDIO_DAY_RATE: Record<string, number> = {
  rental: 1200,
  owned: 0,
  location: 800,
  outdoor: 200,
};
const DEFAULT_CREW_DAY_RATE = 650;
const DEFAULT_EQUIPMENT_DAY_RATE_PER_CREW = 180;
const DEFAULT_POST_PER_ASSET = 45;
const DEFAULT_SHOOT_DAYS = 1;
const DEFAULT_CURRENCY: z.infer<typeof CurrencySchema> = "USD";

// Generous production-scale ceilings, not tight limits — `.nonnegative()`
// alone still accepts Infinity (Infinity >= 0), which would silently
// propagate into every downstream total; `.finite()` (implies not-NaN too)
// plus a bounded `.max()` closes that off structurally.

export const RatesSchema = z.object({
  crewDayRate: z.number().finite().nonnegative().max(MAX_DAY_RATE).optional(),
  studioDayRate: z.number().finite().nonnegative().max(MAX_DAY_RATE).optional(),
  equipmentDayRate: z
    .number()
    .finite()
    .nonnegative()
    .max(MAX_DAY_RATE)
    .optional(),
  postPerAsset: z
    .number()
    .finite()
    .nonnegative()
    .max(MAX_POST_PER_ASSET)
    .optional(),
});

// shoot.shoots.estimated_budget is numeric(10,2).
export const MAX_BUDGET_TOTAL_MINOR = 9_999_999_999;
const BUDGET_TOTAL_TOO_LARGE = "Reduce the budget to 99,999,999.99 or less";

// Integer minor units avoid floating-point rounding in supplied expense totals.
export const BudgetExpensesSchema = z
  .array(
    z.object({
      label: z.string().trim().min(1).max(120),
      amountMinor: z.number().int().nonnegative().max(100_000_000),
    }),
  )
  .min(1)
  .max(100)
  .refine(
    (expenses) =>
      expenses.reduce((sum, expense) => sum + expense.amountMinor, 0) <=
      MAX_BUDGET_TOTAL_MINOR,
    { message: BUDGET_TOTAL_TOO_LARGE },
  );

export const EstimateShootBudgetInputSchema = z.object({
  expenses: BudgetExpensesSchema.optional(),
  crewCount: z.number().int().min(1).max(MAX_CREW_COUNT).optional(),
  studioType: z.enum(["rental", "owned", "location", "outdoor"]).optional(),
  shotCount: z.number().int().min(1).max(MAX_SHOT_COUNT).optional(),
  // No .default() on shootDays/currency: a schema default is applied before
  // execute() runs, so execute could never tell "operator supplied 1" from
  // "operator supplied nothing" — and every silently-defaulted value here
  // materially changes the total, so it needs its own Assumption entry too.
  shootDays: z.number().int().min(1).max(MAX_SHOOT_DAYS).optional(),
  // Days from the first date to the last. Assumed only: some may be travel or rest.
  scheduledDays: z.number().int().min(1).optional(),
  totalAssets: z.number().int().min(1).max(MAX_TOTAL_ASSETS).optional(),
  currency: CurrencySchema.optional(),
  rates: RatesSchema.optional(),
});
export const EstimateShootBudgetOutputSchema = z
  .object({
    expenses: BudgetExpensesSchema.optional(),
    // Set by the server from who made the request, never read from the request.
    expensesSource: z.enum(["operator", "model"]).optional(),
    ...planningResultFields,
    crew: z.number().finite().nonnegative().optional(),
    studio: z.number().finite().nonnegative().optional(),
    equipment: z.number().finite().nonnegative().optional(),
    post: z.number().finite().nonnegative().optional(),
    total: z.number().finite().nonnegative().optional(),
    currency: CurrencySchema.optional(),
    disclaimer: z.string().max(MAX_TEXT_LENGTH).optional(),
  })
  .refine(
    (result) =>
      !result.expenses ||
      (result.expensesSource !== undefined &&
        result.currency !== undefined &&
        result.total ===
          result.expenses.reduce(
            (sum, expense) => sum + expense.amountMinor,
            0,
          ) /
            100),
    {
      message:
        "Itemized budget needs a source and a total matching its expenses",
    },
  );
export type EstimateShootBudgetOutput = z.infer<
  typeof EstimateShootBudgetOutputSchema
>;

export const estimateShootBudget = planningTool({
  id: "estimateShootBudget",
  description:
    "Calculate a transparent budget from itemized expenses (amountMinor in cents, contingency only if supplied, explicit currency) or crew/studio/equipment/post rates from validated " +
    "inputs. Returns needs_input when crewCount, studioType, or shotCount aren't decided yet. Any rate not " +
    "explicitly supplied is an ipix_default assumption, returned with provenance. Never presents the total " +
    "as confirmed production cost.",
  inputSchema: EstimateShootBudgetInputSchema,
  outputSchema: EstimateShootBudgetOutputSchema,
  execute: async (input) => {
    const {
      crewCount,
      studioType,
      shotCount,
      shootDays,
      scheduledDays = DEFAULT_SHOOT_DAYS,
      totalAssets,
      currency,
      rates,
    } = input;

    if (input.expenses) {
      const problems: string[] = [];
      if (!currency) problems.push("Specify the currency of the expenses");
      if (rates)
        problems.push(
          "Use either itemized expenses or estimate rates, not both",
        );
      if (problems.length > 0) return emptyResult("needs_input", problems);
      return {
        ...emptyResult("ok"),
        assumptions: [
          {
            key: "expenses",
            value: "Proposed itemized expenses; verify against operator inputs",
            source: "model",
            assumed: true as const,
          },
        ],
        expenses: input.expenses,
        expensesSource: "model" as const,
        currency,
        total:
          input.expenses.reduce(
            (sum, expense) => sum + expense.amountMinor,
            0,
          ) / 100,
        disclaimer:
          "Itemized draft estimate only; expense completeness and vendor quotes require human review.",
      };
    }

    const missingInputs: string[] = [];
    // Never relabel the USD starter rates as a foreign currency.
    if (
      currency &&
      currency !== DEFAULT_CURRENCY &&
      (rates?.crewDayRate === undefined ||
        rates.studioDayRate === undefined ||
        rates.equipmentDayRate === undefined ||
        rates.postPerAsset === undefined)
    ) {
      missingInputs.push(
        `Provide all rates in ${currency} (USD defaults cannot be used for non-USD currencies)`,
      );
    }
    if (crewCount === undefined) missingInputs.push("crewCount");
    if (studioType === undefined) missingInputs.push("studioType");
    if (shotCount === undefined) missingInputs.push("shotCount");
    if (shootDays === undefined && scheduledDays > MAX_SHOOT_DAYS)
      missingInputs.push("shootDays");
    if (missingInputs.length > 0) {
      return emptyResult("needs_input", missingInputs);
    }

    // Every value below that wasn't explicitly supplied gets its own
    // Assumption entry — shootDays/currency/the totalAssets heuristic
    // materially change the total exactly like a defaulted rate does, so
    // they get the same provenance treatment (Correction 3/4).
    const assumptions: Assumption[] = [];
    const effectiveCurrency = currency ?? DEFAULT_CURRENCY;
    if (currency === undefined) {
      assumptions.push({
        key: "currency",
        value: effectiveCurrency,
        source: DEFAULT_SOURCE,
        assumed: true,
      });
    }
    const effectiveShootDays = shootDays ?? scheduledDays;
    if (shootDays === undefined) {
      assumptions.push({
        key: "shootDays",
        value: effectiveShootDays,
        source: DEFAULT_SOURCE,
        assumed: true,
      });
    }

    // Each `effective*Rate` is resolved to its final number right here (not
    // left undefined for a later `?? DEFAULT` at the point of use) — the
    // variable name means what it says by the time execute() uses it below.
    let effectiveCrewDayRate = rates?.crewDayRate;
    if (effectiveCrewDayRate === undefined) {
      effectiveCrewDayRate = DEFAULT_CREW_DAY_RATE;
      assumptions.push({
        key: "crewDayRate",
        value: effectiveCrewDayRate,
        currency: effectiveCurrency,
        source: DEFAULT_SOURCE,
        assumed: true,
      });
    }
    let effectiveStudioDayRate = rates?.studioDayRate;
    if (effectiveStudioDayRate === undefined) {
      effectiveStudioDayRate =
        DEFAULT_STUDIO_DAY_RATE[studioType as string] ??
        DEFAULT_STUDIO_DAY_RATE.location;
      assumptions.push({
        key: "studioDayRate",
        value: effectiveStudioDayRate,
        currency: effectiveCurrency,
        source: DEFAULT_SOURCE,
        assumed: true,
      });
    }
    let effectiveEquipmentDayRate = rates?.equipmentDayRate;
    if (effectiveEquipmentDayRate === undefined) {
      effectiveEquipmentDayRate = DEFAULT_EQUIPMENT_DAY_RATE_PER_CREW;
      assumptions.push({
        key: "equipmentDayRate",
        value: effectiveEquipmentDayRate,
        currency: effectiveCurrency,
        source: DEFAULT_SOURCE,
        assumed: true,
      });
    }
    let effectivePostPerAsset = rates?.postPerAsset;
    if (effectivePostPerAsset === undefined) {
      effectivePostPerAsset = DEFAULT_POST_PER_ASSET;
      assumptions.push({
        key: "postPerAsset",
        value: effectivePostPerAsset,
        currency: effectiveCurrency,
        source: DEFAULT_SOURCE,
        assumed: true,
      });
    }
    let assets = totalAssets;
    if (assets === undefined) {
      assets = (shotCount as number) * DEFAULT_ASSETS_PER_SHOT;
      assumptions.push({
        key: "totalAssets",
        value: assets,
        source: DEFAULT_SOURCE,
        assumed: true,
      });
    }

    const crew =
      (crewCount as number) * effectiveCrewDayRate * effectiveShootDays;
    const studio = effectiveStudioDayRate * effectiveShootDays;
    const equipment =
      (crewCount as number) * effectiveEquipmentDayRate * effectiveShootDays;
    const post = assets * effectivePostPerAsset;
    const total = crew + studio + equipment + post;

    // Defense-in-depth: every input above is now bounded/finite by schema,
    // so this should be unreachable — but a corrupted money total must fail
    // loudly, never silently clamp or return NaN/Infinity to the operator.
    if (![crew, studio, equipment, post, total].every(Number.isFinite)) {
      throw new Error(
        "estimateShootBudget produced a non-finite total — refusing to return a corrupted estimate",
      );
    }

    if (total * 100 > MAX_BUDGET_TOTAL_MINOR)
      return emptyResult("needs_input", [BUDGET_TOTAL_TOO_LARGE]);

    return {
      ...emptyResult("ok"),
      assumptions,
      crew,
      studio,
      equipment,
      post,
      total,
      currency: effectiveCurrency,
      disclaimer: `Estimate only, based on ${assumptions.length > 0 ? "supplied and ipix_default" : "supplied"} assumptions — not a confirmed production cost. Rates and durations vary by market.`,
    };
  },
});
