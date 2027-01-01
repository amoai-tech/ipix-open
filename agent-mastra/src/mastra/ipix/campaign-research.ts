import { z } from "zod";
import type { ComposeShootPlanInput } from "./compose-shoot-plan.ts";
import { ComposeShootPlanInputSchema } from "./compose-shoot-plan.ts";
import { MAX_RISKS, MAX_TAGS, MAX_TEXT_LENGTH } from "./planning-types.ts";

/**
 * The structured campaign research brief, and its handoff to the existing Planner.
 *
 * IPI-1602 / IPI-1614: the Campaign Research Desk in OpenBot researches public fashion and
 * swimwear campaigns. This file is the contract between that brief and the existing Mastra
 * production Planner: the same `campaignContext` and `brief` fields `composeShootPlan` and the
 * `draft_shoot_plan` tool already accept. No second Planner, no new table, no research framework.
 *
 * The skill `campaign-research` in `config/ipix/skills.yaml` holds the same field names and the
 * same handoff mapping for the Bot. `tests/ipix-campaign-research.test.ts` pins the two together
 * so the instructions and this contract cannot drift apart silently.
 */

/** The shot-type taxonomy IPI-1614 asks the brief to compare. */
export const CAMPAIGN_SHOT_TYPES = [
  "hero",
  "editorial",
  "lifestyle",
  "ecommerce",
  "detail",
  "movement",
  "group",
  "flat_lay",
  "ugc",
  "cinematic",
] as const;
export const CampaignShotTypeSchema = z.enum(CAMPAIGN_SHOT_TYPES);
export type CampaignShotType = (typeof CAMPAIGN_SHOT_TYPES)[number];

export const CAMPAIGN_CONFIDENCE = ["High", "Medium", "Low"] as const;
export const CampaignConfidenceSchema = z.enum(CAMPAIGN_CONFIDENCE);
export type CampaignConfidence = (typeof CAMPAIGN_CONFIDENCE)[number];

const ShortText = (max: number) => z.string().trim().min(1).max(max);
const WebUrl = z
  .string()
  .trim()
  .url()
  .max(MAX_TEXT_LENGTH)
  .refine((value) => /^https?:\/\//i.test(value), {
    message: "Use an http(s) URL",
  });
const GapSchema = ShortText(300);
const GapListSchema = z.array(GapSchema).max(20).default([]);

/** One public page actually read, with its retrieval evidence. */
export const CampaignSourceSchema = z
  .object({
    url: WebUrl,
    title: ShortText(200),
    published: ShortText(80).optional(),
    retrieved: z.iso.date(),
    evidence: ShortText(500),
  })
  .strict();
export type CampaignSource = z.infer<typeof CampaignSourceSchema>;

/**
 * A source-linked image reference. `url` is the direct image address exactly as it appeared in a
 * page that was read, never constructed or guessed. `visualEvidence` keeps text-only inference
 * distinct from an image actually inspected, so an unviewed image is never described as seen.
 */
export const CampaignImageReferenceSchema = z
  .object({
    url: WebUrl,
    pageUrl: WebUrl,
    caption: ShortText(240).optional(),
    visualEvidence: z
      .enum(["image-url-only", "source-described", "inspected"])
      .default("image-url-only"),
  })
  .strict();
export type CampaignImageReference = z.infer<
  typeof CampaignImageReferenceSchema
>;

export const CampaignReferenceSchema = z
  .object({
    brand: ShortText(120),
    campaign: ShortText(200),
    season: ShortText(80).optional(),
    released: ShortText(80).optional(),
    sourceUrls: z.array(WebUrl).min(1).max(10),
    imageReferences: z.array(CampaignImageReferenceSchema).max(10).default([]),
    shotTypes: z.array(CampaignShotTypeSchema).max(10).default([]),
    shotTypesBasis: z.enum(["source-described", "suggested"]).optional(),
    confidence: CampaignConfidenceSchema,
    gaps: GapListSchema,
  })
  .strict();
export type CampaignReference = z.infer<typeof CampaignReferenceSchema>;

/** A proposed creative direction, always a recommendation rather than an observed fact. */
export const CreativeRecommendationSchema = z
  .object({
    name: ShortText(120),
    shotTypes: z.array(CampaignShotTypeSchema).min(1).max(10),
    rationale: ShortText(600),
    channelFit: z.array(ShortText(40)).max(12).default([]),
    sourceUrls: z.array(WebUrl).min(1).max(10),
  })
  .strict();
export type CreativeRecommendation = z.infer<
  typeof CreativeRecommendationSchema
>;

export const CampaignResearchBriefSchema = z
  .object({
    question: ShortText(500),
    asOf: z.iso.date(),
    category: z.enum(["swimwear", "fashion", "other"]),
    answer: ShortText(600),
    confidence: CampaignConfidenceSchema,
    confidenceReason: ShortText(400),
    sources: z.array(CampaignSourceSchema).min(1).max(40),
    campaigns: z.array(CampaignReferenceSchema).min(1).max(10),
    recommendations: z.array(CreativeRecommendationSchema).min(1).max(3),
    gaps: GapListSchema,
  })
  .strict()
  .superRefine(validateCampaignBrief);
export type CampaignResearchBrief = z.infer<typeof CampaignResearchBriefSchema>;

type BriefContext = z.core.$RefinementCtx<CampaignResearchBrief>;

function addBriefIssue(
  context: BriefContext,
  path: (string | number)[],
  message: string,
): void {
  context.addIssue({ code: "custom", path, message });
}

function checkBriefSources(
  brief: CampaignResearchBrief,
  context: BriefContext,
): Set<string> {
  const sourceUrls = new Set<string>();
  for (const [index, source] of brief.sources.entries()) {
    if (sourceUrls.has(source.url)) {
      addBriefIssue(
        context,
        ["sources", index, "url"],
        "Each page is listed once in sources",
      );
    }
    sourceUrls.add(source.url);
  }
  return sourceUrls;
}

function checkCampaignSources(
  campaign: CampaignReference,
  index: number,
  sourceUrls: ReadonlySet<string>,
  context: BriefContext,
): void {
  for (const [sourceIndex, url] of campaign.sourceUrls.entries()) {
    if (!sourceUrls.has(url)) {
      addBriefIssue(
        context,
        ["campaigns", index, "sourceUrls", sourceIndex],
        `Campaign source ${url} is not in sources`,
      );
    }
  }
  if (new Set(campaign.sourceUrls).size !== campaign.sourceUrls.length) {
    addBriefIssue(
      context,
      ["campaigns", index, "sourceUrls"],
      "A campaign's sourceUrls name each page once",
    );
  }
  for (const [imageIndex, image] of campaign.imageReferences.entries()) {
    if (!campaign.sourceUrls.includes(image.pageUrl)) {
      addBriefIssue(
        context,
        ["campaigns", index, "imageReferences", imageIndex, "pageUrl"],
        "An image reference must point at one of its campaign's sources",
      );
    }
  }
}

function checkCampaignShotTypes(
  campaign: CampaignReference,
  index: number,
  context: BriefContext,
): void {
  if (campaign.shotTypes.length > 0 && !campaign.shotTypesBasis) {
    addBriefIssue(
      context,
      ["campaigns", index, "shotTypesBasis"],
      "Say whether the shot types are source-described or suggested",
    );
  }
  if (campaign.shotTypes.length === 0 && campaign.shotTypesBasis) {
    addBriefIssue(
      context,
      ["campaigns", index, "shotTypesBasis"],
      "shotTypesBasis needs at least one shot type",
    );
  }
}

function checkCampaigns(
  brief: CampaignResearchBrief,
  sourceUrls: ReadonlySet<string>,
  context: BriefContext,
): void {
  const campaignKeys = new Set<string>();
  for (const [index, campaign] of brief.campaigns.entries()) {
    const key = `${campaign.brand}\u0000${campaign.campaign}`;
    if (campaignKeys.has(key)) {
      addBriefIssue(
        context,
        ["campaigns", index],
        "Each campaign is listed once",
      );
    }
    campaignKeys.add(key);
    checkCampaignSources(campaign, index, sourceUrls, context);
    checkCampaignShotTypes(campaign, index, context);
  }
}

function checkRecommendations(
  brief: CampaignResearchBrief,
  sourceUrls: ReadonlySet<string>,
  context: BriefContext,
): void {
  const names = new Set<string>();
  for (const [index, recommendation] of brief.recommendations.entries()) {
    if (names.has(recommendation.name)) {
      addBriefIssue(
        context,
        ["recommendations", index, "name"],
        "Each recommendation has a unique name",
      );
    }
    names.add(recommendation.name);
    for (const [sourceIndex, url] of recommendation.sourceUrls.entries()) {
      if (!sourceUrls.has(url)) {
        addBriefIssue(
          context,
          ["recommendations", index, "sourceUrls", sourceIndex],
          `Recommendation source ${url} is not in sources`,
        );
      }
    }
  }
}

function validateCampaignBrief(
  brief: CampaignResearchBrief,
  context: BriefContext,
): void {
  const sourceUrls = checkBriefSources(brief, context);
  checkCampaigns(brief, sourceUrls, context);
  checkRecommendations(brief, sourceUrls, context);
}

/** One campaign a person selected. Selecting by brand alone is ambiguous when a brand ran several. */
export const CampaignSelectionEntrySchema = z
  .object({
    brand: ShortText(120),
    campaign: ShortText(200),
  })
  .strict();
export type CampaignSelectionEntry = z.infer<
  typeof CampaignSelectionEntrySchema
>;

export const CampaignSelectionSchema = z
  .object({
    campaigns: z.array(CampaignSelectionEntrySchema).min(1).max(10),
    recommendation: ShortText(120),
  })
  .strict();
export type CampaignSelection = z.infer<typeof CampaignSelectionSchema>;

/** The Planner fields a person gave; the research fills brief, campaignContext and keywords. */
export type CampaignPlanInput = Omit<
  ComposeShootPlanInput,
  | "brief"
  | "campaignContext"
  | "styleKeywords"
  | "productCategory"
  | "risks"
  | "mediaType"
  | "productRefs"
  | "brandDnaSummary"
> & {
  mediaType?: ComposeShootPlanInput["mediaType"];
  risks?: ComposeShootPlanInput["risks"];
  productCategory?: ComposeShootPlanInput["productCategory"];
};

export class CampaignHandoffError extends Error {
  override name = "CampaignHandoffError";
}

function visualEvidenceText(
  evidence: CampaignImageReference["visualEvidence"],
): string {
  switch (evidence) {
    case "image-url-only":
      return "direct URL observed in the source, not visually inspected";
    case "source-described":
      return "described by the source, not visually inspected";
    case "inspected":
      return "inspected with an image-viewing tool";
  }
}

function imageEvidence(
  image: CampaignImageReference | undefined,
  primaryUrl: string,
): string {
  if (!image) return "Image: none found";
  const details = [visualEvidenceText(image.visualEvidence)];
  // When the picture is from the campaign's primary source, that URL is already on the line; when
  // it comes from another source, keep the page and caption so the image stays traceable.
  if (image.pageUrl !== primaryUrl)
    details.push(`source page ${image.pageUrl}`);
  if (image.caption) details.push(`caption: ${image.caption}`);
  return `Image: ${image.url} (${details.join("; ")})`;
}

const unique = (values: readonly string[]) => [
  ...new Set(values.map((value) => value.trim()).filter(Boolean)),
];

function renderCampaignContext(
  brief: CampaignResearchBrief,
  campaigns: readonly CampaignReference[],
  gaps: readonly string[],
): string {
  const sources = new Map(brief.sources.map((source) => [source.url, source]));
  const lines = [
    `Campaign research brief, as of ${String(brief.asOf)}. Public-page research, not verified performance; public references are inspiration, not licensed assets. Confidence: ${String(brief.confidence)} - ${String(brief.confidenceReason)}`,
    "Selected campaigns:",
  ];
  for (const campaign of campaigns) {
    const primary = sources.get(campaign.sourceUrls[0]);
    if (!primary) {
      throw new CampaignHandoffError(
        `Selected campaign ${campaign.brand} has no source in the brief`,
      );
    }
    const extra =
      campaign.sourceUrls.length > 1
        ? ` (+${campaign.sourceUrls.length - 1} more source${campaign.sourceUrls.length > 2 ? "s" : ""} in the report)`
        : "";
    const season = campaign.season ?? "season unknown";
    const released = campaign.released
      ? `released ${campaign.released}`
      : "release date unknown";
    const image = imageEvidence(campaign.imageReferences[0], primary.url);
    const campaignGaps =
      campaign.gaps.length > 0 ? ` Gaps: ${campaign.gaps.join("; ")}` : "";
    lines.push(
      `- ${campaign.brand} - ${campaign.campaign} (${season}; ${released}). Source: ${primary.url} (retrieved ${primary.retrieved})${extra}. Evidence: ${primary.evidence} Confidence: ${campaign.confidence}. ${image}.${campaignGaps}`,
    );
  }
  if (gaps.length > 0) lines.push(`Gaps: ${gaps.join("; ")}`);
  return lines.join("\n");
}

function renderCampaignBrief(recommendation: CreativeRecommendation): string {
  const lines = [
    `Creative direction: ${recommendation.name}. Proposal from this research, not an observed fact. ${recommendation.rationale}`,
    `Shot types: ${recommendation.shotTypes.join(", ")}.`,
  ];
  if (recommendation.channelFit.length > 0) {
    lines.push(`Channel fit: ${recommendation.channelFit.join(", ")}.`);
  }
  lines.push(`Evidence: ${recommendation.sourceUrls.join(", ")}`);
  return lines.join("\n");
}

function overTextLimit(field: string, value: string): never | void {
  if (value.length > MAX_TEXT_LENGTH) {
    throw new CampaignHandoffError(
      `${field} is ${value.length} characters; the Planner accepts at most ${MAX_TEXT_LENGTH}. Select fewer campaigns or shorten the evidence; do not drop one silently.`,
    );
  }
}

type PlanMediaType = "photo" | "video" | "both";

function mediaTypeFor(plan: CampaignPlanInput): PlanMediaType | undefined {
  if (plan.mediaType) return plan.mediaType;
  const images = plan.imageCount !== undefined && plan.imageCount > 0;
  const videos = plan.videoCount !== undefined && plan.videoCount > 0;
  if (images && videos) return "both";
  if (images) return "photo";
  if (videos) return "video";
  return undefined;
}

type CampaignSelectionResult = {
  campaigns: CampaignReference[];
  recommendation: CreativeRecommendation;
};

function selectCampaignResearch(
  brief: CampaignResearchBrief,
  selection: CampaignSelection,
): CampaignSelectionResult {
  const keyOf = (brand: string, campaign: string) =>
    `${brand}\u0000${campaign}`;
  const selectedKeys = new Set(
    selection.campaigns.map((each) => keyOf(each.brand, each.campaign)),
  );
  const unknown = selection.campaigns.find(
    (each) =>
      !brief.campaigns.some(
        (campaign) =>
          campaign.brand === each.brand && campaign.campaign === each.campaign,
      ),
  );
  if (unknown) {
    throw new CampaignHandoffError(
      `The brief has no campaign "${unknown.brand} - ${unknown.campaign}". Available: ${brief.campaigns.map((campaign) => `${campaign.brand} - ${campaign.campaign}`).join("; ")}.`,
    );
  }
  const campaigns = brief.campaigns.filter((campaign) =>
    selectedKeys.has(keyOf(campaign.brand, campaign.campaign)),
  );
  const recommendation = brief.recommendations.find(
    (each) => each.name === selection.recommendation,
  );
  if (!recommendation) {
    throw new CampaignHandoffError(
      `The brief has no recommendation "${selection.recommendation}". Available: ${brief.recommendations.map((each) => each.name).join(", ")}.`,
    );
  }
  // A recommendation may only send evidence the selected campaigns actually contain; otherwise
  // selecting one campaign would leak another campaign's sources into the Planner's brief.
  const selectedSources = new Set(
    campaigns.flatMap((campaign) => campaign.sourceUrls),
  );
  const outside = unique(
    recommendation.sourceUrls.filter((url) => !selectedSources.has(url)),
  );
  if (outside.length > 0) {
    const unselectedOwners = brief.campaigns
      .filter(
        (campaign) =>
          !selectedKeys.has(keyOf(campaign.brand, campaign.campaign)),
      )
      .filter((campaign) =>
        campaign.sourceUrls.some((url) => outside.includes(url)),
      )
      .map((campaign) => `${campaign.brand} - ${campaign.campaign}`);
    throw new CampaignHandoffError(
      `Recommendation "${recommendation.name}" cites ${outside.join(", ")}, which ${unselectedOwners.length > 0 ? `belong to unselected campaigns (${unselectedOwners.join("; ")})` : "are not sources of the selected campaigns"}. Select those campaigns too or choose another direction; evidence outside the selection is not sent to the Planner.`,
    );
  }
  return { campaigns, recommendation };
}

type ResearchPlanFields = {
  campaignContext: string;
  briefText: string;
  styleKeywords: string[];
  gaps: string[];
};

function researchPlanFields(
  brief: CampaignResearchBrief,
  campaigns: readonly CampaignReference[],
  recommendation: CreativeRecommendation,
): ResearchPlanFields {
  const gaps = unique([
    ...brief.gaps,
    ...campaigns.flatMap((campaign) => campaign.gaps),
  ]);
  const campaignContext = renderCampaignContext(brief, campaigns, gaps);
  overTextLimit("campaignContext", campaignContext);
  const briefText = renderCampaignBrief(recommendation);
  overTextLimit("brief", briefText);
  return {
    campaignContext,
    briefText,
    styleKeywords: unique(recommendation.shotTypes).slice(0, MAX_TAGS),
    gaps,
  };
}

function handoffRisks(
  plan: CampaignPlanInput,
  gaps: readonly string[],
): string[] {
  const research = unique(gaps);
  if (research.length > MAX_RISKS) {
    throw new CampaignHandoffError(
      `Research gaps are ${research.length}; the Planner accepts at most ${MAX_RISKS} risks. Ask a narrower question or shorten the gaps; do not drop one silently.`,
    );
  }
  // Keep every research gap, then fill the remaining room with person-supplied risks.
  return unique([...research, ...(plan.risks ?? [])]).slice(0, MAX_RISKS);
}

/** productRefs and brandDnaSummary are tool-owned and read from trusted data, never from a caller. */
function stripToolOwnedFields(plan: CampaignPlanInput): CampaignPlanInput {
  const personPlan = { ...plan } as Record<string, unknown>;
  delete personPlan.productRefs;
  delete personPlan.brandDnaSummary;
  return personPlan as CampaignPlanInput;
}

function handoffRequest(
  plan: CampaignPlanInput,
  brief: CampaignResearchBrief,
  research: ResearchPlanFields,
): unknown {
  const personPlan = stripToolOwnedFields(plan);
  const mediaType = mediaTypeFor(personPlan);
  const productCategory =
    personPlan.productCategory ??
    (brief.category === "other" ? undefined : "clothing");
  const risks = handoffRisks(personPlan, research.gaps);
  return {
    ...personPlan,
    brief: research.briefText,
    campaignContext: research.campaignContext,
    styleKeywords: research.styleKeywords,
    ...(mediaType ? { mediaType } : {}),
    ...(productCategory ? { productCategory } : {}),
    ...(risks.length > 0 ? { risks } : {}),
  };
}

function parseHandoff(request: unknown): ComposeShootPlanInput {
  const parsed = ComposeShootPlanInputSchema.safeParse(request);
  if (!parsed.success) {
    throw new CampaignHandoffError(
      `The Planner rejected the handoff: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "request"}: ${issue.message}`).join("; ")}`,
    );
  }
  return parsed.data;
}

/**
 * Maps a structured campaign research brief and the person's selected direction into the request
 * the existing Planner accepts. It adds no plan facts of its own: it fills only the fields the
 * research owns (`brief`, `campaignContext`, `styleKeywords`) and derives `mediaType`, `risks` and
 * `productCategory` from what the person or the research already supplied. The result is parsed
 * against `ComposeShootPlanInputSchema`, so an over-long or contradictory handoff fails here rather
 * than reaching the Planner silently.
 */
export function campaignResearchToPlanInput(input: {
  brief: unknown;
  selection: unknown;
  plan: unknown;
}): ComposeShootPlanInput {
  const brief = CampaignResearchBriefSchema.parse(input.brief);
  const selection = CampaignSelectionSchema.parse(input.selection);
  if (!input.plan || typeof input.plan !== "object") {
    throw new CampaignHandoffError("A Planner request is required");
  }
  const plan = input.plan as CampaignPlanInput;
  const { campaigns, recommendation } = selectCampaignResearch(
    brief,
    selection,
  );
  const research = researchPlanFields(brief, campaigns, recommendation);
  return parseHandoff(handoffRequest(plan, brief, research));
}

// Kept here so the contract test can read the same tag bounds the Planner enforces.
export const CAMPAIGN_HANDOFF_LIMITS = Object.freeze({
  brief: MAX_TEXT_LENGTH,
  campaignContext: MAX_TEXT_LENGTH,
  styleKeywords: MAX_TAGS,
  risks: MAX_RISKS,
});
