// The consent page's settings. Anything unexpected stops the server rather than serving the page.
export type ConsentConfig = {
  url: string;
  key: string;
  origin: string;
  allowedRedirectOrigins: string[];
};

function originOf(name: string, value: string | undefined): string {
  const url = URL.canParse(value ?? "") ? new URL(value as string) : null;
  const loopback =
    url?.hostname === "127.0.0.1" || url?.hostname === "localhost";
  if (
    !url ||
    !(url.protocol === "https:" || (url.protocol === "http:" && loopback)) ||
    url.href !== `${url.origin}/`
  ) {
    throw new Error(`${name} must be an https origin (http only on loopback)`);
  }
  return url.origin;
}

export function consentConfig(
  env: Record<string, string | undefined>,
): ConsentConfig {
  const key = env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  // The key is sent to every browser, so a secret or service key must never start the server.
  if (!key.startsWith("sb_publishable_")) {
    throw new Error("SUPABASE_PUBLISHABLE_KEY must be a publishable key");
  }
  return {
    key,
    url: originOf("SUPABASE_URL", env.SUPABASE_URL?.trim()),
    origin: originOf("CONSENT_ORIGIN", env.CONSENT_ORIGIN?.trim()),
    allowedRedirectOrigins: (env.CONSENT_REDIRECT_ORIGINS ?? "")
      .split(",")
      .map((value) => originOf("CONSENT_REDIRECT_ORIGINS", value.trim())),
  };
}
