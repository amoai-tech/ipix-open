/**
 * Dev-only iPix embedded-OpenBot host shell (identity PoC, Slice 1).
 *
 * It serves the OpenBot web-app build at the host origin, signs a local QA person in with
 * Supabase password auth, keeps the Supabase session behind an opaque HttpOnly cookie, and
 * mints short-lived ES256 embed assertions. No first-party Supabase token is returned to the
 * browser, OpenBot, MCP, an agent or a model. No production route or config is touched.
 *
 * Run with: bun --no-env-file scripts/embed-host-poc/server.ts
 */

import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import type { HostConfig } from "./config";
import { parseHostConfig } from "./config";
import {
  type AssertionKey,
  jwksOf,
  loadKeyFromPem,
  makeEphemeralKey,
  signEmbedAssertion,
} from "./embed-assertion";
import { errorPage, injectEmbedBootstrap, loginPage } from "./host-shell";
import { type HostSession, SessionStore } from "./session-store";
import {
  createSupabaseAuth,
  type SupabaseAuth,
  SupabaseAuthError,
  type SupabaseSession,
  type SupabaseUser,
} from "./supabase-auth";

const SESSION_COOKIE = "ipix_embed_host_session";
const CSRF_COOKIE = "ipix_embed_host_csrf";
const MAX_BODY_BYTES = 16 * 1024;

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function securityHeaders(): Headers {
  return new Headers({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
}

function json(
  status: number,
  body: unknown,
  extra?: { headers?: Headers; cookies?: string[] },
): Response {
  const headers = extra?.headers ?? securityHeaders();
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  for (const cookie of extra?.cookies ?? [])
    headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

function html(
  status: number,
  body: string,
  extra?: { headers?: Headers; cookies?: string[] },
): Response {
  const headers = extra?.headers ?? securityHeaders();
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  for (const cookie of extra?.cookies ?? [])
    headers.append("Set-Cookie", cookie);
  return new Response(body, { status, headers });
}

function parseCookies(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf("=");
    if (index < 0) continue;
    const name = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

function cookieHeader(
  config: HostConfig,
  name: string,
  value: string,
  options: { httpOnly: boolean; maxAgeSeconds?: number },
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "SameSite=Lax",
  ];
  if (options.httpOnly) parts.push("HttpOnly");
  if (new URL(config.hostOrigin).protocol === "https:") parts.push("Secure");
  if (options.maxAgeSeconds !== undefined) {
    parts.push(`Max-Age=${options.maxAgeSeconds}`);
  }
  return parts.join("; ");
}

function clearCookieHeader(
  config: HostConfig,
  name: string,
  httpOnly: boolean,
) {
  return cookieHeader(config, name, "", { httpOnly, maxAgeSeconds: 0 });
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return { ok: false };
  }
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return { ok: false };
  try {
    const value = JSON.parse(text) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false };
    }
    return { ok: true, value: value as Record<string, unknown> };
  } catch {
    return { ok: false };
  }
}

function credentialsOf(
  body: Record<string, unknown>,
): { email: string; password: string } | undefined {
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email.includes("@") || email.length > 254) return undefined;
  if (password.length < 8 || password.length > 200) return undefined;
  return { email, password };
}

function nameOf(user: {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}): string {
  for (const key of ["name", "full_name", "display_name"] as const) {
    const value = user.user_metadata?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return user.email ?? "";
}

function verifiedEmailOf(user: {
  email?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
}): string | undefined {
  const email = user.email?.trim() ?? "";
  if (!email) return undefined;
  // Only an address Supabase has verified may go into the embed token's email claim.
  if (!user.email_confirmed_at && !user.confirmed_at) return undefined;
  return email;
}

function isStaticPath(pathname: string): boolean {
  return (
    pathname.startsWith("/assets/") ||
    (pathname !== "/" &&
      !pathname.endsWith("/") &&
      extname(pathname) !== "" &&
      extname(pathname) !== ".html")
  );
}

async function serveStatic(
  config: HostConfig,
  pathname: string,
  method: string,
): Promise<Response> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return new Response("Bad path", { status: 400 });
  }
  if (decoded.includes("\0")) return new Response("Bad path", { status: 400 });
  const root = resolve(config.appDistDir);
  const target = resolve(root, `.${decoded}`);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const info = await stat(target);
    if (!info.isFile()) return new Response("Not found", { status: 404 });
    const headers = securityHeaders();
    headers.set(
      "Content-Type",
      CONTENT_TYPES[extname(target).toLowerCase()] ??
        "application/octet-stream",
    );
    headers.set("Cache-Control", "public, max-age=300");
    if (method === "HEAD") return new Response(null, { headers });
    return new Response(await readFile(target), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

function methodNotAllowed(allow: string): Response {
  const headers = securityHeaders();
  headers.set("Allow", allow);
  return json(405, { code: "METHOD_NOT_ALLOWED" }, { headers });
}

export type HostDeps = {
  auth?: SupabaseAuth;
  key?: AssertionKey;
  now?: () => Date;
};

export type HostHandler = (request: Request) => Promise<Response>;

export function createHostHandler(
  config: HostConfig,
  deps: HostDeps = {},
): HostHandler {
  const key =
    deps.key ??
    (config.signingKeyFile
      ? loadKeyFromPem(
          // The PEM path is local dev configuration; read once at startup.
          readFileSync(config.signingKeyFile, "utf8"),
          config.kid,
        )
      : makeEphemeralKey(config.kid));
  const auth =
    deps.auth ??
    createSupabaseAuth({
      url: config.supabaseUrl,
      publishableKey: config.supabasePublishableKey,
    });
  const sessions = new SessionStore(config.sessionTtlSeconds);
  const now = deps.now ?? (() => new Date());

  function originOk(request: Request): boolean {
    return request.headers.get("origin") === config.hostOrigin;
  }

  function sessionOf(request: Request): HostSession | undefined {
    const cookies = parseCookies(request.headers.get("cookie"));
    return sessions.get(cookies[SESSION_COOKIE], now().getTime());
  }

  function csrfOk(request: Request, session: HostSession): boolean {
    const supplied = request.headers.get("x-ipix-csrf") ?? "";
    return supplied !== "" && safeEqual(supplied, session.csrf);
  }

  function setSessionCookies(session: HostSession): string[] {
    return [
      cookieHeader(config, SESSION_COOKIE, session.id, {
        httpOnly: true,
        maxAgeSeconds: config.sessionTtlSeconds,
      }),
      cookieHeader(config, CSRF_COOKIE, session.csrf, {
        httpOnly: false,
        maxAgeSeconds: config.sessionTtlSeconds,
      }),
    ];
  }

  function clearSessionCookies(): string[] {
    return [
      clearCookieHeader(config, SESSION_COOKIE, true),
      clearCookieHeader(config, CSRF_COOKIE, false),
    ];
  }

  function sessionFromAuth(supabase: SupabaseSession): HostSession | undefined {
    const email = verifiedEmailOf(supabase.user);
    if (!email) return undefined;
    return sessions.create({
      userId: supabase.user.id,
      email,
      name: nameOf(supabase.user),
      accessToken: supabase.accessToken,
      refreshToken: supabase.refreshToken,
      expiresInSeconds: supabase.expiresInSeconds,
      now: now().getTime(),
    });
  }

  async function freshAccess(session: HostSession): Promise<boolean> {
    if (session.accessExpiresAt > now().getTime() + 60_000) return true;
    try {
      const refreshed = await auth.refresh(session.refreshToken);
      const email = verifiedEmailOf(refreshed.user);
      if (!email) return false;
      session.userId = refreshed.user.id;
      session.email = email;
      session.name = nameOf(refreshed.user);
      session.accessToken = refreshed.accessToken;
      session.refreshToken = refreshed.refreshToken;
      session.accessExpiresAt =
        now().getTime() + refreshed.expiresInSeconds * 1000;
      return true;
    } catch {
      return false;
    }
  }

  async function handleSignIn(request: Request): Promise<Response> {
    if (!originOk(request)) return json(403, { code: "ORIGIN" });
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return json(400, { code: "INVALID_INPUT" });
    const credentials = credentialsOf(parsed.value);
    if (!credentials) return json(400, { code: "INVALID_INPUT" });
    try {
      const supabase = await auth.signInWithPassword(
        credentials.email,
        credentials.password,
      );
      const session = sessionFromAuth(supabase);
      if (!session) return json(403, { code: "EMAIL_UNVERIFIED" });
      return json(200, { ok: true }, { cookies: setSessionCookies(session) });
    } catch (error) {
      if (
        error instanceof SupabaseAuthError &&
        [400, 401, 422].includes(error.status)
      ) {
        return json(401, { code: "INVALID_CREDENTIALS" });
      }
      return json(503, { code: "AUTH_UNAVAILABLE" });
    }
  }

  async function handleSignUp(request: Request): Promise<Response> {
    if (!config.allowSignup) return json(404, { code: "NOT_FOUND" });
    if (!originOk(request)) return json(403, { code: "ORIGIN" });
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return json(400, { code: "INVALID_INPUT" });
    const credentials = credentialsOf(parsed.value);
    if (!credentials) return json(400, { code: "INVALID_INPUT" });
    try {
      await auth.signUp(credentials.email, credentials.password);
      const supabase = await auth.signInWithPassword(
        credentials.email,
        credentials.password,
      );
      const session = sessionFromAuth(supabase);
      if (!session) return json(403, { code: "EMAIL_UNVERIFIED" });
      return json(200, { ok: true }, { cookies: setSessionCookies(session) });
    } catch (error) {
      if (error instanceof SupabaseAuthError) {
        if (
          error.status === 409 ||
          /exists|registered/i.test(error.code + error.message)
        ) {
          return json(409, { code: "USER_EXISTS" });
        }
        if ([400, 422].includes(error.status)) {
          return json(400, { code: "INVALID_INPUT" });
        }
      }
      return json(503, { code: "AUTH_UNAVAILABLE" });
    }
  }

  async function handleSignOut(request: Request): Promise<Response> {
    if (!originOk(request)) return json(403, { code: "ORIGIN" });
    const session = sessionOf(request);
    if (session) {
      if (!csrfOk(request, session)) return json(403, { code: "CSRF" });
      try {
        await auth.signOut(session.accessToken);
      } catch {
        // Local session is still ended; Supabase session expiry/revoke remains separate.
      }
      sessions.delete(session.id);
    }
    const headers = securityHeaders();
    for (const cookie of clearSessionCookies())
      headers.append("Set-Cookie", cookie);
    return new Response(null, { status: 204, headers });
  }

  async function handleAssertion(request: Request): Promise<Response> {
    if (!originOk(request)) return json(403, { code: "ORIGIN" });
    const session = sessionOf(request);
    if (!session) return json(401, { code: "UNAUTHENTICATED" });
    if (!csrfOk(request, session)) return json(403, { code: "CSRF" });
    if (!(await freshAccess(session))) {
      sessions.delete(session.id);
      return json(
        401,
        { code: "UNAUTHENTICATED" },
        { cookies: clearSessionCookies() },
      );
    }
    let user: SupabaseUser;
    try {
      user = await auth.getUser(session.accessToken);
    } catch (error) {
      if (
        error instanceof SupabaseAuthError &&
        [400, 401, 403].includes(error.status)
      ) {
        sessions.delete(session.id);
        return json(
          401,
          { code: "UNAUTHENTICATED" },
          { cookies: clearSessionCookies() },
        );
      }
      return json(503, { code: "AUTH_UNAVAILABLE" });
    }
    const email = verifiedEmailOf(user);
    if (!email) return json(403, { code: "EMAIL_UNVERIFIED" });
    const role = config.adminEmails.includes(email.toLowerCase())
      ? "admin"
      : "member";
    const signed = signEmbedAssertion(
      key,
      {
        issuer: config.hostOrigin,
        audience: config.openbotAudience,
        subject: user.id,
        email,
        name: nameOf(user),
        role,
      },
      { ttlSeconds: config.assertionTtlSeconds, now },
    );
    return json(
      200,
      { assertion: signed.token },
      {
        headers: securityHeaders(),
      },
    );
  }

  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    try {
      if (pathname === "/.well-known/jwks.json") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return methodNotAllowed("GET, HEAD");
        }
        const headers = securityHeaders();
        headers.set("Content-Type", "application/json; charset=utf-8");
        headers.set("Cache-Control", "public, max-age=300");
        const body = JSON.stringify(jwksOf([key]));
        return new Response(request.method === "HEAD" ? null : body, {
          headers,
        });
      }
      if (pathname === "/__host/login") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return methodNotAllowed("GET, HEAD");
        }
        if (sessionOf(request)) {
          return new Response(null, {
            status: 302,
            headers: { Location: "/" },
          });
        }
        return html(200, request.method === "HEAD" ? "" : loginPage(config));
      }
      if (pathname === "/__host/api/sign-in") {
        if (request.method !== "POST") return methodNotAllowed("POST");
        return await handleSignIn(request);
      }
      if (pathname === "/__host/api/sign-up") {
        if (request.method !== "POST") return methodNotAllowed("POST");
        return await handleSignUp(request);
      }
      if (pathname === "/__host/api/sign-out") {
        if (request.method !== "POST") return methodNotAllowed("POST");
        return await handleSignOut(request);
      }
      if (pathname === "/__host/api/embed/assertion") {
        if (request.method !== "POST") return methodNotAllowed("POST");
        return await handleAssertion(request);
      }
      if (pathname === "/__host" || pathname.startsWith("/__host/")) {
        return json(404, { code: "NOT_FOUND" });
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        return methodNotAllowed("GET, HEAD");
      }
      if (isStaticPath(pathname)) {
        return await serveStatic(config, pathname, request.method);
      }
      if (!sessionOf(request)) {
        return new Response(null, {
          status: 302,
          headers: { Location: "/__host/login", "Cache-Control": "no-store" },
        });
      }
      let appHtml: string;
      try {
        appHtml = await readFile(
          resolve(config.appDistDir, "index.html"),
          "utf8",
        );
      } catch {
        return html(
          503,
          errorPage(
            "OpenBot app build not found",
            "Set IPIX_EMBED_APP_DIST_DIR to the built OpenBot web app directory.",
          ),
        );
      }
      return html(
        200,
        request.method === "HEAD" ? "" : injectEmbedBootstrap(appHtml, config),
      );
    } catch (error) {
      // Never log cookies, tokens, credentials or request bodies.
      console.error(
        "ipix-embed-host-poc request failed",
        request.method,
        pathname,
        error instanceof Error ? error.name : "unknown",
      );
      return json(500, { code: "UNAVAILABLE" });
    }
  };
}

export type StartedHost = {
  url: string;
  port: number;
  config: HostConfig;
  stop: () => Promise<void>;
};

export function startHostServer(
  input: HostConfig,
  deps: HostDeps = {},
): StartedHost {
  const config: HostConfig = { ...input };
  const handler = createHostHandler(config, deps);
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: config.port,
    maxRequestBodySize: MAX_BODY_BYTES,
    fetch: handler,
  });
  const port = server.port ?? config.port;
  if (config.port === 0) {
    // A test asked for an ephemeral port: make the configured origin match it before requests.
    config.hostOrigin = `http://127.0.0.1:${port}`;
  }
  return {
    url: config.hostOrigin,
    port,
    config,
    stop: async () => {
      await server.stop(true);
    },
  };
}

if (import.meta.main) {
  // Bun loads a `.env` automatically unless asked not to; the PoC README and all commands use
  // `bun --no-env-file`, and no repository `.env` is read by this code.
  const config = parseHostConfig(process.env);
  const started = startHostServer(config);
  console.log(
    `iPix embed host PoC listening on ${started.url} (OpenBot API ${config.openbotApiOrigin})`,
  );
}
