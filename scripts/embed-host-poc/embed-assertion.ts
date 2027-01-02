/**
 * ES256 embed-session assertions for the dev-only host shell.
 *
 * The OpenBot contract is in docs/configuration.md "Embedded sign-in": a short-lived
 * `openbot-embed-session+jwt`, one key id, and a JWKS the server fetches. Signing is done
 * with Node's crypto so the host has no dependency on the app's runtime; tests verify the
 * result with the same `shared/embed-token.ts` checker OpenBot uses.
 */
import {
  createPrivateKey,
  createPublicKey,
  sign as cryptoSign,
  generateKeyPairSync,
  type KeyObject,
  randomUUID,
} from "node:crypto";

export const EMBED_SESSION_TYP = "openbot-embed-session+jwt";
export const MAX_ASSERTION_TTL_SECONDS = 300;

export type AssertionKey = {
  kid: string;
  privateKey: KeyObject;
  publicJwk: {
    kty: string;
    crv: string;
    x: string;
    y: string;
    kid: string;
    alg: string;
    use: string;
  };
};

function publicJwkOf(
  publicKey: KeyObject,
  kid: string,
): AssertionKey["publicJwk"] {
  const jwk = publicKey.export({ format: "jwk" }) as Record<string, unknown>;
  if (
    jwk.kty !== "EC" ||
    jwk.crv !== "P-256" ||
    typeof jwk.x !== "string" ||
    typeof jwk.y !== "string"
  ) {
    throw new Error("signing key must be a P-256 EC key");
  }
  return {
    kty: "EC",
    crv: "P-256",
    x: jwk.x,
    y: jwk.y,
    kid,
    alg: "ES256",
    use: "sig",
  };
}

/** A fresh P-256 key for the lifetime of one dev server. */
export function makeEphemeralKey(kid: string): AssertionKey {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  return { kid, privateKey, publicJwk: publicJwkOf(publicKey, kid) };
}

/** Load a P-256 private key PEM; the public JWK is derived from it. */
export function loadKeyFromPem(pem: string, kid: string): AssertionKey {
  const privateKey = createPrivateKey(pem);
  if (privateKey.asymmetricKeyType !== "ec") {
    throw new Error("signing key must be an EC P-256 private key");
  }
  const publicKey = createPublicKey(privateKey);
  return { kid, privateKey, publicJwk: publicJwkOf(publicKey, kid) };
}

export function jwksOf(keys: readonly AssertionKey[]) {
  return { keys: keys.map((key) => key.publicJwk) };
}

const b64url = (value: string | Buffer) =>
  Buffer.from(value).toString("base64url");

export type AssertionClaims = {
  issuer: string;
  audience: string;
  subject: string;
  email: string;
  name: string;
  role: "admin" | "member";
  organization?: { id: string; name: string };
};

/**
 * Sign one one-use embed assertion. `exp - iat` is capped at 300s and `jti` is fresh per call,
 * so the server's single-use `jti` check has a new value on every renewal.
 */
export function signEmbedAssertion(
  key: AssertionKey,
  claims: AssertionClaims,
  options: { ttlSeconds: number; now?: () => Date },
): { token: string; jti: string; expiresAt: Date } {
  const ttl = Math.trunc(options.ttlSeconds);
  if (ttl < 1 || ttl > MAX_ASSERTION_TTL_SECONDS) {
    throw new Error(
      `assertion ttl must be between 1 and ${MAX_ASSERTION_TTL_SECONDS} seconds`,
    );
  }
  const now = options.now?.() ?? new Date();
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + ttl;
  const jti = randomUUID();
  const payload: Record<string, unknown> = {
    iss: claims.issuer,
    aud: claims.audience,
    sub: claims.subject,
    email: claims.email,
    name: claims.name,
    role: claims.role,
    iat,
    exp,
    jti,
  };
  if (claims.organization) payload.org = claims.organization;
  const header = { alg: "ES256", kid: key.kid, typ: EMBED_SESSION_TYP };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(
    JSON.stringify(payload),
  )}`;
  const signature = cryptoSign("sha256", Buffer.from(signingInput), {
    key: key.privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return {
    token: `${signingInput}.${b64url(signature)}`,
    jti,
    expiresAt: new Date(exp * 1000),
  };
}
