import { z } from "zod";

/**
 * IPI-1049 · TOOL-001 shared result convention (task Correction 4). Every
 * planning tool returns this shape so the Planner has one consistent pattern
 * for "ask the operator" vs "here's a computed draft":
 *
 * - Zod rejects structurally invalid input (negative counts, bad enums) —
 *   that's a tool-call error, not a `needs_input` result.
 * - `needs_input` is for structurally valid but business-insufficient
 *   input (a field genuinely not decided yet, or — for recommendShootType —
 *   a tie/zero-signal result with no single defensible answer).
 * - `assumptions` lists only values this tool defaulted on the operator's
 *   behalf (never operator-supplied values) so nothing computed looks more
 *   certain than it is.
 */
export const PlanningStatusSchema = z.enum(["ok", "needs_input"]);
export type PlanningStatus = z.infer<typeof PlanningStatusSchema>;

// ipix_default_v1 — a starter list, not an authoritative ISO 4217 source.
// Shared between estimateShootBudget's input/output and Assumption entries
// so a currency string can't drift between "what was requested" and "what a
// defaulted rate says it's denominated in".
export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"] as const;
export const CurrencySchema = z.enum(CURRENCIES);
export type Currency = z.infer<typeof CurrencySchema>;

// Shared bounds for every planning boundary (tool input/output, canonical
// plan, composition). Keeping them in one place stops the same limit from
// drifting between compute, validation and the shot/budget heuristics.
export const MAX_TEXT_LENGTH = 2000;
export const MAX_SHORT_TEXT_LENGTH = 200;
export const MAX_RESULT_TEXT_LENGTH = 4000;
export const MAX_SHOT_NOTES_LENGTH = MAX_TEXT_LENGTH + 32;
export const MAX_CHANNELS_INPUT = 50;
// The most rows list_shoot_references() returns (supabase/schemas/05_shoot_functions.sql).
export const MAX_TRUSTED_REFERENCES = 500;
export const MAX_CHANNEL_FIT = 50;
export const MAX_TAGS = 50;
export const MAX_TAG_LENGTH = 100;
export const MAX_PRODUCT_NAMES = 50;
export const MAX_SELECTED_DELIVERABLES = 200;
export const MAX_DELIVERABLE_QUANTITY = 500;
export const DEFAULT_ASSETS_PER_SHOT = 3;
export const MAX_PROJECTED_SHOTS = 5000;
export const MAX_SHOT_COUNT = 5000;
export const MAX_TOTAL_ASSETS = 20000;
export const MAX_SHOT_DESCRIPTION_LENGTH = 2500;
export const MAX_RISKS = 50;
export const MAX_PRODUCT_COUNT = 500;
export const MAX_MODEL_COUNT = 100;
export const MAX_CREW_COUNT = 200;
export const MAX_SHOOT_DAYS = 365;
export const MAX_DAY_RATE = 1_000_000;
export const MAX_POST_PER_ASSET = 100_000;
export const MAX_ASSUMPTIONS = 50;
export const MAX_MISSING_INPUTS = 500;
export const MAX_WARNINGS = 100;
// Canonical plan roll-ups aggregate the four tool results, so their bounds
// are larger than any single tool result bound.
export const MAX_PLAN_MISSING_INPUTS = 2500;
export const MAX_PLAN_WARNINGS = 500;
export const MAX_PLAN_ASSUMPTIONS = 250;

export const AssumptionSchema = z.object({
  key: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
  value: z.union([
    z.number().finite(),
    z.string().trim().min(1).max(MAX_TEXT_LENGTH),
  ]),
  currency: CurrencySchema.optional(),
  source: z.string().trim().min(1).max(MAX_SHORT_TEXT_LENGTH),
  assumed: z.literal(true),
});
export type Assumption = z.infer<typeof AssumptionSchema>;

export const planningResultFields = {
  status: PlanningStatusSchema,
  missingInputs: z
    .array(z.string().trim().min(1).max(MAX_RESULT_TEXT_LENGTH))
    .max(MAX_MISSING_INPUTS),
  assumptions: z.array(AssumptionSchema).max(MAX_ASSUMPTIONS),
  warnings: z
    .array(z.string().trim().min(1).max(MAX_RESULT_TEXT_LENGTH))
    .max(MAX_WARNINGS),
};

/** No result field ever implies a save/approval/booking/payment occurred — these four tools are compute-only. */
export function emptyResult(
  status: PlanningStatus,
  missingInputs: string[] = [],
) {
  return {
    status,
    missingInputs,
    assumptions: [] as Assumption[],
    warnings: [] as string[],
  };
}
