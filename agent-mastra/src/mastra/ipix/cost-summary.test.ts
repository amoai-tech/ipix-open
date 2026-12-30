import { describe, expect, test } from "bun:test";
import { costSummary } from "./cost-summary.ts";
import { estimateShootBudget } from "./planning.ts";

// The costs a staging answer reported as USD 5,600 against a 5,000 ceiling.
const expenses = [
  ["Crew wages", 1200],
  ["Equipment rental", 800],
  ["Location fee", 500],
  ["Model fees", 600],
  ["Travel and accommodation", 700],
  ["Food and catering", 300],
  ["Post-production editing", 1500],
].map(([label, amount]) => ({
  label: String(label),
  amountMinor: Number(amount) * 100,
}));

const budget = () =>
  estimateShootBudget.execute!({ expenses, currency: "USD" }, {}) as Promise<
    Parameters<typeof costSummary>[0]
  >;

describe("a draft's cost summary", () => {
  test("lists every line with the total they add up to, and says it is over budget", async () => {
    const summary = costSummary(await budget(), 5000)!;
    expect(summary.lines).toHaveLength(expenses.length);
    expect(summary.lines[6]).toBe("Post-production editing: USD 1,500.00");
    expect(summary.total).toBe("USD 5,600.00");
    expect(summary.overBudget).toContain("by USD 600.00");
    expect(summary.overBudget).toContain(
      "cannot be sent for review or approved",
    );
  });

  test("says a day-rate estimate is over budget too", async () => {
    const estimate = (await estimateShootBudget.execute!(
      { crewCount: 5, studioType: "rental", shotCount: 30, shootDays: 2 },
      {},
    )) as Parameters<typeof costSummary>[0];
    const summary = costSummary(estimate, 100)!;
    expect(summary.lines).toBeUndefined();
    expect(summary.overBudget).toContain("cannot be sent for review");
  });

  test("says nothing about the budget at or under the ceiling", async () => {
    expect(costSummary(await budget(), 5600)!.overBudget).toBeUndefined();
    expect(costSummary(await budget(), undefined)!.overBudget).toBeUndefined();
  });
});
