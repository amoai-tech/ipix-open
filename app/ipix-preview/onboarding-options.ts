import type {
  OnboardingBuildType,
  OnboardingChannelId,
  OnboardingGrowthPreference,
} from "./fashion-types";
import photo15 from "./images/15-fashionos.jpeg";
import photo16 from "./images/16-fashionos.jpeg";
import photo17 from "./images/17-fashionos.jpeg";
import photo18 from "./images/18-fashionos.jpeg";
import photo19 from "./images/19-fashionos.jpeg";

export const BUILD_OPTIONS: ReadonlyArray<{
  id: OnboardingBuildType;
  label: string;
  image: string;
}> = [
  { id: "fashion", label: "Fashion brand", image: photo15 },
  { id: "clothing", label: "Clothing label", image: photo16 },
  { id: "access", label: "Accessories & jewelry", image: photo17 },
  { id: "beauty", label: "Beauty", image: photo18 },
  { id: "both", label: "Products + services", image: photo19 },
];

export const CHANNEL_OPTIONS: ReadonlyArray<{
  id: OnboardingChannelId;
  label: string;
  glyph: string;
}> = [
  { id: "ig", label: "Instagram", glyph: "◎" },
  { id: "fb", label: "Facebook", glyph: "f" },
  { id: "tiktok", label: "TikTok", glyph: "♪" },
  { id: "shopify", label: "Shopify", glyph: "S" },
  { id: "web", label: "Own website", glyph: "◍" },
  { id: "etsy", label: "Etsy", glyph: "E" },
  { id: "amazon", label: "Amazon", glyph: "a" },
  { id: "ebay", label: "eBay", glyph: "e" },
];

export const GROWTH_OPTIONS: ReadonlyArray<{
  id: OnboardingGrowthPreference;
  label: string;
}> = [
  { id: "collection", label: "Launch a collection" },
  { id: "shoot", label: "Plan a photoshoot" },
  { id: "social", label: "Grow on social media" },
  { id: "paid", label: "Paid ads" },
  { id: "both", label: "Both" },
  { id: "unsure", label: "Not sure yet — help me decide later" },
];
