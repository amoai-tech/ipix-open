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

/** OpenBot's database, read as the role that can ask one question, and the key the mcp function sends. */
export type OpenBotApprovals = { databaseUrl: string; key: string };

/** Off, the default, while no database is set. */
export function openbotApprovals(
  env: Record<string, string | undefined>,
): OpenBotApprovals | null {
  const databaseUrl = env.OPENBOT_APPROVALS_DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  // OpenBot's own login can change its data, so only the narrow role may start this.
  if (
    !URL.canParse(databaseUrl) ||
    new URL(databaseUrl).username !== "ipix_approval_reader"
  ) {
    throw new Error(
      "OPENBOT_APPROVALS_DATABASE_URL must sign in as ipix_approval_reader",
    );
  }
  const key = env.OPENBOT_APPROVALS_KEY?.trim() ?? "";
  if (key.length < 32) {
    throw new Error("OPENBOT_APPROVALS_KEY must be at least 32 characters");
  }
  return { databaseUrl, key };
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

/** Brand intake is independently disabled until explicitly configured. */
export function brandIntakeOrigins(
  env: Record<string, string | undefined>,
): string[] {
  const value = env.BRAND_INTAKE_ALLOWED_ORIGINS?.trim();
  return value
    ? value
        .split(",")
        .map((origin) =>
          originOf("BRAND_INTAKE_ALLOWED_ORIGINS", origin.trim()),
        )
    : [];
}

/** Use a trusted deployment origin behind TLS-terminating proxies, never forwarded headers. */
export function brandFormOrigin(
  env: Record<string, string | undefined>,
): string | undefined {
  const configured = env.BRAND_INTAKE_FORM_ORIGIN?.trim();
  return configured
    ? originOf("BRAND_INTAKE_FORM_ORIGIN", configured)
    : undefined;
}
