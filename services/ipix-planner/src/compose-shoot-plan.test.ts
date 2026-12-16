import { expect, test } from "bun:test";
import {
  ComposeShootPlanInputSchema,
  composeShootPlan,
} from "./compose-shoot-plan";
import { ShootPlanSchema } from "./plan-schema";
import { MAX_PRODUCT_REFS, ProductRefSchema } from "./product-ref";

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
  const { shootName: _name, brief: _brief, ...legacy } = plan;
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

test("Maaji model draft uses both channels without confirming details or hiding overspend", async () => {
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
  expect(draft.shootName.status).toBe("assumed");
  expect(draft.brief.status).toBe("assumed");
  expect(draft.objective.status).toBe("assumed");
  expect(draft.status).toBe("needs_input");
  expect(draft.missingInputs.join(" ")).toContain("Look 6");
  expect(draft.missingInputs.join(" ")).toContain("instagram_feed");
  expect(draft.referencesUsed).toHaveLength(5);
  expect(draft.budgetResult.currency).toBe("USD");
  expect(draft.budgetResult.total).toBe(4680);
  expect(draft.budgetCeiling).toBe(5000);
  expect(draft.deliverablesResult.totalAssets).toBe(22);
  const foreign = await composeShootPlan(
    { ...input, currency: "EUR" },
    fixtureReaders,
  );
  expect(foreign.budgetResult.total).toBeUndefined();
  expect(foreign.missingInputs).toContain("Provide all rates in EUR");
  const over = await composeShootPlan(
    { ...input, budgetCeiling: 4000 },
    fixtureReaders,
  );
  expect(
    ShootPlanSchema.safeParse({ ...draft, referencesUsed: [] }).success,
  ).toBe(false);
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
