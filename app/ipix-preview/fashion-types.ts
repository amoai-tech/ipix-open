export type OnboardingBuildType =
  | "fashion"
  | "clothing"
  | "access"
  | "beauty"
  | "both";
export type OnboardingChannelId =
  | "ig"
  | "fb"
  | "tiktok"
  | "shopify"
  | "web"
  | "etsy"
  | "amazon"
  | "ebay";
export type OnboardingGrowthPreference =
  | "social"
  | "paid"
  | "both"
  | "unsure"
  | "collection"
  | "shoot";
export function validateUrl(value: string): string | undefined {
  if (!value.trim()) return undefined;
  try {
    const url = new URL(value);
    if (
      ["http:", "https:"].includes(url.protocol) &&
      url.hostname.includes(".") &&
      !url.username &&
      !url.password
    )
      return undefined;
  } catch {
    /* invalid URL */
  }
  return "Enter a valid http or https website URL.";
}
