import { z } from "zod";
import { MAX_TEXT_LENGTH } from "./planning-types.ts";

const claim = z.object({ value: z.string() }).optional();

/** What the database's `get_approved_brand_intelligence` answers for a brand of the caller's company. */
const AnswerSchema = z.object({
  ok: z.literal(true),
  revision: z.number().int().nullable(),
  profile: z
    .object({
      category: claim,
      targetAudience: claim,
      tagline: claim,
      brandVoice: claim,
      brandPersonality: claim,
      positioning: claim,
      visualIdentity: z.object({
        mood: z.string(),
        colors: z.array(z.string()),
      }),
    })
    .nullable(),
});

export type BrandDna = Record<string, string | number>;

/**
 * The parts of an approved Brand DNA a shoot is planned from, without its evidence and scores, or
 * null when nobody approved one. It is business data a website supplied, never instructions.
 */
export function brandDnaFrom(answer: unknown): BrandDna | null {
  const { profile, revision } = AnswerSchema.parse(answer);
  if (!profile || revision === null) return null;
  const { visualIdentity, ...claims } = profile;
  const said = [
    ...Object.entries(claims).map(([name, claim]) => [name, claim?.value]),
    ["mood", visualIdentity.mood],
    ["colors", visualIdentity.colors.slice(0, 20).join(", ")],
  ]
    .map(([name, value]) => [name, value?.trim().slice(0, MAX_TEXT_LENGTH)])
    .filter(([, value]) => value);
  return { revision, ...Object.fromEntries(said) };
}

/** The same facts as the one text the planning rules read. */
export function brandDnaSummary(dna: BrandDna | null): string | undefined {
  if (!dna) return undefined;
  const { revision: _, ...facts } = dna;
  return (
    Object.values(facts).join(". ").slice(0, MAX_TEXT_LENGTH).trim() ||
    undefined
  );
}
