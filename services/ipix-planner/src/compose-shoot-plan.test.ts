import { expect, test } from "bun:test";
import { composeShootPlan } from "./compose-shoot-plan";
import { ShootPlanSchema } from "./plan-schema";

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
const loadChannelSpecs = async () => new Map();

test("six-look draft reuses sourced shots, estimated budget and explicit gaps", async () => {
  const plan = await composeShootPlan(input, {
    loadChannelSpecs,
    loadTrustedShotReferences: async () => [
      {
        id: "synthetic-front-reference",
        angle: "Front",
        description: "Full outfit",
        channelFit: ["shopify_pdp"],
      },
    ],
  });
  expect(ShootPlanSchema.safeParse(plan).success).toBe(true);
  expect(plan.deliverablesResult.totalAssets).toBeGreaterThan(0);
  expect(plan.shotListResult?.totalShots).toBeGreaterThan(0);
  expect(plan.shotListResult?.status).toBe("needs_input");
  expect(plan.missingInputs).toContain(
    "Requested look 6 (Look 6) has no sourced shot",
  );
  expect(
    plan.referencesUsed.every((ref) => ref.id === "synthetic-front-reference"),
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
    loadTrustedShotReferences: async () => [],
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
      loadTrustedShotReferences: async () => [
        {
          id: "synthetic-front-reference",
          angle: "Front",
          description: "Full outfit",
          channelFit: ["shopify_pdp"],
        },
      ],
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
  loadTrustedShotReferences: async () => [
    {
      id: "synthetic-front-reference",
      angle: "Front",
      description: "Full outfit",
      channelFit: ["shopify_pdp"],
    },
  ],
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
        loadChannelSpecs: async () => {
          reads++;
          return new Map();
        },
        loadTrustedShotReferences: async () => {
          reads++;
          return [];
        },
      },
    ),
  ).rejects.toThrow();
  expect(reads).toBe(0);
});

test("rejects invalid or reversed schedule dates before reference reads", async () => {
  let reads = 0;
  const readers = {
    loadChannelSpecs: async () => {
      reads++;
      return new Map();
    },
    loadTrustedShotReferences: async () => {
      reads++;
      return [];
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
