import type { EstimateShootBudgetOutput } from "./planning.ts";

/**
 * A draft's costs as text to copy. A model that retyped the amounts from the raw result has dropped a
 * line, so the table did not add up to its own total. An estimate from day rates has no lines.
 */
export function costSummary(
  budget: EstimateShootBudgetOutput,
  ceiling: number | undefined,
) {
  const { expenses, total, currency } = budget;
  if (total === undefined || !currency) return undefined;
  const money = (amount: number) =>
    `${currency} ${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return {
    lines: expenses?.map(
      (expense) => `${expense.label}: ${money(expense.amountMinor / 100)}`,
    ),
    total: money(total),
    source: "Draft estimates, not vendor quotes.",
    overBudget:
      ceiling !== undefined && total > ceiling
        ? `Over the ${money(ceiling)} ceiling by ${money(total - ceiling)}. This plan cannot be sent for review or approved until the costs are lowered or the person raises the ceiling.`
        : undefined,
  };
}
