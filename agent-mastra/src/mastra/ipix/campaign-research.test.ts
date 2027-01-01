import { expect, test } from "bun:test";
import { z } from "zod";
import {
  CampaignHandoffError,
  type CampaignPlanInput,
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
  brands: ["Coral & Salt", "Tide House", "Marlow Swim"],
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

test("a structured campaign brief maps to a valid draft_shoot_plan request and the existing Planner", async () => {
  const { mapped, campaignContext, briefText } = handoff();

  expect(ComposeShootPlanInputSchema.safeParse(mapped).success).toBe(true);
  expect(
    DraftRequestSchema.safeParse({ brand: "Coral & Salt", ...mapped }).success,
  ).toBe(true);

  // The research fills only the Planner fields it owns, within the Planner's limits.
  expect(campaignContext.length).toBeLessThanOrEqual(2000);
  expect(briefText.length).toBeLessThanOrEqual(2000);
  for (const brand of ["Coral & Salt", "Tide House", "Marlow Swim"]) {
    expect(campaignContext).toContain(brand);
  }
  // Unselected campaigns and their sources do not leak into the handoff.
  expect(campaignContext).not.toContain("Soluna");
  expect(campaignContext).not.toContain("Wavecrest");
  expect(campaignContext).not.toContain("https://soluna.example");
  // Source URLs, retrieval dates, evidence, confidence and gaps travel with the selected campaigns.
  expect(campaignContext).toContain("https://coralandsalt.example/summer-26");
  expect(campaignContext).toContain("retrieved 2026-12-31");
  expect(campaignContext).toContain("Image rights not granted");
  expect(campaignContext).toContain("Image: none found");
  expect(campaignContext).toContain(
    "https://cdn.marlows.example/img/portraits.jpg",
  );
  expect(campaignContext).toContain(
    "described by the source, not visually inspected",
  );
  expect(campaignContext).toContain("No performance, spend or engagement data");
  expect(campaignContext).toContain("not verified performance");

  // The selected direction and its shot types become the editable brief and style keywords.
  expect(briefText).toContain("Creative direction: Sunlit movement");
  expect(briefText).toContain("Proposal from this research");
  expect(briefText).toContain("Shot types: hero, movement, lifestyle");
  expect(briefText).toContain("Channel fit: instagram_feed, instagram_reel");
  expect(mapped.styleKeywords).toEqual(["hero", "movement", "lifestyle"]);
  // Only the person's own fields pass through; nothing is invented.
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

  const result = await composeShootPlan(mapped, readers, "model");
  // The existing Planner carries the research in the same campaignContext/brief fields.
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
  // Counts, channels, budget and shoot type come from the Planner's own rules.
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
  const unknownBrand = () =>
    campaignResearchToPlanInput({
      brief,
      selection: {
        brands: ["Brand That Is Not In The Brief"],
        recommendation: "Sunlit movement",
      },
      plan,
    });
  expect(unknownBrand).toThrow(CampaignHandoffError);
  expect(unknownBrand).toThrow("no campaign for brand");

  const unknownDirection = () =>
    campaignResearchToPlanInput({
      brief,
      selection: {
        brands: ["Coral & Salt"],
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
        brands: longBrief.campaigns.map((campaign) => campaign.brand),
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
