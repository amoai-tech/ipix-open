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
