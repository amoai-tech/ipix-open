// QA-only deployment guard, not a database authorization boundary.
// Local QA remains available. Hosted QA needs an explicitly selected origin
// and dedicated Supabase project; the existing production projects stay off.
const localProject = "http://127.0.0.1:56421";
const productionProjects = new Set([
  "nvdlhrodvevgwdsneplk",
  "zjaybqqzobhyvknzfrph",
]);
const productionOrigins = new Set([
  "https://ipix-open-pilot-production.up.railway.app",
  "https://ipixai-amo-agency.vercel.app",
]);

export type OAuthEnvironment = {
  dev: boolean;
  origin: string;
  url?: string;
  key?: string;
  qaOrigin?: string;
  qaProjectRef?: string;
};

export function isOAuthEnvironmentEnabled(
  config: OAuthEnvironment,
): config is OAuthEnvironment & { url: string; key: string } {
  if (!config.key?.startsWith("sb_publishable_")) return false;
  if (config.dev && config.url === localProject) {
    return config.origin === "http://127.0.0.1:4175";
  }
  const { origin, qaOrigin, qaProjectRef, url } = config;
  if (!qaOrigin || origin !== qaOrigin || productionOrigins.has(origin))
    return false;
  if (
    !qaProjectRef ||
    !/^[a-z0-9]{20}$/.test(qaProjectRef) ||
    productionProjects.has(qaProjectRef)
  )
    return false;
  if (url !== `https://${qaProjectRef}.supabase.co`) return false;
  try {
    const parsed = new URL(qaOrigin);
    return (
      parsed.protocol === "https:" &&
      parsed.origin === qaOrigin &&
      !parsed.hostname.endsWith(".localhost") &&
      parsed.hostname !== "localhost" &&
      parsed.hostname.includes(".") &&
      !/^[\d.]+$/.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}
