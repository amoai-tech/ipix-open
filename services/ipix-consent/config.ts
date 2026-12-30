// The consent page's settings. Anything unexpected stops the server rather than serving the page.
export type ConsentConfig = {
  url: string;
  key: string;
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

/** The OpenBot addresses that may show the sign-in, plan and review pages in a frame; none unset. */
export function frameOrigins(
  env: Record<string, string | undefined>,
): string[] {
  const value = env.CONSENT_FRAME_ORIGINS?.trim();
  if (!value) return [];
  return value
    .split(",")
    .map((origin) => originOf("CONSENT_FRAME_ORIGINS", origin.trim()));
}

/** Which pages may send a plan for review, and the key that proves to the database that it was checked. */
export type ShootActions = { allowedOrigins: string[]; signingKey: string };

/** Off, the default, while no address is allowed. */
export function shootActions(
  env: Record<string, string | undefined>,
): ShootActions | null {
  const value = env.SHOOT_ACTION_ALLOWED_ORIGINS?.trim();
  if (!value) return null;
  const signingKey = env.SHOOT_PLAN_SIGNING_KEY ?? "";
  if (signingKey.length < 32) {
    throw new Error("SHOOT_PLAN_SIGNING_KEY must be at least 32 characters");
  }
  return {
    signingKey,
    allowedOrigins: value
      .split(",")
      .map((origin) => originOf("SHOOT_ACTION_ALLOWED_ORIGINS", origin.trim())),
  };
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
    allowedRedirectOrigins: (env.CONSENT_REDIRECT_ORIGINS ?? "")
      .split(",")
      .map((value) => originOf("CONSENT_REDIRECT_ORIGINS", value.trim())),
  };
}
