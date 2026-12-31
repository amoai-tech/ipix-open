// Claims already verified by the Supabase middleware.
type Claims = {
  aud?: unknown;
  client_id?: unknown;
  role?: unknown;
  is_anonymous?: unknown;
};

/** Only an app's token that the audience hook addressed to this server. */
export function acceptsMcpToken(claims: Claims, resource: string): boolean {
  return (
    resource !== "" &&
    Array.isArray(claims.aud) &&
    claims.aud.includes(resource) &&
    claims.role === "authenticated" &&
    claims.is_anonymous === false &&
    typeof claims.client_id === "string"
  );
}

/**
 * The answer when Supabase Auth could not confirm the session: an outage must not look like a
 * revoked token. An ended session arrives as 400, a banned user as 403.
 */
export function sessionFailureStatus(status: number | undefined): 401 | 503 {
  return !status || status === 429 || status >= 500 ? 503 : 401;
}
