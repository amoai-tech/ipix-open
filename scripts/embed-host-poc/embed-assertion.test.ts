import { afterAll, beforeAll, expect, test } from "bun:test";
import { remoteEmbedKeys, verifyEmbedToken } from "../../shared/embed-token";
import {
  type AssertionKey,
  EMBED_SESSION_TYP,
  jwksOf,
  makeEphemeralKey,
  signEmbedAssertion,
} from "./embed-assertion";

/**
 * Local proof that the host's ES256 assertion satisfies the same verifier OpenBot's server and
 * `scripts/check-embed-token.ts` use. It proves the token contract only; it is not proof that a
 * running OpenBot accepted a session.
 */

let key: AssertionKey;
let jwks: ReturnType<typeof Bun.serve>;
let jwksUrl: URL;

const issuer = "http://127.0.0.1:4180";
const audience = "http://127.0.0.1:3301";
const claims = {
  issuer,
  audience,
  subject: "8d4c1a5e-2f7b-4a10-9b3a-1f2e3d4c5b6a",
  email: "qa@example.com",
  name: "QA Person",
  role: "member" as const,
};

beforeAll(() => {
  key = makeEphemeralKey("ipix-test-1");
  jwks = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/.well-known/jwks.json") {
        return new Response("not found", { status: 404 });
      }
      return Response.json(jwksOf([key]));
    },
  });
  jwksUrl = new URL("/.well-known/jwks.json", jwks.url);
});

afterAll(async () => {
  await jwks.stop(true);
});

async function verify(token: string) {
  return verifyEmbedToken(token, {
    use: "session",
    issuer,
    audience,
    keys: remoteEmbedKeys(jwksUrl),
  });
}

test("a signed assertion passes the shared OpenBot verifier", async () => {
  const { token } = signEmbedAssertion(key, claims, { ttlSeconds: 120 });
  const verified = await verify(token);
  expect(verified.subject).toBe(claims.subject);
  expect(verified.email).toBe(claims.email);
  expect(verified.name).toBe(claims.name);
  expect(verified.role).toBe("member");
  expect(verified.organization).toBeNull();
  expect(verified.issuer).toBe(issuer);
  expect(verified.expiresAt.getTime()).toBeGreaterThan(Date.now());
  const header = JSON.parse(
    Buffer.from(token.split(".")[0] ?? "", "base64url").toString("utf8"),
  );
  expect(header).toEqual({
    alg: "ES256",
    kid: key.kid,
    typ: EMBED_SESSION_TYP,
  });
});

test("each assertion gets a fresh jti and a lifetime of at most 300 seconds", async () => {
  const first = signEmbedAssertion(key, claims, { ttlSeconds: 120 });
  const second = signEmbedAssertion(key, claims, { ttlSeconds: 120 });
  expect(first.jti).not.toBe(second.jti);
  const payload = JSON.parse(
    Buffer.from(first.token.split(".")[1] ?? "", "base64url").toString("utf8"),
  );
  expect(payload.jti).toBe(first.jti);
  expect(payload.exp - payload.iat).toBe(120);
  expect(payload.exp - payload.iat).toBeLessThanOrEqual(300);
});

test("the lifetime limit is enforced when signing", () => {
  expect(() => signEmbedAssertion(key, claims, { ttlSeconds: 301 })).toThrow(
    /between 1 and 300/,
  );
  expect(() => signEmbedAssertion(key, claims, { ttlSeconds: 0 })).toThrow(
    /between 1 and 300/,
  );
});

test("another audience or issuer is refused", async () => {
  const wrongAudience = signEmbedAssertion(
    key,
    { ...claims, audience: "http://127.0.0.1:9999" },
    { ttlSeconds: 120 },
  );
  await expect(verify(wrongAudience.token)).rejects.toThrow(/aud/i);
  const wrongIssuer = signEmbedAssertion(
    key,
    { ...claims, issuer: "http://127.0.0.1:9999" },
    { ttlSeconds: 120 },
  );
  await expect(verify(wrongIssuer.token)).rejects.toThrow(/iss/i);
});

test("an expired assertion is refused and an amended payload fails its signature", async () => {
  const expired = signEmbedAssertion(key, claims, {
    ttlSeconds: 60,
    now: () => new Date(Date.now() - 120_000),
  });
  await expect(verify(expired.token)).rejects.toThrow(/expired|exp/i);
  const valid = signEmbedAssertion(key, claims, { ttlSeconds: 120 });
  const [header, payload, signature] = valid.token.split(".");
  const changed = JSON.parse(
    Buffer.from(payload ?? "", "base64url").toString("utf8"),
  );
  changed.email = "attacker@example.com";
  const amended = `${header}.${Buffer.from(JSON.stringify(changed)).toString(
    "base64url",
  )}.${signature}`;
  await expect(verify(amended)).rejects.toThrow();
});

test("a token signed by another key is refused", async () => {
  const other = makeEphemeralKey("ipix-test-1");
  const forged = signEmbedAssertion(other, claims, { ttlSeconds: 120 });
  await expect(verify(forged.token)).rejects.toThrow();
});
