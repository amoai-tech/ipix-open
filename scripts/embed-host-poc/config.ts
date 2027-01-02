/**
 * Dev-only configuration for the embedded OpenBot host PoC.
 *
 * Nothing here is read from the repository's `.env`: run the server with
 * `bun --no-env-file scripts/embed-host-poc/server.ts` and a temp env file (see README).
 */

export type HostConfig = {
  /** Exact public origin of this host shell, e.g. http://127.0.0.1:4180. */
  hostOrigin: string;
  /** Loopback bind port; 0 lets a test bind an ephemeral port. */
  port: number;
  /** Origin of the isolated OpenBot API server, e.g. http://127.0.0.1:3301. */
  openbotApiOrigin: string;
  /** `aud` claimed by the embed assertion; must equal OpenBot's OPENBOT_EMBED_AUDIENCE. */
  openbotAudience: string;
  /** Directory containing the OpenBot web app build (index.html + assets/). */
  appDistDir: string;
  /** Local Supabase project URL. */
  supabaseUrl: string;
  /** Supabase publishable key; a secret/service key must never be used. */
  supabasePublishableKey: string;
  /** Dev-only: expose POST /__host/api/sign-up. Off unless explicitly enabled. */
  allowSignup: boolean;
  /** Host session lifetime (opaque cookie); default one hour. */
  sessionTtlSeconds: number;
  /** Embed assertion lifetime; must be at most 300 seconds. */
  assertionTtlSeconds: number;
  /** Emails that receive role "admin" in the embed assertion; others are "member". */
  adminEmails: string[];
  /** Optional P-256 private key PEM; when absent an ephemeral key is generated at startup. */
  signingKeyFile: string | undefined;
  /** Optional kid for the assertion key. */
  kid: string;
};

function originOf(name: string, value: string | undefined): string {
  const url = URL.canParse(value ?? "") ? new URL(value as string) : null;
  const loopback =
    url?.hostname === "127.0.0.1" ||
    url?.hostname === "[::1]" ||
    url?.hostname === "::1";
  if (
    !url ||
    !(url.protocol === "https:" || (url.protocol === "http:" && loopback)) ||
    url.href !== `${url.origin}/`
  ) {
    throw new Error(`${name} must be an https origin (http only on loopback)`);
  }
  return url.origin;
}

function positiveInt(
  name: string,
  value: string | undefined,
  fallback: number,
  max?: number,
): number {
  if (value === undefined || value.trim() === "") return fallback;
  if (!/^\d+$/.test(value.trim())) {
    throw new Error(`${name} must be a whole number`);
  }
  const parsed = Number(value.trim());
  if (parsed < 1 || (max !== undefined && parsed > max)) {
    throw new Error(
      max === undefined
        ? `${name} must be at least 1`
        : `${name} must be between 1 and ${max}`,
    );
  }
  return parsed;
}

/** Parse and validate the PoC host settings from names only; never logs values. */
export function parseHostConfig(
  env: Record<string, string | undefined>,
): HostConfig {
  const hostOrigin = originOf(
    "IPIX_EMBED_HOST_ORIGIN",
    env.IPIX_EMBED_HOST_ORIGIN,
  );
  const openbotApiOrigin = originOf(
    "IPIX_EMBED_OPENBOT_API_ORIGIN",
    env.IPIX_EMBED_OPENBOT_API_ORIGIN ?? "http://127.0.0.1:3301",
  );
  const openbotAudience = originOf(
    "IPIX_EMBED_AUDIENCE",
    env.IPIX_EMBED_AUDIENCE ?? openbotApiOrigin,
  );
  const supabaseUrl = originOf(
    "IPIX_EMBED_SUPABASE_URL",
    env.IPIX_EMBED_SUPABASE_URL,
  );
  const supabasePublishableKey =
    env.IPIX_EMBED_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  if (!supabasePublishableKey.startsWith("sb_publishable_")) {
    throw new Error(
      "IPIX_EMBED_SUPABASE_PUBLISHABLE_KEY must be a publishable key",
    );
  }
  const appDistDir = env.IPIX_EMBED_APP_DIST_DIR?.trim() ?? "";
  if (!appDistDir) {
    throw new Error("IPIX_EMBED_APP_DIST_DIR is required");
  }
  const hostUrl = new URL(hostOrigin);
  const configuredPort = hostUrl.port ? Number(hostUrl.port) : 4180;
  const port = positiveInt(
    "IPIX_EMBED_HOST_PORT",
    env.IPIX_EMBED_HOST_PORT,
    configuredPort,
    65535,
  );
  const adminEmails = (env.IPIX_EMBED_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return {
    hostOrigin,
    port,
    openbotApiOrigin,
    openbotAudience,
    appDistDir,
    supabaseUrl,
    supabasePublishableKey,
    allowSignup: env.IPIX_EMBED_DEV_SIGNUP?.trim() === "1",
    sessionTtlSeconds: positiveInt(
      "IPIX_EMBED_SESSION_TTL_SECONDS",
      env.IPIX_EMBED_SESSION_TTL_SECONDS,
      3600,
      34560000,
    ),
    assertionTtlSeconds: positiveInt(
      "IPIX_EMBED_ASSERTION_TTL_SECONDS",
      env.IPIX_EMBED_ASSERTION_TTL_SECONDS,
      120,
      300,
    ),
    adminEmails,
    signingKeyFile: env.IPIX_EMBED_SIGNING_KEY_FILE?.trim() || undefined,
    kid: env.IPIX_EMBED_KID?.trim() || "ipix-poc-1",
  };
}
