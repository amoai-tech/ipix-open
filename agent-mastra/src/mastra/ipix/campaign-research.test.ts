import { expect, test } from "bun:test";
import { z } from "zod";
import {
  CAMPAIGN_HANDOFF_LIMITS,
  CampaignHandoffError,
  type CampaignPlanInput,
  type CampaignResearchBrief,
  CampaignResearchBriefSchema,
  campaignResearchToPlanInput,
} from "./campaign-research";
import {
  AssistantPlanInputSchema,
  ComposeShootPlanInputSchema,
  composeShootPlan,
} from "./compose-shoot-plan";
import { fromFieldValues, toFieldValues } from "./plan-fields";

/**
 * A synthetic fixture, not a live research run: five made-up swimwear campaigns on reserved
 * .example domains. It pins the handoff shape, the Planner's acceptance of it and the form
 * round trip, without claiming any real campaign fact.
 */
const brief = {
  question: "Which recent swimwear campaigns should guide a Summer 26 launch?",
  asOf: "2026-12-31",
  category: "swimwear",
  answer:
    "Recent swimwear campaigns pair sunlit movement footage with clean studio heroes.",
  confidence: "Medium",
  confidenceReason:
    "Two official campaign pages and three publication articles were read; performance data and image rights were not found.",
  sources: [
    {
      url: "https://coralandsalt.example/summer-26",
      title: "Coral & Salt Summer 26 campaign",
      published: "2026-02-17",
      retrieved: "2026-12-31",
      evidence:
        "Official page describes a sunlit coastal campaign and a 17 February 2026 release.",
    },
    {
      url: "https://fashionweekly.example/coral-salt-summer-26",
      title: "Coral & Salt goes coastal",
      published: "2026-02-19",
      retrieved: "2026-12-31",
      evidence:
        "Article reports a beach setting and a cast of five, with a short movement film.",
    },
    {
      url: "https://tidehouse.example/campaigns/28",
      title: "Tide House campaign 28",
      retrieved: "2026-12-31",
      evidence:
        "Official page lists a studio campaign and a March 2026 release, without a date.",
    },
    {
      url: "https://marlows.example/summer26",
      title: "Marlow Swim Summer 26",
      published: "2026-03-04",
      retrieved: "2026-12-31",
      evidence:
        "Campaign page describes editorial portraits against a plain backdrop.",
    },
    {
      url: "https://soluna.example/campaign",
      title: "Soluna campaign",
      retrieved: "2026-12-31",
      evidence: "Landing page shows one product image and no campaign copy.",
    },
    {
      url: "https://wavecrest.example/ss26",
      title: "Wavecrest SS26",
      published: "2026-01-20",
      retrieved: "2026-12-31",
      evidence: "Lookbook page lists ten looks but no campaign credits.",
    },
  ],
  campaigns: [
    {
      brand: "Coral & Salt",
      campaign: "Summer 26",
      season: "Summer 2026",
      released: "2026-02-17",
      sourceUrls: [
        "https://coralandsalt.example/summer-26",
        "https://fashionweekly.example/coral-salt-summer-26",
      ],
      imageReferences: [
        {
          url: "https://cdn.coralandsalt.example/img/summer-26-hero.jpg",
          pageUrl: "https://coralandsalt.example/summer-26",
          caption: "Campaign hero image",
          visualEvidence: "image-url-only",
        },
      ],
      shotTypes: ["hero", "movement", "lifestyle"],
      shotTypesBasis: "source-described",
      confidence: "High",
      gaps: [
        "Image rights not granted; campaign references are inspiration only.",
      ],
    },
    {
      brand: "Tide House",
      campaign: "Campaign 28",
      sourceUrls: ["https://tidehouse.example/campaigns/28"],
      shotTypes: ["ecommerce", "detail"],
      shotTypesBasis: "suggested",
      confidence: "Medium",
      gaps: [
        "Release date is not given; image evidence not available.",
        "No visual description on the official page.",
      ],
    },
    {
      brand: "Marlow Swim",
      campaign: "Summer 26",
      season: "Summer 2026",
      released: "2026-03-04",
      sourceUrls: ["https://marlows.example/summer26"],
      imageReferences: [
        {
          url: "https://cdn.marlows.example/img/portraits.jpg",
          pageUrl: "https://marlows.example/summer26",
          caption: "Editorial portrait",
          visualEvidence: "source-described",
        },
      ],
      shotTypes: ["editorial"],
      shotTypesBasis: "source-described",
      confidence: "Medium",
      gaps: ["Credits and media spend not found."],
    },
    {
      brand: "Soluna",
      campaign: "Soluna campaign",
      sourceUrls: ["https://soluna.example/campaign"],
      shotTypes: ["ecommerce"],
      shotTypesBasis: "suggested",
      confidence: "Low",
      gaps: ["No campaign copy found.", "Image evidence not available."],
    },
    {
      brand: "Wavecrest",
      campaign: "SS26",
      season: "SS26",
      released: "2026-01-20",
      sourceUrls: ["https://wavecrest.example/ss26"],
      shotTypes: ["lifestyle"],
      shotTypesBasis: "suggested",
      confidence: "Low",
      gaps: ["No campaign credits found."],
    },
  ],
  recommendations: [
    {
      name: "Sunlit movement",
      shotTypes: ["hero", "movement", "lifestyle"],
      rationale:
        "Pairs a strong campaign hero with short movement and lifestyle clips, as the Coral & Salt coverage describes.",
      channelFit: ["instagram_feed", "instagram_reel"],
      sourceUrls: [
        "https://coralandsalt.example/summer-26",
        "https://fashionweekly.example/coral-salt-summer-26",
      ],
    },
    {
      name: "Coastal editorial",
      shotTypes: ["editorial", "group"],
      rationale:
        "Leans on portrait-led editorial framing reported by Marlow Swim.",
      channelFit: ["instagram_feed", "pinterest"],
      sourceUrls: ["https://marlows.example/summer26"],
    },
    {
      name: "Studio colour",
      shotTypes: ["ecommerce", "detail", "flat_lay"],
      rationale:
        "Turns product and detail shots into a clean studio set for store and feed.",
      channelFit: ["shopify", "instagram_feed"],
      sourceUrls: ["https://tidehouse.example/campaigns/28"],
    },
  ],
  gaps: [
    "No performance, spend or engagement data was found for any campaign.",
    "Some official pages refused direct image access, so text-only evidence is marked.",
  ],
};

const selection = {
  campaigns: [
    { brand: "Coral & Salt", campaign: "Summer 26" },
    { brand: "Tide House", campaign: "Campaign 28" },
    { brand: "Marlow Swim", campaign: "Summer 26" },
  ],
  recommendation: "Sunlit movement",
};

const plan = {
  channels: ["instagram_feed", "instagram_reel"],
  shootName: "Summer 26 swim launch",
  objective: "Launch the Summer 26 swim collection",
  imageCount: 30,
  videoCount: 5,
  crewCount: 2,
  studioType: "rental",
  currency: "USD",
  budgetCeiling: 5000,
} satisfies CampaignPlanInput;

const readers = {
  loadChannelSpecs: () => Promise.resolve(new Map()),
  loadTrustedShotReferences: () =>
    Promise.resolve([
      {
        id: "00000000-0000-4000-8000-000000000001",
        angle: "Front",
        description: "Full outfit",
        channelFit: ["instagram_feed", "instagram_reel"],
      },
    ]),
};

// What the draft_shoot_plan tool accepts: AssistantPlanInputSchema less the fields the tool
// reads itself, plus brand. Pinned to supabase/functions/mcp/draft.ts RequestSchema.
const DraftRequestSchema = z
  .strictObject(AssistantPlanInputSchema.shape)
  .omit({ productRefs: true, brandDnaSummary: true })
  .extend({ brand: z.string().trim().min(1).max(200) });

function handoff() {
  const mapped = campaignResearchToPlanInput({ brief, selection, plan });
  const { campaignContext, brief: briefText } = mapped;
  if (!campaignContext || !briefText) {
    throw new Error(
      "The handoff is missing the research campaignContext or brief",
    );
  }
  return { mapped, campaignContext, briefText };
}

test("a structured campaign brief becomes a valid draft_shoot_plan request", () => {
  const { mapped, campaignContext, briefText } = handoff();
  expect(ComposeShootPlanInputSchema.safeParse(mapped).success).toBe(true);
  expect(
    DraftRequestSchema.safeParse({ brand: "Coral & Salt", ...mapped }).success,
  ).toBe(true);
  expect(campaignContext.length).toBeLessThanOrEqual(2000);
  expect(briefText.length).toBeLessThanOrEqual(2000);
  expect(mapped.styleKeywords).toEqual(["hero", "movement", "lifestyle"]);
  expect(mapped).toMatchObject({
    channels: ["instagram_feed", "instagram_reel"],
    shootName: "Summer 26 swim launch",
    objective: "Launch the Summer 26 swim collection",
    imageCount: 30,
    videoCount: 5,
    crewCount: 2,
    studioType: "rental",
    currency: "USD",
    budgetCeiling: 5000,
    mediaType: "both",
    productCategory: "clothing",
  });
  expect(mapped.risks).toContain(
    "Image rights not granted; campaign references are inspiration only.",
  );
});

test("the campaign context stays source-linked, selected and explicit about gaps", () => {
  const { campaignContext, briefText } = handoff();
  for (const brand of ["Coral & Salt", "Tide House", "Marlow Swim"]) {
    expect(campaignContext).toContain(brand);
  }
  for (const absent of ["Soluna", "Wavecrest", "https://soluna.example"]) {
    expect(campaignContext).not.toContain(absent);
  }
  for (const expected of [
    "https://coralandsalt.example/summer-26",
    "retrieved 2026-12-31",
    "Image rights not granted",
    "Image: none found",
    "https://cdn.marlows.example/img/portraits.jpg",
    "described by the source, not visually inspected",
    "No performance, spend or engagement data",
    "not verified performance",
  ]) {
    expect(campaignContext).toContain(expected);
  }
  for (const expected of [
    "Creative direction: Sunlit movement",
    "Proposal from this research",
    "Shot types: hero, movement, lifestyle",
    "Channel fit: instagram_feed, instagram_reel",
  ]) {
    expect(briefText).toContain(expected);
  }
});

test("the existing Planner carries the campaign research in campaignContext and brief", async () => {
  const { mapped, campaignContext, briefText } = handoff();
  const result = await composeShootPlan(mapped, readers, "model");
  expect(result.campaignContext).toEqual({
    status: "assumed",
    source: "model",
    value: campaignContext,
  });
  expect(result.brief).toEqual({
    status: "assumed",
    source: "model",
    value: briefText,
  });
  expect(result.objective).toMatchObject({
    status: "assumed",
    value: "Launch the Summer 26 swim collection",
  });
  expect(result.risks).toContain(
    "Image rights not granted; campaign references are inspiration only.",
  );
  expect(
    result.deliverablesResult.deliverables.map((d) => [d.channel, d.quantity]),
  ).toEqual([
    ["instagram_feed", 30],
    ["instagram_reel", 5],
  ]);
  expect(result.deliverablesResult.totalAssets).toBe(35);
  expect(result.shootTypeResult.shootType).toBe("campaign");
  expect(result.budgetCeiling).toBe(5000);
  expect(result.budgetResult.total).toBe(4435);
  expect(result.budgetResult.total).toBeLessThan(5000);
  // Production fields the person did not give stay missing for them to fill, never invented.
  expect(result.status).toBe("needs_input");
  expect(result.location).toEqual({ status: "needs_input" });
});

test("the campaign handoff survives the editable form and the review round trip", async () => {
  const { mapped, campaignContext, briefText } = handoff();
  const values = toFieldValues(mapped);

  // The in-chat form and the review page build from the same field values.
  expect(values.campaignContext).toBe(campaignContext);
  expect(values.brief).toBe(briefText);
  expect(values.styleKeywords).toBe("hero\nmovement\nlifestyle");
  expect(values.imageCount).toBe("30");
  expect(values.videoCount).toBe("5");
  expect(values.budgetCeiling).toBe("5000");
  expect(values.currency).toBe("USD");

  const { request, problems } = fromFieldValues(values);
  expect(problems).toEqual([]);
  expect(request.campaignContext).toBe(campaignContext);
  expect(request.brief).toBe(briefText);
  expect(request.styleKeywords).toEqual(["hero", "movement", "lifestyle"]);

  // Review re-composes as the person, using the same Planner and campaignContext/brief path.
  const sent = ComposeShootPlanInputSchema.parse(request);
  const reviewed = await composeShootPlan(sent, readers, "operator");
  expect(reviewed.campaignContext).toEqual({
    status: "confirmed",
    source: "operator",
    value: campaignContext,
  });
  expect(reviewed.brief).toEqual({
    status: "confirmed",
    source: "operator",
    value: briefText,
  });
  expect(reviewed.budgetCeiling).toBe(5000);
  expect(reviewed.status).toBe("needs_input");
});

test("a brief without read sources, retrieval dates or campaign-linked images is refused", () => {
  const missingSource = structuredClone(brief);
  missingSource.campaigns[0].sourceUrls = [];
  expect(CampaignResearchBriefSchema.safeParse(missingSource).success).toBe(
    false,
  );

  const unlistedSource = structuredClone(brief);
  unlistedSource.campaigns[0].sourceUrls = ["https://not-read.example/page"];
  expect(CampaignResearchBriefSchema.safeParse(unlistedSource).success).toBe(
    false,
  );

  const undatedSource = structuredClone(brief);
  delete (undatedSource.sources[0] as { retrieved?: string }).retrieved;
  expect(CampaignResearchBriefSchema.safeParse(undatedSource).success).toBe(
    false,
  );

  const unlinkedImage = structuredClone(brief);
  (
    unlinkedImage.campaigns[0] as {
      imageReferences: { pageUrl: string }[];
    }
  ).imageReferences[0].pageUrl = "https://another-page.example/campaign";
  expect(CampaignResearchBriefSchema.safeParse(unlinkedImage).success).toBe(
    false,
  );

  const unknownShot = structuredClone(brief);
  (unknownShot.campaigns[0] as { shotTypes: string[] }).shotTypes = [
    "lookbook",
  ];
  expect(CampaignResearchBriefSchema.safeParse(unknownShot).success).toBe(
    false,
  );

  const unsourcedCampaign = structuredClone(brief);
  unsourcedCampaign.sources = unsourcedCampaign.sources.filter(
    (source) => !source.url.includes("marlows"),
  );
  expect(CampaignResearchBriefSchema.safeParse(unsourcedCampaign).success).toBe(
    false,
  );
});

test("selection and size errors fail loudly instead of dropping or truncating research", () => {
  const unknownCampaign = () =>
    campaignResearchToPlanInput({
      brief,
      selection: {
        campaigns: [{ brand: "Brand That Is Not In The Brief", campaign: "X" }],
        recommendation: "Sunlit movement",
      },
      plan,
    });
  expect(unknownCampaign).toThrow(CampaignHandoffError);
  expect(unknownCampaign).toThrow("no campaign");

  const unknownDirection = () =>
    campaignResearchToPlanInput({
      brief,
      selection: {
        campaigns: [{ brand: "Coral & Salt", campaign: "Summer 26" }],
        recommendation: "Direction Not Researched",
      },
      plan,
    });
  expect(unknownDirection).toThrow(CampaignHandoffError);
  expect(unknownDirection).toThrow("no recommendation");

  // Selecting every campaign with long evidence exceeds the Planner's 2,000-char context limit.
  const longBrief = structuredClone(brief);
  for (const source of longBrief.sources)
    source.evidence = "Evidence ".repeat(55).trim();
  const tooLong = () =>
    campaignResearchToPlanInput({
      brief: longBrief,
      selection: {
        campaigns: longBrief.campaigns.map((campaign) => ({
          brand: campaign.brand,
          campaign: campaign.campaign,
        })),
        recommendation: "Sunlit movement",
      },
      plan,
    });
  expect(tooLong).toThrow(CampaignHandoffError);
  expect(tooLong).toThrow("at most 2000");

  // A missing channel is the Planner's refusal, not an invented channel.
  expect(() =>
    campaignResearchToPlanInput({
      brief,
      selection,
      plan: { ...plan, channels: [] },
    }),
  ).toThrow();
});

test("a selection takes one campaign of a multi-campaign brand, not every campaign of the brand", () => {
  const multi = structuredClone(brief) as unknown as CampaignResearchBrief;
  multi.sources.push({
    url: "https://coralandsalt.example/spring-26",
    title: "Coral & Salt Spring 26 campaign",
    published: "2025-11-10",
    retrieved: "2026-12-31",
    evidence: "Official page describes a spring studio campaign.",
  });
  multi.campaigns.push({
    brand: "Coral & Salt",
    campaign: "Spring 26",
    season: "Spring 2026",
    released: "2025-11-10",
    sourceUrls: ["https://coralandsalt.example/spring-26"],
    imageReferences: [],
    shotTypes: ["editorial"],
    shotTypesBasis: "source-described",
    confidence: "Medium",
    gaps: ["Spring image evidence not available."],
  });
  const mapped = campaignResearchToPlanInput({
    brief: multi,
    selection: {
      campaigns: [{ brand: "Coral & Salt", campaign: "Summer 26" }],
      recommendation: "Sunlit movement",
    },
    plan,
  });
  expect(mapped.campaignContext).toContain("Coral & Salt - Summer 26");
  expect(mapped.campaignContext).not.toContain("Coral & Salt - Spring 26");
  expect(mapped.campaignContext).not.toContain("spring-26");
});

test("a direction citing an unselected campaign is refused instead of sending its evidence", () => {
  const unselected = () =>
    campaignResearchToPlanInput({
      brief,
      selection: {
        campaigns: [{ brand: "Coral & Salt", campaign: "Summer 26" }],
        recommendation: "Coastal editorial",
      },
      plan,
    });
  expect(unselected).toThrow(CampaignHandoffError);
  expect(unselected).toThrow("Marlow Swim - Summer 26");
  expect(unselected).toThrow("evidence outside the selection");
});

test("a brief with duplicate recommendation names is refused, so a direction resolves to one proposal", () => {
  const duplicate = structuredClone(brief);
  duplicate.recommendations[1].name = duplicate.recommendations[0].name;
  const parsed = CampaignResearchBriefSchema.safeParse(duplicate);
  expect(parsed.success).toBe(false);
  if (!parsed.success) {
    expect(parsed.error.issues.map((issue) => issue.message)).toContain(
      "Each recommendation has a unique name",
    );
  }
});

test("research gaps keep their place in risks when person-supplied risks fill the cap", () => {
  const personRisks = Array.from(
    { length: CAMPAIGN_HANDOFF_LIMITS.risks + 5 },
    (_, index) => `Person risk ${index + 1}`,
  );
  const mapped = campaignResearchToPlanInput({
    brief,
    selection,
    plan: { ...plan, risks: personRisks },
  });
  expect(mapped.risks).toHaveLength(CAMPAIGN_HANDOFF_LIMITS.risks);
  const selected = brief.campaigns.filter((campaign) =>
    selection.campaigns.some(
      (each) =>
        each.brand === campaign.brand && each.campaign === campaign.campaign,
    ),
  );
  for (const gap of [
    ...brief.gaps,
    ...selected.flatMap((campaign) => campaign.gaps),
  ]) {
    expect(mapped.risks).toContain(gap);
  }
  // The remaining room goes to person-supplied risks.
  expect(mapped.risks).toContain("Person risk 1");
});

test("more research gaps than the Planner's risk cap is refused rather than truncated", () => {
  const compact = {
    question: "Q",
    asOf: "2026-12-31",
    category: "fashion",
    answer: "A",
    confidence: "Low",
    confidenceReason: "R",
    sources: [1, 2, 3].map((n) => ({
      url: `https://a.example/${n}`,
      title: `T${n}`,
      retrieved: "2026-12-31",
      evidence: `E${n}`,
    })),
    campaigns: [1, 2, 3].map((n) => ({
      brand: `B${n}`,
      campaign: `C${n}`,
      sourceUrls: [`https://a.example/${n}`],
      imageReferences: [],
      shotTypes: ["hero"],
      shotTypesBasis: "source-described",
      confidence: "Low",
      gaps: Array.from({ length: 20 }, (_, index) => `g${n}-${index}`),
    })),
    recommendations: [
      {
        name: "Direction",
        shotTypes: ["hero"],
        rationale: "Rationale",
        channelFit: [],
        sourceUrls: ["https://a.example/1"],
      },
    ],
    gaps: [],
  };
  const run = () =>
    campaignResearchToPlanInput({
      brief: compact,
      selection: {
        campaigns: [
          { brand: "B1", campaign: "C1" },
          { brand: "B2", campaign: "C2" },
          { brand: "B3", campaign: "C3" },
        ],
        recommendation: "Direction",
      },
      plan,
    });
  expect(run).toThrow(CampaignHandoffError);
  expect(run).toThrow("Research gaps are 60");
});

test("tool-owned productRefs and brandDnaSummary cannot reach the strict draft_shoot_plan request", () => {
  const tainted = {
    ...plan,
    productRefs: [{ productId: "p", name: "Made-up product" }],
    brandDnaSummary: "Untrusted summary",
  };
  const mapped = campaignResearchToPlanInput({
    brief,
    selection,
    plan: tainted,
  });
  expect("productRefs" in mapped).toBe(false);
  expect("brandDnaSummary" in mapped).toBe(false);
  expect(
    DraftRequestSchema.safeParse({ brand: "Coral & Salt", ...mapped }).success,
  ).toBe(true);
});

test("campaign context keeps the image source page and caption when it is not the primary source", () => {
  const multi = structuredClone(brief) as unknown as CampaignResearchBrief;
  const coral = multi.campaigns[0];
  coral.imageReferences[0].pageUrl = coral.sourceUrls[1];
  const mapped = campaignResearchToPlanInput({
    brief: multi,
    selection: {
      campaigns: [{ brand: "Coral & Salt", campaign: "Summer 26" }],
      recommendation: "Sunlit movement",
    },
    plan,
  });
  expect(mapped.campaignContext).toContain(
    "https://cdn.coralandsalt.example/img/summer-26-hero.jpg",
  );
  expect(mapped.campaignContext).toContain(
    "source page https://fashionweekly.example/coral-salt-summer-26",
  );
  expect(mapped.campaignContext).toContain("caption: Campaign hero image");
});
