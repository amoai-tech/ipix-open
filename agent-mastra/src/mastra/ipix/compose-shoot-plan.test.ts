import { expect, test } from "bun:test";
import { z } from "zod";
import { brandDnaFrom, brandDnaSummary } from "./brand-dna";
import {
  type ComposeShootPlanInput,
  ComposeShootPlanInputSchema,
  composeShootPlan,
} from "./compose-shoot-plan";
import { fromFieldValues, toFieldValues } from "./plan-fields";
import { ShootPlanSchema } from "./plan-schema";
import {
  type ChannelSpec,
  estimateShootBudget,
  GenerateShotListDraftInputSchema,
  generateShotListDraft,
  TrustedReferenceShotTypeSchema,
} from "./planning";
import { planningTool } from "./planning-tool";
import {
  AssumptionSchema,
  MAX_PLAN_WARNINGS,
  MAX_PROJECTED_SHOTS,
  MAX_TAGS,
  MAX_TEXT_LENGTH,
  MAX_TRUSTED_REFERENCES,
} from "./planning-types";
import { MAX_PRODUCT_REFS, ProductRefSchema } from "./product-ref";
import { buildShotListFromReferences } from "./shot-list-from-references";

const input = {
  channels: ["shopify" as const],
  shootType: "ecommerce_pdp" as const,
  objective: "Launch a six-look fashion collection",
  productNames: ["Look 1", "Look 2", "Look 3", "Look 4", "Look 5", "Look 6"],
  crewCount: 3,
  studioType: "rental" as const,
  shootDays: 1,
  currency: "USD" as const,
};
const loadChannelSpecs = () => Promise.resolve(new Map());

test("six-look draft reuses sourced shots, estimated budget and explicit gaps", async () => {
  const plan = await composeShootPlan(input, {
    loadChannelSpecs,
    loadTrustedShotReferences: () =>
      Promise.resolve([
        {
          id: "00000000-0000-4000-8000-000000000001",
          angle: "Front",
          description: "Full outfit",
          channelFit: ["shopify_pdp"],
        },
      ]),
  });
  expect(ShootPlanSchema.safeParse(plan).success).toBe(true);
  expect(plan.deliverablesResult.totalAssets).toBeGreaterThan(0);
  expect(plan.shotListResult?.totalShots).toBeGreaterThan(0);
  expect(plan.shotListResult?.status).toBe("needs_input");
  expect(plan.missingInputs).toContain(
    "Requested look 6 (Look 6) has no sourced shot",
  );
  expect(
    plan.referencesUsed.every(
      (ref) => ref.id === "00000000-0000-4000-8000-000000000001",
    ),
  ).toBe(true);
  expect(plan.budgetResult.total).toBeGreaterThan(0);
  expect(plan.status).toBe("needs_input");
  expect(plan.location.status).toBe("needs_input");
  console.log(
    "Synthetic six-look draft:",
    JSON.stringify({
      assets: plan.deliverablesResult.totalAssets,
      shots: plan.shotListResult?.totalShots,
      estimate: plan.budgetResult.total,
      currency: plan.budgetResult.currency,
      status: plan.status,
    }),
  );
});

test("missing trusted references produce no fabricated shots or complete budget", async () => {
  const plan = await composeShootPlan(input, {
    loadChannelSpecs,
    loadTrustedShotReferences: () => Promise.resolve([]),
  });
  expect(plan.status).toBe("needs_input");
  expect(plan.shotListResult).toBeNull();
  expect(plan.budgetResult.status).toBe("needs_input");
  expect(plan.referencesUsed).toEqual([]);
});

test("one named look with compatible sourced shots does not report a look gap", async () => {
  const plan = await composeShootPlan(
    { ...input, productNames: ["Look 1"] },
    {
      loadChannelSpecs,
      loadTrustedShotReferences: () =>
        Promise.resolve([
          {
            id: "00000000-0000-4000-8000-000000000001",
            angle: "Front",
            description: "Full outfit",
            channelFit: ["shopify_pdp"],
          },
        ]),
    },
  );
  expect(plan.shotListResult?.status).toBe("ok");
  expect(
    plan.missingInputs.some((message) =>
      message.includes("has no sourced shot"),
    ),
  ).toBe(false);
});

const fixtureReaders = {
  loadChannelSpecs,
  loadTrustedShotReferences: () =>
    Promise.resolve([
      {
        id: "00000000-0000-4000-8000-000000000001",
        angle: "Front",
        description: "Full outfit",
        channelFit: ["shopify_pdp"],
      },
    ]),
};

const completeRequest: ComposeShootPlanInput = {
  ...input,
  channels: ["shopify"],
  shootType: "ecommerce_pdp",
  shootName: "Summer denim",
  productNames: undefined,
  mediaType: "photo",
  location: "Studio A",
  lighting: "Softboxes",
  setBackground: "White",
  talent: "One model",
  crew: "Photographer and stylist",
  studio: "Rental studio",
  equipment: "Camera kit",
  scheduleStartDate: "2027-01-10",
  scheduleEndDate: "2027-01-10",
};

const referenceFor = (
  index: number,
  overrides: {
    id?: string;
    tags?: string[] | null;
    channelFit?: string[];
  } = {},
) => ({
  id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  angle: "Front",
  description: `Outfit ${index + 1}`,
  channelFit: ["shopify_pdp"],
  ...overrides,
});

test("preserves the explicit name and brief required by the existing save contract", async () => {
  const plan = await composeShootPlan(
    { ...input, shootName: "Summer denim", brief: "Five studio looks" },
    fixtureReaders,
  );
  expect(plan.shootName).toEqual({
    status: "confirmed",
    value: "Summer denim",
    source: "operator",
  });
  expect(plan.brief).toEqual({
    status: "confirmed",
    value: "Five studio looks",
    source: "operator",
  });
});

test("unknown shoot name is a gap, not a fabricated confirmed value", async () => {
  const plan = await composeShootPlan(input, fixtureReaders);
  expect(plan.shootName).toEqual({ status: "needs_input" });
  expect(plan.missingInputs).toContain("shootName");
});

test("explicit shoot type removes stale recommendation gaps", async () => {
  const plan = await composeShootPlan(
    { ...input, channels: ["shopify"] },
    fixtureReaders,
  );
  expect(plan.shootTypeResult.candidates).toEqual(["ecommerce_pdp"]);
  expect(plan.shootTypeResult.missingInputs).toEqual([]);
});

test("budget post-production uses the actual planned asset count", async () => {
  const plan = await composeShootPlan(input, fixtureReaders);
  const rate = plan.budgetResult.assumptions.find(
    (a) => a.key === "postPerAsset",
  )?.value;
  expect(typeof rate).toBe("number");
  expect(plan.budgetResult.post).toBe(
    plan.deliverablesResult.totalAssets * Number(rate),
  );
});

test("five sourced shots cover five named looks regardless of deliverable lines", async () => {
  const plan = await composeShootPlan(
    { ...input, productNames: input.productNames.slice(0, 5) },
    fixtureReaders,
  );
  expect(plan.shotListResult?.totalShots).toBe(5);
  expect(plan.shotListResult?.status).toBe("ok");
  expect(plan.shotListResult?.shots.map((s) => s.notes)).toEqual(
    input.productNames.slice(0, 5).map((n) => `Product: ${n}`),
  );
});

test("blank look names fail validation before readers run", async () => {
  let reads = 0;
  await expect(
    composeShootPlan(
      { ...input, productNames: [" "] },
      {
        loadChannelSpecs: () => {
          reads++;
          return Promise.resolve(new Map());
        },
        loadTrustedShotReferences: () => {
          reads++;
          return Promise.resolve([]);
        },
      },
    ),
  ).rejects.toThrow();
  expect(reads).toBe(0);
});

test("rejects invalid or reversed schedule dates before reference reads", async () => {
  let reads = 0;
  const readers = {
    loadChannelSpecs: () => {
      reads++;
      return Promise.resolve(new Map());
    },
    loadTrustedShotReferences: () => {
      reads++;
      return Promise.resolve([]);
    },
  };
  for (const [start, end] of [
    ["tomorrow", "2027-01-10"],
    ["2027-02-30", "2027-03-01"],
    ["0000-01-01", "2027-03-01"],
    ["2027-01-11", "2027-01-10"],
  ]) {
    await expect(
      composeShootPlan(
        { ...input, scheduleStartDate: start, scheduleEndDate: end },
        readers,
      ),
    ).rejects.toThrow();
  }
  expect(reads).toBe(0);
});

test("valid dates are confirmed and a partial schedule stays a gap", async () => {
  const plan = await composeShootPlan(
    {
      ...input,
      scheduleStartDate: "2027-01-10",
      scheduleEndDate: "2027-01-10",
    },
    fixtureReaders,
  );
  expect(plan.schedule).toEqual({
    status: "confirmed",
    value: { startDate: "2027-01-10", endDate: "2027-01-10", notes: undefined },
    source: "operator",
  });
  expect(
    ShootPlanSchema.safeParse({
      ...plan,
      schedule: {
        status: "confirmed",
        value: { startDate: "2027-01-11", endDate: "2027-01-10" },
        source: "operator",
      },
    }).success,
  ).toBe(false);
  const partial = await composeShootPlan(
    { ...input, scheduleStartDate: "2027-01-10" },
    fixtureReaders,
  );
  expect(partial.schedule).toEqual({ status: "needs_input" });
  expect(partial.missingInputs).toContain("schedule");
});

test("legacy drafts missing name and brief normalize without pretending to be complete", async () => {
  const plan = await composeShootPlan(input, fixtureReaders);
  const legacy: Partial<typeof plan> = { ...plan };
  delete legacy.shootName;
  delete legacy.brief;
  const restored = ShootPlanSchema.parse({
    ...legacy,
    status: "complete",
    missingInputs: [],
  });
  expect(restored.shootName).toEqual({ status: "needs_input" });
  expect(restored.brief).toEqual({ status: "needs_input" });
  expect(restored.status).toBe("needs_input");
  expect(restored.missingInputs).toContain("shootName");
});

test("a missing optional brief does not add a required input", async () => {
  const plan = await composeShootPlan(
    { ...input, shootName: "Summer denim" },
    fixtureReaders,
  );
  expect(plan.brief).toEqual({ status: "needs_input" });
  expect(plan.missingInputs).not.toContain("brief");
});

test("product identities remain strict and bounded independently of names", () => {
  const ref = {
    provider: "shopify",
    providerProductId: "product-123",
    providerVariantId: "variant-456",
    title: "Denim jacket",
    imageUrl: "https://example.com/jacket.jpg",
  };
  expect(ProductRefSchema.parse(ref)).toEqual(ref);
  for (const invalid of [
    { ...ref, provider: "" },
    { ...ref, providerProductId: " " },
    { ...ref, providerVariantId: " " },
    { ...ref, title: " " },
    { ...ref, variantTitle: " " },
    { ...ref, sku: " " },
    { ...ref, providerProductId: undefined },
    { ...ref, imageUrl: "not-a-url" },
    { ...ref, unexpected: "metadata" },
  ]) {
    expect(ProductRefSchema.safeParse(invalid).success).toBe(false);
  }
  expect(
    ComposeShootPlanInputSchema.safeParse({
      ...input,
      productRefs: Array(MAX_PRODUCT_REFS).fill(ref),
    }).success,
  ).toBe(true);
  expect(
    ComposeShootPlanInputSchema.safeParse({
      ...input,
      productRefs: Array(MAX_PRODUCT_REFS + 1).fill(ref),
    }).success,
  ).toBe(false);
});

test("the plan rejects invalid storage references and deliverable links", async () => {
  const plan = await composeShootPlan(input, fixtureReaders);
  if (!plan.shotListResult) throw new Error("fixture must have shots");
  const [first, ...rest] = plan.shotListResult.shots;
  if (!first) throw new Error("fixture must have a first shot");
  for (const shot of [
    { ...first, referenceId: "not-a-uuid" },
    { ...first, deliverableIds: ["wrong-id"] },
    { ...first, deliverableIds: ["d-999"] },
  ]) {
    expect(
      ShootPlanSchema.safeParse({
        ...plan,
        shotListResult: { ...plan.shotListResult, shots: [shot, ...rest] },
      }).success,
    ).toBe(false);
  }
});

test("shoot type ties and reference-based channel formats remain deterministic", async () => {
  const tied = await composeShootPlan(
    { ...input, shootType: undefined },
    fixtureReaders,
  );
  expect(tied.shootTypeResult.status).toBe("needs_input");
  expect(tied.shootTypeResult.candidates).toEqual([
    "ecommerce_pdp",
    "packshot",
  ]);
  const withSpec = await composeShootPlan(
    { ...input, shootType: undefined, brief: "product detail" },
    {
      ...fixtureReaders,
      loadChannelSpecs: () =>
        Promise.resolve(
          new Map([
            [
              "shopify",
              {
                aspectRatioLabel: "4:5",
                acceptedFormat: "JPG",
                backgroundRequired: "pure_white",
              },
            ],
          ]),
        ),
    },
  );
  expect(withSpec.shootTypeResult.shootType).toBe("ecommerce_pdp");
  expect(withSpec.deliverablesResult.deliverables[0]?.format).toBe(
    "4:5 JPG white-bg",
  );
  expect(withSpec.deliverablesResult.totalAssets).toBe(12);
  expect(
    ShootPlanSchema.safeParse({
      ...withSpec,
      shootTypeResult: { ...withSpec.shootTypeResult, shootType: "unknown" },
    }).success,
  ).toBe(false);
  expect(
    ShootPlanSchema.safeParse({
      ...withSpec,
      deliverablesResult: {
        ...withSpec.deliverablesResult,
        deliverables: [
          {
            ...withSpec.deliverablesResult.deliverables[0],
            channel: "unknown",
          },
        ],
      },
    }).success,
  ).toBe(false);
});

test("Maaji model draft records tied shoot type, reduced coverage and the actual 4,590 USD estimate", async () => {
  const request = {
    ...input,
    channels: ["shopify", "instagram_feed"] as const,
    shootName: "Maaji",
    brief: "Six looks for Shopify and Instagram",
    budgetCeiling: 5000,
  };
  const draft = await composeShootPlan(
    { ...request, channels: [...request.channels] },
    fixtureReaders,
    "model",
  );
  // The model-supplied shootType (ecommerce_pdp) is only a suggestion. The
  // independent recommender ties across five types for this two-channel
  // request, so no shoot type is confirmed and packshot quantity bonuses do
  // not apply. Actual deterministic result: 20 assets, 4 sourced Shopify
  // shots, missing looks 5 and 6, missing instagram_feed coverage, and
  // USD 4,590 (12 assets would have been the operator-confirmed packshot
  // path, giving 22 assets / 5 shots / USD 4,680).
  expect(draft.shootTypeResult.status).toBe("needs_input");
  expect(draft.shootTypeResult.candidates).toEqual([
    "ecommerce_pdp",
    "editorial",
    "lookbook",
    "campaign",
    "packshot",
  ]);
  expect(draft.shootTypeResult.shootType).toBeUndefined();
  expect(draft.warnings.join(" ")).toContain(
    "not treated as operator confirmation",
  );
  expect(draft.shootName.status).toBe("assumed");
  expect(draft.brief.status).toBe("assumed");
  expect(draft.objective.status).toBe("assumed");
  expect(draft.status).toBe("needs_input");
  expect(draft.missingInputs.join(" ")).toContain("Look 5");
  expect(draft.missingInputs.join(" ")).toContain("Look 6");
  expect(draft.missingInputs.join(" ")).toContain("instagram_feed");
  expect(draft.referencesUsed).toHaveLength(4);
  expect(draft.shotListResult?.totalShots).toBe(4);
  expect(draft.shotListResult?.status).toBe("needs_input");
  expect(
    draft.referencesUsed.every((ref) => z.guid().safeParse(ref.id).success),
  ).toBe(true);
  expect(draft.budgetResult.currency).toBe("USD");
  expect(draft.budgetResult.post).toBe(900);
  expect(draft.budgetResult.total).toBe(4590);
  expect(draft.budgetCeiling).toBe(5000);
  expect(draft.deliverablesResult.totalAssets).toBe(20);
  expect(draft.deliverablesResult.deliverables).toHaveLength(3);
  expect(
    ShootPlanSchema.safeParse({ ...draft, referencesUsed: [] }).success,
  ).toBe(false);
  const normalized = ShootPlanSchema.safeParse({
    ...draft,
    status: "complete",
    missingInputs: [],
  });
  expect(normalized.success).toBe(true);
  if (normalized.success) {
    expect(normalized.data.status).toBe("needs_input");
    expect(normalized.data.missingInputs).toContain("shootName");
  }
  expect(
    ShootPlanSchema.safeParse({
      ...draft,
      status: "complete",
      missingInputs: [],
      shootName: {
        status: "confirmed",
        value: "Maaji",
        source: "operator",
      },
    }).success,
  ).toBe(false);
});

test("operator-confirmed shoot type keeps the 22-asset Maaji estimate", async () => {
  const request = {
    ...input,
    channels: ["shopify", "instagram_feed"] as const,
    shootName: "Maaji",
    brief: "Six looks for Shopify and Instagram",
    budgetCeiling: 5000,
  };
  const plan = await composeShootPlan(
    { ...request, channels: [...request.channels] },
    fixtureReaders,
    "operator",
  );
  expect(plan.shootTypeResult.status).toBe("ok");
  expect(plan.shootTypeResult.shootType).toBe("ecommerce_pdp");
  expect(plan.deliverablesResult.totalAssets).toBe(22);
  expect(plan.shotListResult?.totalShots).toBe(5);
  expect(plan.referencesUsed).toHaveLength(5);
  expect(plan.budgetResult.total).toBe(4680);
  expect(plan.missingInputs.join(" ")).toContain("Look 6");
  expect(plan.missingInputs.join(" ")).toContain("instagram_feed");
  expect(plan.status).toBe("needs_input");
});

test("model-suggested shoot type cannot override the independent recommendation", async () => {
  const plan = await composeShootPlan(
    { ...input, shootType: "campaign" },
    fixtureReaders,
    "model",
  );
  expect(plan.shootTypeResult.status).toBe("needs_input");
  expect(plan.shootTypeResult.candidates).toEqual([
    "ecommerce_pdp",
    "packshot",
  ]);
  expect(plan.shootTypeResult.shootType).toBeUndefined();
  expect(plan.warnings.join(" ")).toContain(
    "not treated as operator confirmation",
  );
  expect(plan.status).toBe("needs_input");
});

test("foreign rates and budget ceilings cannot silently pass", async () => {
  const foreign = await composeShootPlan(
    { ...input, currency: "EUR" },
    fixtureReaders,
  );
  expect(foreign.budgetResult.total).toBeUndefined();
  expect(
    foreign.missingInputs.some((message) =>
      message.includes("Provide all rates in EUR"),
    ),
  ).toBe(true);
  const over = await composeShootPlan(
    { ...input, budgetCeiling: 4000 },
    fixtureReaders,
  );
  expect(
    ShootPlanSchema.safeParse({
      ...over,
      status: "complete",
      shootName: { status: "confirmed", source: "operator", value: "Maaji" },
    }).success,
  ).toBe(false);
  expect(over.missingInputs.join(" ")).toContain("4000 USD");
  for (const extra of [
    { budgetCeiling: -1 },
    { budgetCeiling: 5000, currency: undefined },
    { currency: "XYZ" },
  ]) {
    expect(
      ComposeShootPlanInputSchema.safeParse({ ...input, ...extra }).success,
    ).toBe(false);
  }
});

test("a complete plan without the optional brief is accepted and a confirmed brief is preserved", async () => {
  const plan = await composeShootPlan(completeRequest, fixtureReaders);
  expect(plan.status).toBe("complete");
  expect(plan.brief).toEqual({ status: "needs_input" });
  expect(plan.missingInputs).toEqual([]);
  expect(ShootPlanSchema.safeParse(plan).success).toBe(true);
  const withoutBrief: Partial<typeof plan> = { ...plan };
  delete withoutBrief.brief;
  expect(ShootPlanSchema.safeParse(withoutBrief).success).toBe(true);

  const withBrief = await composeShootPlan(
    { ...completeRequest, brief: "Six looks" },
    fixtureReaders,
  );
  expect(withBrief.brief).toEqual({
    status: "confirmed",
    value: "Six looks",
    source: "operator",
  });
  expect(withBrief.status).toBe("complete");
});

test("canonical plan rejects complete status when required sections are not confirmed", async () => {
  const plan = await composeShootPlan(input, fixtureReaders);
  const complete = ShootPlanSchema.safeParse({
    ...plan,
    status: "complete",
    missingInputs: [],
    shootName: {
      status: "confirmed",
      value: "Maaji",
      source: "operator",
    },
  });
  expect(complete.success).toBe(false);
  const blankConfirmed = ShootPlanSchema.safeParse({
    ...plan,
    location: { status: "confirmed", value: "   ", source: "operator" },
  });
  expect(blankConfirmed.success).toBe(false);
});

test("revising the ceiling from 5,000 to 3,500 keeps the estimate and flags the plan as over it", async () => {
  const request = {
    ...input,
    channels: ["shopify" as const, "instagram_feed" as const],
    shootName: "Maaji",
    brief: "Six looks for Shopify and Instagram",
  };
  const at5000 = await composeShootPlan(
    { ...request, budgetCeiling: 5000 },
    fixtureReaders,
    "model",
  );
  const at3500 = await composeShootPlan(
    { ...request, budgetCeiling: 3500 },
    fixtureReaders,
    "model",
  );
  // The estimate is the same figure; only the ceiling and the verdict change.
  expect(at5000.budgetResult.total).toBe(4590);
  expect(at3500.budgetResult.total).toBe(4590);
  expect(at3500.budgetCeiling).toBe(3500);
  expect(at5000.missingInputs.join(" | ")).not.toContain("above ceiling");
  expect(at3500.missingInputs).toContain(
    "Revise estimate above ceiling of 3500 USD",
  );
  expect(at3500.status).toBe("needs_input");
  // An over-ceiling plan cannot be marked complete by hand.
  const forced = ShootPlanSchema.safeParse({
    ...at3500,
    status: "complete",
    missingInputs: [],
  });
  expect(forced.success && forced.data.status === "complete").toBe(false);
});

test("a complete plan cannot exceed its budget ceiling and names the ceiling currency", async () => {
  const over = await composeShootPlan(
    {
      ...completeRequest,
      currency: "EUR",
      rates: {
        crewDayRate: 100,
        studioDayRate: 200,
        equipmentDayRate: 10,
        postPerAsset: 5,
      },
      budgetCeiling: 500,
    },
    fixtureReaders,
  );
  expect(over.status).toBe("needs_input");
  expect(over.budgetResult.total).toBe(590);
  const result = ShootPlanSchema.safeParse({
    ...over,
    status: "complete",
    missingInputs: [],
  });
  expect(result.success).toBe(false);
  if (result.success) return;
  expect(
    result.error.issues.map((issue) => issue.message).join(" | "),
  ).toContain("500 EUR");
});

test("EUR estimate uses four explicit rates and never relabels USD defaults", async () => {
  const plan = await composeShootPlan(
    {
      ...input,
      currency: "EUR",
      rates: {
        crewDayRate: 100,
        studioDayRate: 200,
        equipmentDayRate: 10,
        postPerAsset: 5,
      },
    },
    fixtureReaders,
  );
  expect(plan.budgetResult).toMatchObject({
    status: "ok",
    currency: "EUR",
    crew: 300,
    studio: 200,
    equipment: 30,
    post: 60,
    total: 590,
  });
  expect(plan.budgetResult.assumptions).toEqual([]);
  expect(
    plan.missingInputs.some((message) => message.includes("Provide all rates")),
  ).toBe(false);

  const partial = await composeShootPlan(
    {
      ...input,
      currency: "EUR",
      rates: { crewDayRate: 100, studioDayRate: 200, equipmentDayRate: 10 },
    },
    fixtureReaders,
  );
  expect(partial.budgetResult.total).toBeUndefined();
  expect(
    partial.missingInputs.some((message) =>
      message.includes("Provide all rates in EUR"),
    ),
  ).toBe(true);
});

test("fractional equipment cost is preserved exactly", async () => {
  const result = await estimateShootBudget.execute({
    crewCount: 1,
    studioType: "rental",
    shotCount: 1,
    totalAssets: 1,
    shootDays: 1,
    currency: "USD",
    rates: {
      crewDayRate: 0,
      studioDayRate: 0,
      equipmentDayRate: 1.49,
      postPerAsset: 0,
    },
  });
  expect(result).toMatchObject({
    status: "ok",
    currency: "USD",
    equipment: 1.49,
    total: 1.49,
  });
});

test("motion quantity uses the selected reference format", async () => {
  const plan = await composeShootPlan(
    { ...input, shootType: undefined, styleKeywords: ["motion"] },
    {
      loadChannelSpecs: () =>
        Promise.resolve(
          new Map<string, ChannelSpec>([
            [
              "shopify",
              {
                aspectRatioLabel: "9:16",
                acceptedFormat: "MP4",
                backgroundRequired: null,
              },
            ],
          ]),
        ),
      loadTrustedShotReferences: fixtureReaders.loadTrustedShotReferences,
    },
  );
  expect(plan.deliverablesResult.deliverables[0]).toMatchObject({
    format: "9:16 MP4",
    quantity: 7,
  });
  expect(plan.deliverablesResult.deliverables[1]).toMatchObject({
    format: "lifestyle JPG",
    quantity: 4,
  });
});

test("accepts every reference row the database returns and rejects more with an actionable error", async () => {
  const references = Array.from({ length: MAX_TRUSTED_REFERENCES }, (_, i) =>
    referenceFor(i),
  );
  const plan = await composeShootPlan(input, {
    loadChannelSpecs,
    loadTrustedShotReferences: () => Promise.resolve(references),
  });
  expect(plan.status).toBe("needs_input");
  expect(plan.referencesUsed).toHaveLength(5);
  expect(
    plan.referencesUsed.every((ref) => z.guid().safeParse(ref.id).success),
  ).toBe(true);

  await expect(
    composeShootPlan(input, {
      loadChannelSpecs,
      loadTrustedShotReferences: () =>
        Promise.resolve([...references, referenceFor(MAX_TRUSTED_REFERENCES)]),
    }),
  ).rejects.toThrow(
    "Too many trusted references: received 501, maximum is 500",
  );
});

test("invalid trusted reference UUIDs fail at the reference boundary with the row path", async () => {
  await expect(
    composeShootPlan(input, {
      loadChannelSpecs,
      loadTrustedShotReferences: () =>
        Promise.resolve([referenceFor(0, { id: "not-a-uuid" })]),
    }),
  ).rejects.toThrow(/Invalid trusted references: 0\.id/);
});

test("canonical UUID issue targets the shot reference without a concordance error", async () => {
  const plan = await composeShootPlan(input, fixtureReaders);
  if (!plan.shotListResult) throw new Error("fixture must have shots");
  const first = plan.shotListResult.shots[0];
  if (!first) throw new Error("fixture must have a first shot");
  const invalidId = "not-a-uuid";
  const result = ShootPlanSchema.safeParse({
    ...plan,
    shotListResult: {
      ...plan.shotListResult,
      shots: [
        { ...first, referenceId: invalidId },
        ...plan.shotListResult.shots.slice(1),
      ],
    },
    referencesUsed: plan.referencesUsed.map((ref, index) =>
      index === 0 ? { ...ref, id: invalidId } : ref,
    ),
  });
  expect(result.success).toBe(false);
  if (result.success) return;
  expect(result.error.issues.map((issue) => issue.path)).toContainEqual([
    "shotListResult",
    "shots",
    0,
    "referenceId",
  ]);
  const uuidIssue = result.error.issues.find(
    (issue) =>
      issue.path.length === 4 &&
      issue.path[0] === "shotListResult" &&
      issue.path[1] === "shots" &&
      issue.path[2] === 0 &&
      issue.path[3] === "referenceId",
  );
  expect(uuidIssue?.message).toBe("Reference ID must be a UUID");
  expect(
    result.error.issues.some(
      (issue) => issue.message === "Sources must match the proposed shots",
    ),
  ).toBe(false);
});

test("excessive projected shots are rejected before generation", async () => {
  const selectedDeliverables = Array.from({ length: 50 }, (_, index) => ({
    id: `d-${index}`,
    channel: "shopify",
    format: "1:1 JPG",
    quantity: 500,
  }));
  const shotListInput = {
    selectedDeliverables,
    trustedReferenceShotTypes: [referenceFor(0)],
  };
  const parsed = GenerateShotListDraftInputSchema.safeParse(shotListInput);
  expect(parsed.success).toBe(false);
  if (!parsed.success) {
    const issue = parsed.error.issues.find(
      (candidate) => candidate.path.join(".") === "selectedDeliverables",
    );
    expect(issue?.message).toContain(`maximum of ${MAX_PROJECTED_SHOTS}`);
  }
  expect(
    GenerateShotListDraftInputSchema.safeParse({
      ...shotListInput,
      selectedDeliverables: selectedDeliverables.slice(0, 29),
    }).success,
  ).toBe(true);
  await expect(
    generateShotListDraft.execute(shotListInput as never),
  ).rejects.toThrow("generateShotListDraft rejected its input");
});

test("whitespace-only confirmed fields are rejected before any reader runs", async () => {
  let reads = 0;
  const readers = {
    loadChannelSpecs: () => {
      reads++;
      return Promise.resolve(new Map<string, ChannelSpec>());
    },
    loadTrustedShotReferences: () => {
      reads++;
      return Promise.resolve([]);
    },
  };
  const blankFields: Partial<ComposeShootPlanInput>[] = [
    { shootName: "   " },
    { brief: " \t " },
    { objective: " " },
    { productCategory: " " },
    { brandDnaSummary: " " },
    { modelType: " " },
    { location: " " },
    { lighting: " " },
    { setBackground: " " },
    { talent: " " },
    { crew: " " },
    { studio: " " },
    { equipment: " " },
    { scheduleNotes: " " },
    { campaignContext: " " },
    { styleKeywords: [" "] },
    { risks: [" "] },
  ];
  for (const blank of blankFields) {
    await expect(
      composeShootPlan({ ...input, ...blank }, readers),
    ).rejects.toThrow();
  }
  expect(reads).toBe(0);
});

test("trusted reference IDs must be UUIDs and tags/channelFit are bounded", () => {
  const reference = referenceFor(0);
  expect(TrustedReferenceShotTypeSchema.safeParse(reference).success).toBe(
    true,
  );
  expect(
    TrustedReferenceShotTypeSchema.safeParse({
      ...reference,
      id: "not-a-uuid",
    }).success,
  ).toBe(false);
  expect(
    TrustedReferenceShotTypeSchema.safeParse({
      ...reference,
      tags: Array(MAX_TAGS).fill("tag"),
    }).success,
  ).toBe(true);
  expect(
    TrustedReferenceShotTypeSchema.safeParse({
      ...reference,
      tags: Array(MAX_TAGS + 1).fill("tag"),
    }).success,
  ).toBe(false);
  expect(
    TrustedReferenceShotTypeSchema.safeParse({
      ...reference,
      channelFit: Array(51).fill("shopify_pdp"),
    }).success,
  ).toBe(false);
});

test("abort during the first reader prevents any later reference read and forwards the signal", async () => {
  const controller = new AbortController();
  const started = Promise.withResolvers<void>();
  let channelSignal: AbortSignal | undefined;
  let referenceReads = 0;
  const promise = composeShootPlan(
    input,
    {
      loadChannelSpecs: (_channels, signal) => {
        channelSignal = signal;
        started.resolve();
        return new Promise<Map<string, ChannelSpec>>((resolve) => {
          if (signal?.aborted) resolve(new Map());
          else
            signal?.addEventListener(
              "abort",
              () => {
                resolve(new Map());
              },
              { once: true },
            );
        });
      },
      loadTrustedShotReferences: () => {
        referenceReads++;
        return Promise.resolve([referenceFor(0)]);
      },
    },
    "operator",
    controller.signal,
  );
  await started.promise;
  controller.abort();
  await expect(promise).rejects.toThrow();
  expect(channelSignal).toBe(controller.signal);
  expect(channelSignal?.aborted).toBe(true);
  expect(referenceReads).toBe(0);
});

test("canonical roll-up collections are bounded", async () => {
  const plan = await composeShootPlan(completeRequest, fixtureReaders);
  expect(
    ShootPlanSchema.safeParse({
      ...plan,
      warnings: Array(MAX_PLAN_WARNINGS + 1).fill("warning"),
    }).success,
  ).toBe(false);
});

test("assumption values reject blank strings", () => {
  const assumption = {
    key: "currency",
    value: "USD",
    source: "ipix_default_v1",
    assumed: true as const,
  };
  expect(AssumptionSchema.safeParse(assumption).success).toBe(true);
  expect(
    AssumptionSchema.safeParse({ ...assumption, value: "   " }).success,
  ).toBe(false);
});

test("empty deliverable ids are rejected and direct construction uses index fallback ids", () => {
  expect(
    GenerateShotListDraftInputSchema.safeParse({
      selectedDeliverables: [
        {
          id: "   ",
          channel: "shopify",
          format: "1:1 JPG",
          quantity: 3,
        },
      ],
      trustedReferenceShotTypes: [referenceFor(0)],
    }).success,
  ).toBe(false);
  const built = buildShotListFromReferences(
    [{ id: "   ", channel: "shopify", quantity: 3 }],
    [referenceFor(0)],
  );
  expect(built.shots[0]?.deliverableIds).toEqual(["deliverable-0"]);
});

test("maximum-length product names remain valid shot notes", async () => {
  const result = await generateShotListDraft.execute({
    selectedDeliverables: [
      { id: "d-0", channel: "shopify", format: "1:1 JPG", quantity: 3 },
    ],
    trustedReferenceShotTypes: [referenceFor(0)],
    productNames: ["x".repeat(MAX_TEXT_LENGTH)],
  });
  expect(result).toMatchObject({ status: "ok" });
});

test("model-origin rates are not treated as operator-supplied facts", async () => {
  const rates = {
    crewDayRate: 0,
    studioDayRate: 0,
    equipmentDayRate: 1.49,
    postPerAsset: 0,
  };
  const usd = await composeShootPlan(
    { ...input, currency: "USD", rates },
    fixtureReaders,
    "model",
  );
  expect(usd.budgetResult.equipment).not.toBe(1.49);
  expect(
    usd.budgetResult.assumptions.some(
      (assumption) => assumption.key === "equipmentDayRate",
    ),
  ).toBe(true);
  const eur = await composeShootPlan(
    {
      ...input,
      currency: "EUR",
      rates: {
        crewDayRate: 100,
        studioDayRate: 200,
        equipmentDayRate: 10,
        postPerAsset: 5,
      },
    },
    fixtureReaders,
    "model",
  );
  expect(eur.budgetResult.total).toBeUndefined();
  expect(
    eur.missingInputs.some((message) =>
      message.includes("Provide all rates in EUR"),
    ),
  ).toBe(true);
});

test("a planning step refuses a result that breaks its output rules", async () => {
  const step = planningTool({
    id: "countShots",
    description: "Counts shots",
    inputSchema: z.object({ shots: z.number() }),
    outputSchema: z.object({ total: z.number().max(10) }),
    execute: ({ shots }) => ({ total: shots }),
  });
  expect(await step.execute({ shots: 10 })).toEqual({ total: 10 });
  await expect(step.execute({ shots: 11 })).rejects.toThrow(
    "countShots rejected its output",
  );
});

test("Ocean Bloom itemized budget totals and ceiling are deterministic", async () => {
  const expenses = [1500, 1000, 500, 350, 300, 400, 300, 200, 200, 250].map(
    (amount, index) => ({
      label: `Expense ${index + 1}`,
      amountMinor: amount * 100,
    }),
  );
  const request = {
    ...input,
    shootName: "Ocean Bloom",
    shootDays: 2,
    budgetCeiling: 5000,
    expenses,
  };
  const exact = await composeShootPlan(request, fixtureReaders, "model");
  expect(exact.budgetResult.total).toBe(5000);
  expect(exact.missingInputs).toContain(
    "Review proposed itemized expenses with the operator",
  );
  const over = await composeShootPlan(
    {
      ...request,
      expenses: [...expenses, { label: "Additional cost", amountMinor: 25000 }],
    },
    fixtureReaders,
    "model",
  );
  expect(over.budgetResult.total).toBe(5250);
  expect(over.status).toBe("needs_input");
  expect(over.missingInputs).toContain(
    "Revise estimate above ceiling of 5000 USD",
  );
  expect(
    ShootPlanSchema.safeParse({
      ...over,
      budgetResult: { ...over.budgetResult, total: 5000 },
    }).success,
  ).toBe(false);
  expect(
    ComposeShootPlanInputSchema.safeParse({
      ...request,
      expenses: [{ label: "Invalid", amountMinor: -1 }],
    }).success,
  ).toBe(false);
});

test("itemized expenses keep who supplied them", async () => {
  const expenses = [
    { label: "Photographer", amountMinor: 499999 },
    { label: "Contingency", amountMinor: 1 },
  ];
  const request = {
    ...completeRequest,
    currency: "USD" as const,
    rates: undefined,
    expenses,
    budgetCeiling: 5000,
  };
  const operator = await composeShootPlan(request, fixtureReaders, "operator");
  expect(operator.budgetResult.total).toBe(5000);
  expect(operator.budgetResult.expenses).toEqual(expenses);
  expect(operator.budgetResult.assumptions).toEqual([]);
  expect(operator.budgetResult.expensesSource).toBe("operator");
  const model = await composeShootPlan(request, fixtureReaders, "model");
  expect(model.budgetResult.assumptions).toContainEqual(
    expect.objectContaining({
      key: "expenses",
      source: "model",
      assumed: true,
    }),
  );
  expect(model.status).toBe("needs_input");
  expect(model.budgetResult.expensesSource).toBe("model");
});

test("expenses and estimate rates cannot be mixed", async () => {
  const request = {
    ...completeRequest,
    currency: "USD" as const,
    rates: undefined,
    expenses: [{ label: "Photographer", amountMinor: 500_000 }],
    budgetCeiling: 5000,
  };
  const mixed = await composeShootPlan(
    { ...request, rates: { crewDayRate: 100 } },
    fixtureReaders,
    "model",
  );
  expect(mixed.budgetResult.status).toBe("needs_input");
  expect(mixed.budgetResult.total).toBeUndefined();
  expect(mixed.budgetResult.missingInputs).toEqual([
    "Use either itemized expenses or estimate rates, not both",
  ]);
  expect(mixed.missingInputs).not.toContain(
    "Review proposed itemized expenses with the operator",
  );
});

test("every expense needs a whole amount in minor units", () => {
  expect(
    ComposeShootPlanInputSchema.safeParse({
      ...completeRequest,
      currency: "USD" as const,
      rates: undefined,
      expenses: [{ label: "Missing" }],
    }).success,
  ).toBe(false);
  expect(
    ComposeShootPlanInputSchema.safeParse({
      ...completeRequest,
      currency: "USD" as const,
      rates: undefined,
      expenses: [{ label: "Fraction", amountMinor: 1.5 }],
    }).success,
  ).toBe(false);
});

test("budget totals stop where the database column does", async () => {
  const request = {
    ...completeRequest,
    currency: "USD" as const,
    rates: undefined,
    budgetCeiling: undefined,
  };
  const full = Array.from({ length: 100 }, (_, i) => ({
    label: `Expense ${i + 1}`,
    amountMinor: 100_000_000,
  }));
  expect(
    ComposeShootPlanInputSchema.safeParse({ ...request, expenses: full })
      .success,
  ).toBe(false);
  const largest = await composeShootPlan(
    {
      ...request,
      expenses: full.with(0, { label: "Expense 1", amountMinor: 99_999_999 }),
    },
    fixtureReaders,
  );
  expect(largest.budgetResult.total).toBe(99_999_999.99);
  const rates = await composeShootPlan(
    {
      ...request,
      crewCount: 200,
      shootDays: 365,
      rates: { crewDayRate: 1_000_000 },
    },
    fixtureReaders,
  );
  expect(rates.budgetResult.status).toBe("needs_input");
  expect(rates.budgetResult.total).toBeUndefined();
});

test("the dates set the shoot days when nobody gave a number", async () => {
  const costs = async (days: Partial<ComposeShootPlanInput>) => {
    const { budgetResult } = await composeShootPlan(
      {
        ...completeRequest,
        shootDays: undefined,
        scheduleStartDate: undefined,
        scheduleEndDate: undefined,
        ...days,
      },
      fixtureReaders,
    );
    const { status, crew, studio, equipment, post, assumptions } = budgetResult;
    const assumed = assumptions.find(({ key }) => key === "shootDays")?.value;
    return { status, crew, studio, equipment, post, assumed };
  };
  const one = await costs({});
  expect(one.assumed).toBe(1);
  const dates = (scheduleStartDate: string, scheduleEndDate: string) => ({
    scheduleStartDate,
    scheduleEndDate,
  });
  // Both days count, across a month end. Editing is paid per asset, not per day.
  expect(await costs(dates("2027-05-31", "2027-06-01"))).toEqual({
    status: "ok",
    crew: (one.crew as number) * 2,
    studio: (one.studio as number) * 2,
    equipment: (one.equipment as number) * 2,
    post: one.post,
    assumed: 2,
  });
  expect((await costs(dates("2027-06-01", "2027-06-01"))).assumed).toBe(1);
  expect((await costs({ scheduleStartDate: "2027-06-01" })).assumed).toBe(1);
  // The person's own number wins: a travel day in between is not a shoot day.
  const said = await costs({
    ...dates("2027-06-01", "2027-06-05"),
    shootDays: 3,
  });
  expect(said.crew).toBe((one.crew as number) * 3);
  expect(said.assumed).toBeUndefined();
  // Longer than any shoot can be: ask, never guess.
  expect((await costs(dates("2027-01-01", "2029-01-01"))).status).toBe(
    "needs_input",
  );
});

test("only the server can say the operator supplied the expenses", async () => {
  const request = {
    ...completeRequest,
    currency: "USD" as const,
    rates: undefined,
    expenses: [{ label: "Photographer", amountMinor: 480_000 }],
    budgetCeiling: 5000,
  };
  const plan = await composeShootPlan(request, fixtureReaders, "operator");
  expect(plan.status).toBe("complete");
  // Leaving the source out, or the model's own, is not the operator's word.
  for (const expensesSource of [undefined, "model" as const])
    expect(
      ShootPlanSchema.safeParse({
        ...plan,
        budgetResult: { ...plan.budgetResult, expensesSource },
      }).success,
    ).toBe(false);
  // Nor is the model claiming so in its request.
  const claimed = await composeShootPlan(
    { ...request, expensesSource: "operator" } as typeof request,
    fixtureReaders,
    "model",
  );
  expect(claimed.budgetResult.expensesSource).toBe("model");
});

const channelLibrary = {
  loadChannelSpecs,
  loadTrustedShotReferences: () =>
    Promise.resolve([
      {
        id: "00000000-0000-4000-8000-000000000001",
        angle: "Front",
        description: "Full outfit",
        channelFit: ["instagram_feed", "instagram_reel", "shopify_pdp"],
      },
    ]),
};
const quantities = (plan: Awaited<ReturnType<typeof composeShootPlan>>) =>
  plan.deliverablesResult.deliverables.map((d) => [d.channel, d.quantity]);

test("the numbers a person asks for are planned exactly and priced", async () => {
  const request = {
    channels: ["instagram_feed", "instagram_reel"] as const,
    crewCount: 2,
    studioType: "rental" as const,
    currency: "USD" as const,
    imageCount: 30,
    videoCount: 5,
  };
  const ask = (changes: object, origin?: "operator" | "model") =>
    composeShootPlan(
      { ...request, channels: [...request.channels], ...changes },
      channelLibrary,
      origin,
    );
  const plan = await ask({});
  expect(quantities(plan)).toEqual([
    ["instagram_feed", 30],
    ["instagram_reel", 5],
  ]);
  expect(plan.deliverablesResult.totalAssets).toBe(35);
  expect(plan.deliverablesResult.deliverables[0]).toMatchObject({
    source: "operator",
    assumed: false,
  });
  // Three assets to a shot: ten for the images, two for the videos.
  expect(plan.shotListResult?.totalShots).toBe(12);
  const fewer = await ask({ imageCount: 10 });
  expect(quantities(fewer)[0]).toEqual(["instagram_feed", 10]);
  expect((plan.budgetResult.post ?? 0) - (fewer.budgetResult.post ?? 0)).toBe(
    20 * 45,
  );
  // An assistant's number is met too, but stays unconfirmed.
  expect(
    (await ask({}, "model")).deliverablesResult.deliverables[0],
  ).toMatchObject({ quantity: 30, source: "model", assumed: true });
  for (const count of [-1, 0, 1.5, 501]) {
    await expect(ask({ imageCount: count })).rejects.toThrow();
    await expect(ask({ videoCount: count })).rejects.toThrow();
  }
});

test("a number is shared over several formats without changing the total", async () => {
  const total = async (imageCount: number) => {
    const plan = await composeShootPlan(
      { channels: ["shopify", "instagram_feed"], imageCount },
      channelLibrary,
    );
    return plan.deliverablesResult;
  };
  for (const count of [1, 2, 7, 30, 500]) {
    expect((await total(count)).totalAssets).toBe(count);
  }
  expect((await total(1)).warnings.join()).toContain(
    "Too few were requested to cover",
  );
});

test("videos no channel takes are a gap, and defaults are always announced", async () => {
  const plan = await composeShootPlan(
    { channels: ["instagram_feed"], imageCount: 30, videoCount: 5 },
    channelLibrary,
  );
  expect(quantities(plan)).toEqual([["instagram_feed", 30]]);
  expect(plan.shotListResult?.totalShots).toBe(10);
  expect(plan.missingInputs.join()).toContain("5 videos requested");
  expect(plan.status).toBe("needs_input");
  const unasked = await composeShootPlan(
    { channels: ["instagram_feed"] },
    channelLibrary,
  );
  expect(unasked.warnings.join()).toContain("10 × instagram_feed");
});

test("approved Brand DNA reaches the rules without its evidence", async () => {
  const claim = (value: string) => ({
    value,
    evidence: [{ sourceUrl: "https://a.test", quote: "private quote" }],
  });
  const dna = brandDnaFrom({
    ok: true,
    revision: 3,
    scores: [{ score: 90 }],
    profile: {
      schemaVersion: 2,
      name: "Maaji",
      category: claim("Swimwear"),
      targetAudience: claim("Women who travel"),
      tagline: claim("A new collection every season"),
      visualIdentity: { mood: "sunlit coast", colors: ["#00AACC"] },
    },
  });
  expect(dna).toEqual({
    revision: 3,
    category: "Swimwear",
    targetAudience: "Women who travel",
    tagline: "A new collection every season",
    mood: "sunlit coast",
    colors: "#00AACC",
  });
  // Pinterest alone ties lookbook with editorial; the brand's own words settle it.
  const plan = (summary?: string) =>
    composeShootPlan(
      { channels: ["pinterest"], brandDnaSummary: summary },
      channelLibrary,
    );
  expect((await plan()).shootTypeResult.status).toBe("needs_input");
  expect((await plan(brandDnaSummary(dna))).shootTypeResult.shootType).toBe(
    "lookbook",
  );
  expect(brandDnaFrom({ ok: true, revision: null, profile: null })).toBeNull();
  expect(brandDnaSummary(null)).toBeUndefined();
  expect(() => brandDnaFrom({ ok: false, code: "NOT_FOUND" })).toThrow();
});

test("the plan keeps how many products and models were asked for, across a revision", async () => {
  const readers = {
    loadChannelSpecs,
    loadTrustedShotReferences: () => Promise.resolve([]),
  };
  const asked = {
    channels: ["shopify" as const],
    productCount: 10,
    modelCount: 2,
    imageCount: 30,
    videoCount: 5,
    budgetCeiling: 5000,
    currency: "USD" as const,
  };
  const first = await composeShootPlan(asked, readers);
  expect(first.productCount).toMatchObject({ status: "confirmed", value: 10 });
  expect(first.modelCount).toMatchObject({ status: "confirmed", value: 2 });
  // A revision through the form keeps both counts.
  const { request: revisedRequest } = fromFieldValues({
    ...toFieldValues(asked),
    budgetCeiling: "4000",
    shootDays: "1",
  });
  const revised = await composeShootPlan(
    revisedRequest as ComposeShootPlanInput,
    readers,
  );
  expect(revised.budgetCeiling).toBe(4000);
  expect(revised.productCount).toMatchObject({
    status: "confirmed",
    value: 10,
  });
  expect(revised.modelCount).toMatchObject({ status: "confirmed", value: 2 });
  // A shoot of products alone has no models, and a plan saved before the counts still reads.
  const none = await composeShootPlan({ ...asked, modelCount: 0 }, readers);
  expect(none.modelCount).toMatchObject({ status: "confirmed", value: 0 });
  // The form does not clear a zero model count when another field is revised.
  const { request: noneRequest } = fromFieldValues({
    ...toFieldValues({ ...asked, modelCount: 0 }),
    budgetCeiling: "4000",
  });
  const noneRevised = await composeShootPlan(
    noneRequest as ComposeShootPlanInput,
    readers,
  );
  expect(noneRevised.modelCount).toMatchObject({ value: 0 });
  const before: Partial<typeof none> = { ...none };
  delete before.productCount;
  delete before.modelCount;
  expect(ShootPlanSchema.safeParse(before).success).toBe(true);
  expect(
    ShootPlanSchema.safeParse({
      ...none,
      productCount: { status: "confirmed", value: 501, source: "operator" },
    }).success,
  ).toBe(false);
  expect(
    ShootPlanSchema.safeParse({
      ...none,
      modelCount: { status: "confirmed", value: 101, source: "operator" },
    }).success,
  ).toBe(false);
});
