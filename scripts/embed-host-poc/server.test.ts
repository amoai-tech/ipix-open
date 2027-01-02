import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { remoteEmbedKeys, verifyEmbedToken } from "../../shared/embed-token";
import { checkEmbedToken } from "../check-embed-token";
import type { HostConfig } from "./config";
import { type StartedHost, startHostServer } from "./server";

/**
 * Host-shell tests against a real local HTTP identity stub that follows Supabase Auth's
 * password/token/user/logout routes. They prove the host's cookie/session/CSRF/Origin/JWKS
 * contract and that the assertion passes the shared OpenBot checker. They do NOT prove a running
 * OpenBot server accepted an embedded session; that is reported separately as BLOCKED/NOT VERIFIED.
 */

type StubUser = {
  id: string;
  email: string;
  password: string;
  email_confirmed_at: string | null;
  user_metadata: Record<string, unknown>;
};

function startSupabaseStub() {
  const users = new Map<string, StubUser>();
  const access = new Map<string, string>();
  const refresh = new Map<string, string>();
  const token = () => crypto.randomUUID().replaceAll("-", "");
  const newSession = (user: StubUser) => {
    const a = `access-${token()}`;
    const r = `refresh-${token()}`;
    access.set(a, user.email);
    refresh.set(r, user.email);
    return {
      access_token: a,
      refresh_token: r,
      expires_in: 3600,
      user: publicUser(user),
    };
  };
  const publicUser = (user: StubUser) => ({
    id: user.id,
    email: user.email,
    email_confirmed_at: user.email_confirmed_at,
    user_metadata: user.user_metadata,
  });
  const fail = (status: number, body: Record<string, unknown>) =>
    Response.json(body, { status });
  let lastApiKey = "";
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      lastApiKey = request.headers.get("apikey") ?? "";
      if (url.pathname === "/auth/v1/signup" && request.method === "POST") {
        const body = (await request.json()) as {
          email?: string;
          password?: string;
        };
        const email = (body.email ?? "").trim().toLowerCase();
        if (users.has(email)) {
          return fail(422, {
            code: "user_already_exists",
            msg: "User already registered",
          });
        }
        if (!email || (body.password ?? "").length < 8) {
          return fail(400, { msg: "Invalid signup" });
        }
        const user: StubUser = {
          id: crypto.randomUUID(),
          email,
          password: body.password ?? "",
          email_confirmed_at: new Date().toISOString(),
          user_metadata: { name: "QA Person" },
        };
        users.set(email, user);
        return Response.json(publicUser(user));
      }
      if (url.pathname === "/auth/v1/token" && request.method === "POST") {
        const grant = url.searchParams.get("grant_type");
        const body = (await request.json()) as Record<string, string>;
        if (grant === "password") {
          const email = (body.email ?? "").trim().toLowerCase();
          const user = users.get(email);
          if (!user || user.password !== body.password) {
            return fail(400, {
              error: "invalid_grant",
              error_description: "Invalid login credentials",
            });
          }
          return Response.json(newSession(user));
        }
        if (grant === "refresh_token") {
          const email = refresh.get(body.refresh_token ?? "");
          const user = email ? users.get(email) : undefined;
          if (!user) {
            return fail(400, { error: "invalid_grant" });
          }
          refresh.delete(body.refresh_token ?? "");
          return Response.json(newSession(user));
        }
        return fail(400, { error: "unsupported_grant_type" });
      }
      if (url.pathname === "/auth/v1/user" && request.method === "GET") {
        const bearer = request.headers
          .get("authorization")
          ?.replace(/^Bearer /i, "");
        const email = bearer ? access.get(bearer) : undefined;
        const user = email ? users.get(email) : undefined;
        if (!user) {
          return fail(401, {
            code: "session_not_found",
            msg: "Invalid JWT",
          });
        }
        return Response.json(publicUser(user));
      }
      if (url.pathname === "/auth/v1/logout" && request.method === "POST") {
        const bearer = request.headers
          .get("authorization")
          ?.replace(/^Bearer /i, "");
        if (bearer) access.delete(bearer);
        return new Response(null, { status: 204 });
      }
      return fail(404, { msg: "not found" });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    users,
    apiKeys: () => lastApiKey,
    stop: () => server.stop(true),
  };
}

function makeConfig(supabaseUrl: string, appDistDir: string): HostConfig {
  return {
    hostOrigin: "http://127.0.0.1:1",
    port: 0,
    openbotApiOrigin: "http://127.0.0.1:3301",
    openbotAudience: "http://127.0.0.1:3301",
    appDistDir,
    supabaseUrl,
    supabasePublishableKey: "sb_publishable_test_only",
    allowSignup: true,
    sessionTtlSeconds: 3600,
    assertionTtlSeconds: 120,
    adminEmails: [],
    signingKeyFile: undefined,
    kid: "ipix-test-1",
  };
}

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

function setCookieHeaders(response: Response): string[] {
  return typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") ?? ""];
}

let stub: ReturnType<typeof startSupabaseStub>;
let host: StartedHost;
let appDistDir: string;
let workDir: string;

beforeAll(() => {
  workDir = mkdtempSync(join(tmpdir(), "ipix-embed-host-poc-"));
  appDistDir = join(workDir, "app");
  mkdirSync(join(appDistDir, "assets"), { recursive: true });
  writeFileSync(
    join(appDistDir, "index.html"),
    `<!doctype html><html><head><title>OpenBot fixture</title></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>`,
  );
  writeFileSync(
    join(appDistDir, "assets", "app.js"),
    "export const fixture = 1;",
  );
});

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

beforeEach(() => {
  stub = startSupabaseStub();
  host = startHostServer(makeConfig(stub.url, appDistDir));
});

afterEach(async () => {
  await host.stop();
  await stub.stop();
});

type CallOptions = {
  method?: string;
  cookie?: string;
  csrf?: string;
  origin?: string;
  body?: unknown;
  contentType?: string;
};

async function call(path: string, options: CallOptions = {}) {
  const headers = new Headers();
  if (options.origin !== undefined) headers.set("origin", options.origin);
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.csrf) headers.set("x-ipix-csrf", options.csrf);
  if (options.body !== undefined) {
    headers.set("content-type", options.contentType ?? "application/json");
  }
  return fetch(`${host.url}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.body === undefined
        ? undefined
        : typeof options.body === "string"
          ? options.body
          : JSON.stringify(options.body),
    redirect: "manual",
  });
}

async function createAndSignIn(email = "qa@example.com") {
  const response = await call("/__host/api/sign-up", {
    method: "POST",
    origin: host.url,
    body: { email, password: "correct-horse-battery" },
  });
  expect(response.status).toBe(200);
  const session = cookieValue(response, "ipix_embed_host_session");
  const csrf = cookieValue(response, "ipix_embed_host_csrf");
  expect(session).toBeString();
  expect(csrf).toBeString();
  return { session: session as string, csrf: csrf as string };
}

test("unauthenticated app navigation redirects to the host login page, which carries no config", async () => {
  const response = await call("/");
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("/__host/login");
  const login = await call("/__host/login");
  const body = await login.text();
  expect(body).toContain("iPix host sign-in");
  expect(body).not.toContain("__OPENBOT_EMBED__");
  expect(body).not.toContain("access_token");
  expect(login.headers.get("cache-control")).toBe("no-store");
});

test("origin, content-type and credential failures are refused", async () => {
  const missingOrigin = await call("/__host/api/sign-in", {
    method: "POST",
    body: { email: "qa@example.com", password: "correct-horse-battery" },
  });
  expect(missingOrigin.status).toBe(403);
  const wrongOrigin = await call("/__host/api/sign-in", {
    method: "POST",
    origin: "http://127.0.0.1:9999",
    body: { email: "qa@example.com", password: "correct-horse-battery" },
  });
  expect(wrongOrigin.status).toBe(403);
  const form = await call("/__host/api/sign-in", {
    method: "POST",
    origin: host.url,
    body: "email=qa%40example.com&password=x",
    contentType: "application/x-www-form-urlencoded",
  });
  expect(form.status).toBe(400);
  await call("/__host/api/sign-up", {
    method: "POST",
    origin: host.url,
    body: { email: "qa@example.com", password: "correct-horse-battery" },
  });
  const bad = await call("/__host/api/sign-in", {
    method: "POST",
    origin: host.url,
    body: { email: "qa@example.com", password: "wrong-password" },
  });
  expect(bad.status).toBe(401);
});

test("sign-in sets an opaque HttpOnly session cookie and a CSRF cookie; tokens stay server-side", async () => {
  await call("/__host/api/sign-up", {
    method: "POST",
    origin: host.url,
    body: { email: "qa@example.com", password: "correct-horse-battery" },
  });
  const response = await call("/__host/api/sign-in", {
    method: "POST",
    origin: host.url,
    body: { email: "qa@example.com", password: "correct-horse-battery" },
  });
  expect(response.status).toBe(200);
  const bodyText = await response.text();
  expect(JSON.parse(bodyText)).toEqual({ ok: true });
  expect(bodyText).not.toContain("access-");
  expect(bodyText).not.toContain("refresh-");
  const cookies = setCookieHeaders(response);
  const session = cookies.find((c) => c.startsWith("ipix_embed_host_session="));
  const csrf = cookies.find((c) => c.startsWith("ipix_embed_host_csrf="));
  expect(session).toContain("HttpOnly");
  expect(session).toContain("SameSite=Lax");
  expect(csrf).not.toContain("HttpOnly");
  expect(csrf).toContain("SameSite=Lax");
  const sessionValue = session?.split(";")[0]?.split("=")[1] ?? "";
  expect(sessionValue.length).toBeGreaterThan(30);
  expect(sessionValue).not.toContain("access-");
  expect(stub.apiKeys()).toBe("sb_publishable_test_only");
});

test("the authenticated app HTML injects the embed bootstrap and serves app assets", async () => {
  const { session, csrf } = await createAndSignIn();
  const app = await call("/", { cookie: `ipix_embed_host_session=${session}` });
  expect(app.status).toBe(200);
  expect(app.headers.get("content-type")).toContain("text/html");
  expect(app.headers.get("content-security-policy")).toContain(
    "frame-ancestors 'none'",
  );
  expect(app.headers.get("cache-control")).toBe("no-store");
  const body = await app.text();
  expect(body).toContain("window.__OPENBOT_EMBED__");
  expect(body).toContain('"http://127.0.0.1:3301"');
  expect(body).toContain("getAssertion");
  expect(body).toContain("onSignedOut");
  expect(body).toContain("/__host/api/embed/assertion");
  expect(body).toContain("/assets/app.js");
  expect(body).not.toContain("access-");
  expect(body).not.toContain("refresh-");
  const asset = await call("/assets/app.js", {
    cookie: `ipix_embed_host_session=${session}`,
  });
  expect(asset.status).toBe(200);
  expect(asset.headers.get("content-type")).toContain("text/javascript");
  expect(await asset.text()).toContain("fixture");
  const missing = await call("/assets/nope.js");
  expect(missing.status).toBe(404);
  const traversal = await call("/assets/..%2f..%2findex.html");
  expect(traversal.status).toBe(404);
  expect(csrf.length).toBeGreaterThan(30);
});

test("assertion requires cookie, exact Origin and CSRF; accepted token verifies and passes the OpenBot checker", async () => {
  const { session, csrf } = await createAndSignIn("qa@example.com");
  const cookie = `ipix_embed_host_session=${session}`;
  expect(
    (
      await call("/__host/api/embed/assertion", {
        method: "POST",
        origin: host.url,
        cookie,
        body: {},
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await call("/__host/api/embed/assertion", {
        method: "POST",
        origin: "http://127.0.0.1:9999",
        cookie,
        csrf,
        body: {},
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await call("/__host/api/embed/assertion", {
        method: "POST",
        origin: host.url,
        csrf,
        body: {},
      })
    ).status,
  ).toBe(401);
  const wrongCsrf = await call("/__host/api/embed/assertion", {
    method: "POST",
    origin: host.url,
    cookie,
    csrf: "not-the-csrf",
    body: {},
  });
  expect(wrongCsrf.status).toBe(403);
  const first = await call("/__host/api/embed/assertion", {
    method: "POST",
    origin: host.url,
    cookie,
    csrf,
    body: {},
  });
  expect(first.status).toBe(200);
  const firstBody = (await first.json()) as { assertion: string };
  expect(typeof firstBody.assertion).toBe("string");
  expect(firstBody.assertion.split(".")).toHaveLength(3);
  expect(JSON.stringify(firstBody)).not.toContain("access-");
  const second = await call("/__host/api/embed/assertion", {
    method: "POST",
    origin: host.url,
    cookie,
    csrf,
    body: {},
  });
  const secondBody = (await second.json()) as { assertion: string };
  expect(secondBody.assertion).not.toBe(firstBody.assertion);
  const verified = await verifyEmbedToken(firstBody.assertion, {
    use: "session",
    issuer: host.url,
    audience: "http://127.0.0.1:3301",
    keys: remoteEmbedKeys(new URL("/.well-known/jwks.json", host.url)),
  });
  expect(verified.subject).toBe(stub.users.get("qa@example.com")?.id ?? "");
  expect(verified.email).toBe("qa@example.com");
  expect(verified.name).toBe("QA Person");
  const jti = (token: string) =>
    JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    ).jti as string;
  expect(jti(firstBody.assertion)).not.toBe(jti(secondBody.assertion));
  const out: string[] = [];
  const code = await checkEmbedToken(
    [
      "--jwks",
      new URL("/.well-known/jwks.json", host.url).href,
      "--issuer",
      host.url,
      "--audience",
      "http://127.0.0.1:3301",
      "--token",
      firstBody.assertion,
    ],
    {
      stdin: async () => "",
      out: (line) => void out.push(line),
      err: (line) => void out.push(line),
    },
  );
  expect(code).toBe(0);
  expect(out.join("\n")).toContain(
    "OpenBot would accept this token to start a session.",
  );
  expect(out.join("\n")).toContain(
    `sub: ${stub.users.get("qa@example.com")?.id}`,
  );
});

test("sign-out requires CSRF, clears the session and leaves no usable assertion", async () => {
  const { session, csrf } = await createAndSignIn("signout@example.com");
  const cookie = `ipix_embed_host_session=${session}`;
  const wrong = await call("/__host/api/sign-out", {
    method: "POST",
    origin: host.url,
    cookie,
    csrf: "wrong",
    body: {},
  });
  expect(wrong.status).toBe(403);
  expect(
    (
      await call("/__host/api/embed/assertion", {
        method: "POST",
        origin: host.url,
        cookie,
        csrf,
        body: {},
      })
    ).status,
  ).toBe(200);
  const out = await call("/__host/api/sign-out", {
    method: "POST",
    origin: host.url,
    cookie,
    csrf,
    body: {},
  });
  expect(out.status).toBe(204);
  expect(setCookieHeaders(out).join("\n")).toContain("Max-Age=0");
  expect(
    (
      await call("/__host/api/embed/assertion", {
        method: "POST",
        origin: host.url,
        cookie,
        csrf,
        body: {},
      })
    ).status,
  ).toBe(401);
  expect((await call("/", { cookie })).status).toBe(302);
});

test("dev signup is off by default and duplicate users are refused", async () => {
  await host.stop();
  host = startHostServer({
    ...makeConfig(stub.url, appDistDir),
    allowSignup: false,
  });
  const disabled = await call("/__host/api/sign-up", {
    method: "POST",
    origin: host.url,
    body: { email: "new@example.com", password: "correct-horse-battery" },
  });
  expect(disabled.status).toBe(404);
  await host.stop();
  host = startHostServer(makeConfig(stub.url, appDistDir));
  await call("/__host/api/sign-up", {
    method: "POST",
    origin: host.url,
    body: { email: "dup@example.com", password: "correct-horse-battery" },
  });
  const duplicate = await call("/__host/api/sign-up", {
    method: "POST",
    origin: host.url,
    body: { email: "dup@example.com", password: "correct-horse-battery" },
  });
  expect(duplicate.status).toBe(409);
});

test("unverified email gets no assertion", async () => {
  const { session, csrf } = await createAndSignIn("unverified@example.com");
  const user = stub.users.get("unverified@example.com");
  if (!user) throw new Error("missing stub user");
  user.email_confirmed_at = null;
  const response = await call("/__host/api/embed/assertion", {
    method: "POST",
    origin: host.url,
    cookie: `ipix_embed_host_session=${session}`,
    csrf,
    body: {},
  });
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ code: "EMAIL_UNVERIFIED" });
});
