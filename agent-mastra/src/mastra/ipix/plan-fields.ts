import type { ComposeShootPlanInput } from "./compose-shoot-plan.ts";

/**
 * A shoot request as the fields of a form, every value as the text a person types. The drafting tool
 * fills the form in through a link and a stored plan is opened in it again, so both use this file.
 */
type Channel = ComposeShootPlanInput["channels"][number];
type Rate = keyof NonNullable<ComposeShootPlanInput["rates"]>;
type Choices = readonly (readonly [value: string, label: string])[];
export type PlanField = {
  label: string;
  kind: "text" | "long" | "count" | "money" | "date" | "lines" | "choice";
  hint?: string;
  /** The smallest count allowed, where that is not 1. */
  min?: 0;
  choices?: Choices;
  /** Several may be chosen. */
  many?: true;
  /** Only for some plans, so shown apart. */
  extra?: true;
  /** The shot library matches these words, so others are shown and named, never dropped unseen. */
  library?: true;
};

/**
 * The only values the shot reference library uses, with what a person reads. It is matched exactly
 * (ignoring case), so other wording ("Swimwear / fashion", "2 models") rejects every reference.
 */
const PRODUCT_CATEGORY_LABELS = {
  clothing: "Clothing",
  accessories: "Accessories",
  beauty: "Beauty",
  home_goods: "Home goods",
  ai_services: "AI services",
};
const MODEL_TYPE_LABELS = {
  full_body: "Full body",
  half_body: "Half body",
  hands: "Hands",
};
const valuesOf = <T extends Record<string, string>>(labels: T) =>
  Object.keys(labels) as [keyof T & string, ...(keyof T & string)[]];
export const PRODUCT_CATEGORIES = valuesOf(PRODUCT_CATEGORY_LABELS);
export const MODEL_TYPES = valuesOf(MODEL_TYPE_LABELS);

const CHANNELS: Record<Channel, string> = {
  instagram_feed: "Instagram feed",
  instagram_story: "Instagram story",
  instagram_reel: "Instagram reel (video)",
  tiktok: "TikTok (video)",
  pinterest: "Pinterest",
  amazon: "Amazon",
  shopify: "Shopify",
  facebook: "Facebook",
  youtube: "YouTube (video)",
  website: "Website",
};

export const PLAN_FIELDS = {
  shootName: { label: "Shoot title", kind: "text" },
  brief: { label: "Creative direction", kind: "long" },
  objective: { label: "Objective", kind: "long" },
  channels: {
    label: "Channels",
    kind: "choice",
    choices: Object.entries(CHANNELS),
    many: true,
  },
  imageCount: { label: "Number of images", kind: "count" },
  videoCount: { label: "Number of videos", kind: "count" },
  productCount: { label: "Number of products", kind: "count" },
  modelCount: { label: "Number of models", kind: "count", min: 0 },
  mediaType: {
    label: "Photo or video",
    kind: "choice",
    choices: [
      ["photo", "Photo"],
      ["video", "Video"],
      ["both", "Both"],
    ],
  },
  shootType: {
    label: "Shoot type",
    kind: "choice",
    choices: [
      ["ecommerce_pdp", "Online store"],
      ["editorial", "Editorial"],
      ["ugc_style", "Creator style"],
      ["lookbook", "Lookbook"],
      ["campaign", "Campaign"],
      ["packshot", "Packshot"],
    ],
  },
  currency: {
    label: "Currency",
    kind: "choice",
    choices: ["USD", "EUR", "GBP", "CAD", "AUD"].map((each) => [each, each]),
  },
  budgetCeiling: { label: "Budget ceiling", kind: "money" },
  expenses: {
    label: "Costs",
    kind: "lines",
    hint: "One on each line, for example: Crew: 4800",
  },
  scheduleStartDate: { label: "First day", kind: "date" },
  scheduleEndDate: { label: "Last day", kind: "date" },
  location: { label: "Location", kind: "text" },
  lighting: { label: "Lighting", kind: "text" },
  setBackground: { label: "Background", kind: "text" },
  talent: { label: "Talent", kind: "text" },
  crew: { label: "Crew", kind: "text" },
  studio: { label: "Studio", kind: "text" },
  equipment: { label: "Equipment", kind: "text" },
  scheduleNotes: { label: "Production notes", kind: "long" },
  campaignContext: { label: "Campaign background", kind: "long", extra: true },
  productCategory: {
    label: "Product category",
    kind: "choice",
    choices: Object.entries(PRODUCT_CATEGORY_LABELS),
    library: true,
    extra: true,
  },
  productNames: {
    label: "Products or looks",
    kind: "lines",
    hint: "One on each line",
    extra: true,
  },
  styleKeywords: {
    label: "Style words",
    kind: "lines",
    hint: "One on each line",
    extra: true,
  },
  modelType: {
    label: "Model type",
    kind: "choice",
    choices: Object.entries(MODEL_TYPE_LABELS),
    library: true,
    extra: true,
  },
  risks: {
    label: "Risks",
    kind: "lines",
    hint: "One on each line",
    extra: true,
  },
  crewCount: {
    label: "Crew size, to estimate costs",
    kind: "count",
    extra: true,
  },
  studioType: {
    label: "Studio type, to estimate costs",
    kind: "choice",
    choices: [
      ["rental", "Rental"],
      ["owned", "Owned"],
      ["location", "Location"],
      ["outdoor", "Outdoor"],
    ],
    extra: true,
  },
  shootDays: {
    label: "Shoot days, to estimate costs (counted from the dates if empty)",
    kind: "count",
    extra: true,
  },
  crewDayRate: { label: "Crew rate per day", kind: "money", extra: true },
  studioDayRate: { label: "Studio rate per day", kind: "money", extra: true },
  equipmentDayRate: {
    label: "Equipment rate per day",
    kind: "money",
    extra: true,
  },
  postPerAsset: {
    label: "Editing cost per image or video",
    kind: "money",
    extra: true,
  },
} satisfies Record<
  | Exclude<
      keyof ComposeShootPlanInput,
      "productRefs" | "brandDnaSummary" | "rates"
    >
  | Rate,
  PlanField
>;
export type PlanFieldName = keyof typeof PLAN_FIELDS;
export type PlanFieldValues = Partial<Record<PlanFieldName, string>>;

const RATES: string[] = [
  "crewDayRate",
  "studioDayRate",
  "equipmentDayRate",
  "postPerAsset",
] satisfies Rate[];
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** A library word however it was capitalised, as the library reads it; anything else as written. */
export function libraryWord(field: PlanField, value: string) {
  const word = value.trim().toLowerCase();
  return field.choices?.some(([each]) => each === word) ? word : value;
}

export function toFieldValues(
  request: Partial<ComposeShootPlanInput>,
): PlanFieldValues {
  const { rates, expenses, ...rest } = request;
  const values: Record<string, unknown> = {
    ...rest,
    ...rates,
    expenses: expenses?.map(
      ({ label, amountMinor }) => `${label}: ${amountMinor / 100}`,
    ),
  };
  return Object.fromEntries(
    Object.entries<PlanField>(PLAN_FIELDS).flatMap(([name, field]) => {
      const value = values[name];
      if (value === undefined) return [];
      if (field.library) return [[name, libraryWord(field, String(value))]];
      return [
        [
          name,
          Array.isArray(value)
            ? value.map((item) => oneLine(String(item))).join("\n")
            : String(value),
        ],
      ];
    }),
  );
}

/** The request to send, which the service checks in full, and the lines that cannot be read at all. */
export function fromFieldValues(values: PlanFieldValues) {
  const request: Record<string, unknown> = {};
  const rates: Record<string, number> = {};
  const problems: string[] = [];
  for (const [name, field] of Object.entries<PlanField>(PLAN_FIELDS)) {
    const text = values[name as PlanFieldName]?.trim();
    if (!text) continue;
    const lines = text.split("\n").map(oneLine).filter(Boolean);
    if (field.library) {
      const word = libraryWord(field, text);
      if (field.choices?.some(([each]) => each === word)) request[name] = word;
      else
        problems.push(
          `${field.label}: choose one from the list, not "${text}"`,
        );
    } else if (name === "expenses") {
      request.expenses = lines.flatMap((line) => {
        const [, label, amount] = /^(.*\S)\s*:\s*(\d+(?:\.\d{1,2})?)$/.exec(
          line,
        ) ?? [null, null, null];
        if (label && amount) {
          return [{ label, amountMinor: Math.round(Number(amount) * 100) }];
        }
        problems.push(`Costs: write "${line}" like "Crew: 4800"`);
        return [];
      });
    } else if (RATES.includes(name)) {
      rates[name] = Number(text);
    } else if (field.kind === "lines" || field.many) {
      request[name] = lines;
    } else {
      request[name] =
        field.kind === "count" || field.kind === "money" ? Number(text) : text;
    }
  }
  if (Object.keys(rates).length) request.rates = rates;
  return { request, problems };
}
