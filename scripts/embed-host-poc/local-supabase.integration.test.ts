import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { remoteEmbedKeys, verifyEmbedToken } from "../../shared/embed-token";
import type { HostConfig } from "./config";
import { startHostServer } from "./server";

/**
 * Opt-in LOCAL/INTEGRATION check against a running local Supabase Auth (no schema, RLS or hosted
 * data touched; only the Auth signup/token/user/logout routes). Run with:
 *
 *   IPIX_EMBED_IT=1 \
 *   IPIX_EMBED_IT_SUPABASE_URL=http://127.0.0.1:56321 \
 *   IPIX_EMBED_IT_SUPABASE_PUBLISHABLE_KEY=sb_publishable_... \
 *   bun test scripts/embed-host-poc/local-supabase.integration.test.ts
 *
 * It creates one throwaway local QA user through the host's dev-only sign-up route and leaves it
 * in the local Auth instance. It proves the host's Supabase password exchange and assertion; it is
 * not OpenBot session acceptance.
 */

const run = process.env.IPIX_EMBED_IT === "1";
const supabaseUrl = process.env.IPIX_EMBED_IT_SUPABASE_URL ?? "";
const supabaseKey = process.env.IPIX_EMBED_IT_SUPABASE_PUBLISHABLE_KEY ?? "";

const workDir = mkdtempSync(join(tmpdir(), "ipix-embed-host-it-"));
const appDistDir = join(workDir, "app");
mkdirSync(join(appDistDir, "assets"), { recursive: true });
writeFileSync(
  join(appDistDir, "index.html"),
  `<!doctype html><html><head><title>OpenBot fixture</title></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>`,
);
writeFileSync(
  join(appDistDir, "assets", "app.js"),
  "export const fixture = 1;",
);

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

function cookieValue(response: Response, name: string): string | undefined {
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie") ?? ""];
  for (const cookie of cookies) {
    const first = cookie.split(";")[0] ?? "";
    const [key, ...rest] = first.split("=");
    if (key?.trim() === name) return rest.join("=").trim();
  }
  return undefined;
}

test.skipIf(!run)(
  "real local Supabase password signup/login yields a verifiable embed assertion",
  async () => {
    expect(supabaseUrl).not.toBe("");
    expect(supabaseKey.startsWith("sb_publishable_")).toBe(true);
    const config: HostConfig = {
      hostOrigin: "http://127.0.0.1:1",
      port: 0,
      openbotApiOrigin: "http://127.0.0.1:3301",
      openbotAudience: "http://127.0.0.1:3301",
      appDistDir,
      supabaseUrl,
      supabasePublishableKey: supabaseKey,
      allowSignup: true,
      sessionTtlSeconds: 3600,
      assertionTtlSeconds: 120,
      adminEmails: [],
      signingKeyFile: undefined,
      kid: "ipix-it-1",
    };
    const host = startHostServer(config);
    const email = `embed-host-it-${Date.now()}-${crypto
      .randomUUID()
      .slice(0, 8)}@example.com`;
    const password = `Poc-${crypto.randomUUID()}`;
    try {
      const signup = await fetch(`${host.url}/__host/api/sign-up`, {
        method: "POST",
        headers: {
          origin: host.url,
          "content-type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });
      expect(signup.status).toBe(200);
      expect(await signup.json()).toEqual({ ok: true });
      const session = cookieValue(signup, "ipix_embed_host_session");
      const csrf = cookieValue(signup, "ipix_embed_host_csrf");
      expect(session).toBeString();
      expect(csrf).toBeString();
      const cookie = `ipix_embed_host_session=${session}`;
      const assertionResponse = await fetch(
        `${host.url}/__host/api/embed/assertion`,
        {
          method: "POST",
          headers: {
            origin: host.url,
            cookie,
            "x-ipix-csrf": csrf as string,
            "content-type": "application/json",
          },
          body: "{}",
        },
      );
      expect(assertionResponse.status).toBe(200);
      const assertionBody = (await assertionResponse.json()) as {
        assertion: string;
      };
      const verified = await verifyEmbedToken(assertionBody.assertion, {
        use: "session",
        issuer: host.url,
        audience: config.openbotAudience,
        keys: remoteEmbedKeys(new URL("/.well-known/jwks.json", host.url)),
      });
      expect(verified.email).toBe(email);
      expect(verified.subject.length).toBeGreaterThan(10);
      expect(verified.issuer).toBe(host.url);
      expect(verified.expiresAt.getTime()).toBeGreaterThan(Date.now());
      expect(verified.expiresAt.getTime()).toBeLessThanOrEqual(
        Date.now() + 300_000,
      );

      const signout = await fetch(`${host.url}/__host/api/sign-out`, {
        method: "POST",
        headers: {
          origin: host.url,
          cookie,
          "x-ipix-csrf": csrf as string,
          "content-type": "application/json",
        },
        body: "{}",
      });
      expect(signout.status).toBe(204);

      const signIn = await fetch(`${host.url}/__host/api/sign-in`, {
        method: "POST",
        headers: {
          origin: host.url,
          "content-type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });
      expect(signIn.status).toBe(200);
      const bad = await fetch(`${host.url}/__host/api/sign-in`, {
        method: "POST",
        headers: {
          origin: host.url,
          "content-type": "application/json",
        },
        body: JSON.stringify({ email, password: "definitely-wrong-password" }),
      });
      expect(bad.status).toBe(401);
    } finally {
      await host.stop();
    }
  },
);
