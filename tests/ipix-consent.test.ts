import { describe, expect, test } from "bun:test";
import type {
  AuthorizationDetails,
  OAuthClient,
} from "../services/ipix-consent/client";
import { createAuthClient } from "../services/ipix-consent/client";
import {
  brandDnaOrigins,
  consentConfig,
  shootActions,
} from "../services/ipix-consent/config";
import {
  type ConsentState,
  OAuthConsentController,
} from "../services/ipix-consent/consent";
import { safeNextPath } from "../services/ipix-consent/safe-next-path";

const settings = {
  SUPABASE_URL: "https://project.example.test",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  CONSENT_REDIRECT_ORIGINS:
    "https://openbot.example.test, http://localhost:3001",
};

describe("consent page settings", () => {
  test("accepts https and loopback addresses", () => {
    expect(consentConfig(settings).allowedRedirectOrigins).toEqual([
      "https://openbot.example.test",
      "http://localhost:3001",
    ]);
  });
  test.each([
    { SUPABASE_PUBLISHABLE_KEY: "sb_secret_test" },
    { SUPABASE_PUBLISHABLE_KEY: undefined },
    { SUPABASE_URL: "http://project.example.test" },
    { SUPABASE_URL: "https://project.example.test/path" },
    { CONSENT_REDIRECT_ORIGINS: "" },
    { CONSENT_REDIRECT_ORIGINS: "http://openbot.example.test" },
  ])("refuses to start on %o", (override) => {
    expect(() => consentConfig({ ...settings, ...override })).toThrow();
  });
});

test("sending plans for review is off until exact addresses are allowed", () => {
  const key = "k".repeat(32);
  const origin = "https://openbot.example.test";
  expect(shootActions({ SHOOT_PLAN_SIGNING_KEY: key })).toBeNull();
  expect(shootActions({ SHOOT_ACTION_ALLOWED_ORIGINS: " " })).toBeNull();
  expect(
    shootActions({
      SHOOT_ACTION_ALLOWED_ORIGINS: origin,
      SHOOT_PLAN_SIGNING_KEY: key,
    }),
  ).toEqual({ allowedOrigins: [origin], signingKey: key });
  expect(() =>
    shootActions({
      SHOOT_ACTION_ALLOWED_ORIGINS: origin,
      SHOOT_PLAN_SIGNING_KEY: "short",
    }),
  ).toThrow();
  for (const value of ["*", "http://openbot.example.test", "https://a.test,"]) {
    expect(() =>
      shootActions({
        SHOOT_ACTION_ALLOWED_ORIGINS: value,
        SHOOT_PLAN_SIGNING_KEY: key,
      }),
    ).toThrow();
  }
});

test("Brand DNA review is off until exact addresses are allowed", () => {
  const origin = "https://openbot.example.test";
  expect(brandDnaOrigins({})).toEqual([]);
  expect(brandDnaOrigins({ BRAND_DNA_ALLOWED_ORIGINS: " " })).toEqual([]);
  expect(brandDnaOrigins({ BRAND_DNA_ALLOWED_ORIGINS: origin })).toEqual([
    origin,
  ]);
  for (const value of ["*", "http://openbot.example.test", "https://a.test,"]) {
    expect(() =>
      brandDnaOrigins({ BRAND_DNA_ALLOWED_ORIGINS: value }),
    ).toThrow();
  }
});

describe("consent return path", () => {
  const origin = "http://127.0.0.1:4175";
  const fallback = "/oauth/consent";
  test("preserves the local consent request", () => {
    expect(
      safeNextPath(
        "/oauth/consent?authorization_id=qa#review",
        fallback,
        origin,
      ),
    ).toBe("/oauth/consent?authorization_id=qa#review");
  });
  test.each([
    null,
    "",
    "https://external.example",
    "//external.example",
    "/\\external.example",
    "/a/..//external.example",
  ])("rejects an unsafe or ambiguous return path: %s", (path) =>
    expect(safeNextPath(path, fallback, origin)).toBe(fallback),
  );
});

const currentConsentUrl =
  "http://127.0.0.1:4175/oauth/consent?authorization_id=a";
const callbackUrl = "http://127.0.0.1:4175/oauth/test-callback?code=ok";

function detailsFor(id: string): AuthorizationDetails {
  return {
    authorization_id: id,
    user: { email: "qa@example.test" },
    client: { name: "iPix local MCP compatibility test" },
    redirect_uri: "http://127.0.0.1:4175/oauth/test-callback",
    scope: "openid email",
  };
}

function baseClient(overrides: Partial<OAuthClient> = {}): OAuthClient {
  return {
    async signInWithPassword() {
      return { accessToken: "token" };
    },
    async getUser() {
      return { data: { user: { email: "qa@example.test" } }, error: null };
    },
    async signOut() {},
    oauth: {
      async getAuthorizationDetails(id: string) {
        return { data: detailsFor(id), error: null };
      },
      async approveAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
      async denyAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
    },
    ...overrides,
  };
}

function controllerFixture(
  client: OAuthClient,
  options: {
    token?: string | null;
    currentUrl?: string;
    clearToken?: () => void;
  } = {},
) {
  const replaced: string[] = [];
  const navigated: string[] = [];
  const controller = new OAuthConsentController({
    client,
    getToken: () => (options.token === undefined ? "token" : options.token),
    replace: (url) => replaced.push(url),
    navigate: (url) => navigated.push(url),
    currentUrl: () => options.currentUrl ?? currentConsentUrl,
    allowedRedirectOrigins: ["http://127.0.0.1:4175"],
    clearToken: options.clearToken ?? (() => {}),
  });
  return { controller, replaced, navigated };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

test("consent page requires an authorization_id", async () => {
  const { controller } = controllerFixture(baseClient());
  await controller.setAuthorization(null);
  expect(controller.state.isLoading).toBe(false);
  expect(controller.state.error).toContain("authorization_id");
});

test("signed-out person is returned to the login with the original request", async () => {
  const { controller, replaced, navigated } = controllerFixture(baseClient(), {
    token: null,
  });
  await controller.setAuthorization("a");
  expect(navigated).toEqual([]);
  expect(replaced.length).toBe(1);
  const redirect = new URL(replaced[0]!, "http://127.0.0.1:4175");
  expect(redirect.pathname).toBe("/oauth/login");
  expect(redirect.searchParams.get("next")).toBe(
    "/oauth/consent?authorization_id=a",
  );
});

test("session verification failure fails closed without redirecting", async () => {
  const client = baseClient({
    async getUser() {
      return { data: null, error: { message: "Unavailable" } };
    },
  });
  const { controller, navigated, replaced } = controllerFixture(client);
  await controller.setAuthorization("a");
  expect(controller.state.error).toContain("Unable to verify your session");
  expect(navigated).toEqual([]);
  expect(replaced).toEqual([]);
});

test("an already-approved authorization redirects to its callback", async () => {
  const client = baseClient({
    oauth: {
      async getAuthorizationDetails() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
      async approveAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
      async denyAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
    },
  });
  const { controller, navigated } = controllerFixture(client);
  await controller.setAuthorization("a");
  expect(navigated).toEqual([callbackUrl]);
});

test("valid consent loads once and approve navigates only to an allowed origin", async () => {
  const { controller, navigated } = controllerFixture(baseClient());
  await controller.setAuthorization("a");
  expect(controller.state.details?.authorization_id).toBe("a");
  expect(controller.state.email).toBe("qa@example.test");
  await controller.decide("approve");
  expect(navigated).toEqual([callbackUrl]);
});

test("approval without a redirect returns an error and unlocks retry", async () => {
  const client = baseClient({
    oauth: {
      async getAuthorizationDetails(id: string) {
        return { data: detailsFor(id), error: null };
      },
      async approveAuthorization() {
        return { data: {}, error: null };
      },
      async denyAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
    },
  });
  const { controller, navigated } = controllerFixture(client);
  await controller.setAuthorization("a");
  await controller.decide("approve");
  expect(controller.state.error).toContain("did not return a redirect");
  expect(controller.state.decision).toBeNull();
  expect(navigated).toEqual([]);
});

test("consent submission keeps the token verified for the displayed identity", async () => {
  let storedToken = "displayed-user";
  const seen: string[] = [];
  const client = baseClient({
    oauth: {
      async getAuthorizationDetails(id: string, token: string) {
        seen.push(token);
        return { data: detailsFor(id), error: null };
      },
      async approveAuthorization(_id: string, token: string) {
        seen.push(token);
        return { data: { redirect_url: callbackUrl }, error: null };
      },
      async denyAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
    },
  });
  const controller = new OAuthConsentController({
    client,
    getToken: () => storedToken,
    replace: () => {},
    navigate: () => {},
    currentUrl: () => currentConsentUrl,
    allowedRedirectOrigins: ["http://127.0.0.1:4175"],
    clearToken: () => {},
  });
  await controller.setAuthorization("a");
  storedToken = "different-user";
  await controller.decide("approve");
  expect(seen).toEqual(["displayed-user", "displayed-user"]);
});

test("rejected approval unlocks the decision and permits an explicit retry", async () => {
  let calls = 0;
  const client = baseClient({
    oauth: {
      async getAuthorizationDetails(id: string) {
        return { data: detailsFor(id), error: null };
      },
      async approveAuthorization() {
        calls++;
        return calls === 1
          ? { data: null, error: { message: "Retry confirmed" } }
          : { data: { redirect_url: callbackUrl }, error: null };
      },
      async denyAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
    },
  });
  const { controller, navigated } = controllerFixture(client);
  await controller.setAuthorization("a");
  await controller.decide("approve");
  expect(controller.state.error).toContain("Unable to submit authorization");
  expect(controller.state.decision).toBeNull();
  await controller.decide("approve");
  expect(calls).toBe(2);
  expect(navigated).toEqual([callbackUrl]);
});

test("a stale decision cannot navigate or unlock a newer authorization", async () => {
  const pending = deferred<{
    data: { redirect_url: string };
    error: null;
  }>();
  let calls = 0;
  const client = baseClient({
    oauth: {
      async getAuthorizationDetails(id: string) {
        return { data: detailsFor(id), error: null };
      },
      async approveAuthorization() {
        calls++;
        return calls === 1
          ? pending.promise
          : { data: { redirect_url: callbackUrl }, error: null };
      },
      async denyAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
    },
  });
  const { controller, navigated } = controllerFixture(client);
  await controller.setAuthorization("a");
  const stale = controller.decide("approve");
  await controller.setAuthorization("b");
  pending.resolve({ data: { redirect_url: callbackUrl }, error: null });
  await stale;
  expect(navigated).toEqual([]);
  expect(controller.state.details?.authorization_id).toBe("b");
  await controller.decide("approve");
  expect(navigated).toEqual([callbackUrl]);
});

test("a stale load cannot redirect a newer authorization", async () => {
  const pending = deferred<{ data: AuthorizationDetails; error: null }>();
  let started!: () => void;
  const loadStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  const client = baseClient({
    oauth: {
      async getAuthorizationDetails(id: string) {
        if (id === "a") {
          started();
          return pending.promise;
        }
        return { data: detailsFor(id), error: null };
      },
      async approveAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
      async denyAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
    },
  });
  const { controller, navigated } = controllerFixture(client);
  const staleLoad = controller.setAuthorization("a");
  await loadStarted;
  await controller.setAuthorization("b");
  pending.resolve({
    data: {
      redirect_url: "http://127.0.0.1:4175/oauth/test-callback?code=stale",
    },
    error: null,
  });
  await staleLoad;
  expect(navigated).toEqual([]);
  expect(controller.state.details?.authorization_id).toBe("b");
});

test("consent never follows an unexpected redirect origin", async () => {
  const client = baseClient({
    oauth: {
      async getAuthorizationDetails(id: string) {
        return { data: detailsFor(id), error: null };
      },
      async approveAuthorization() {
        return {
          data: { redirect_url: "https://external.example/callback" },
          error: null,
        };
      },
      async denyAuthorization() {
        return { data: { redirect_url: callbackUrl }, error: null };
      },
    },
  });
  const { controller, navigated } = controllerFixture(client);
  await controller.setAuthorization("a");
  await controller.decide("approve");
  expect(navigated).toEqual([]);
  expect(controller.state.error).toContain("Unable to submit authorization");
  expect(controller.state.decision).toBeNull();
});

test("REST client sends publishable-key headers and maps auth errors", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const client = createAuthClient(
    { url: "http://127.0.0.1:56421", key: "sb_publishable_test" },
    async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ access_token: "session" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );
  expect(
    await client.signInWithPassword("qa@example.test", "password"),
  ).toEqual({ accessToken: "session" });
  expect(calls[0]?.url).toBe(
    "http://127.0.0.1:56421/auth/v1/token?grant_type=password",
  );
  const headers = calls[0]?.init?.headers as Record<string, string> | undefined;
  expect(headers?.apikey).toBe("sb_publishable_test");
  expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal);

  const unauthorized = createAuthClient(
    { url: "http://127.0.0.1:56421", key: "sb_publishable_test" },
    async () => new Response(null, { status: 401 }),
  );
  expect(await unauthorized.getUser("expired")).toEqual({
    data: { user: null },
    error: null,
  });

  const malformed = createAuthClient(
    { url: "http://127.0.0.1:56421", key: "sb_publishable_test" },
    async () =>
      new Response("not-json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  expect(await malformed.getUser("token")).toEqual({
    data: null,
    error: { message: "Invalid JSON response" },
  });
});

test("consent state emits loading, details, and terminal state", async () => {
  const { controller } = controllerFixture(baseClient());
  const states: ConsentState[] = [];
  controller.subscribe((state) => states.push(state));
  await controller.setAuthorization("a");
  expect(states.at(-1)?.isLoading).toBe(false);
  expect(states.at(-1)?.details?.authorization_id).toBe("a");
});

test.each([401, 403])(
  "an expired session (%i) returns to sign-in instead of retrying",
  async (status) => {
    const client = baseClient();
    client.oauth.approveAuthorization = async () => ({
      data: null,
      error: { message: "expired", status },
    });
    const { controller, replaced } = controllerFixture(client);
    await controller.setAuthorization("a");
    await controller.decide("approve");
    expect(replaced).toEqual([
      "/oauth/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Da",
    ]);
    expect(controller.state.error).toBeNull();
  },
);

test("the REST client reports why a consent submission failed", async () => {
  const client = createAuthClient(
    { url: "https://project.example.test", key: "sb_publishable_test" },
    async () => new Response('{"msg":"expired"}', { status: 401 }),
  );
  const result = await client.oauth.approveAuthorization("a", "token");
  expect(result.error).toEqual({ message: "expired", status: 401 });
});

test("signing out forgets the token and ends this request", async () => {
  const calls: string[] = [];
  const client = baseClient({
    async signOut(token) {
      calls.push(`signOut ${token}`);
      throw new Error("offline");
    },
  });
  const { controller } = controllerFixture(client, {
    clearToken: () => calls.push("cleared"),
  });
  await controller.setAuthorization("a");
  await controller.signOut();
  await controller.decide("approve");
  expect(calls).toEqual(["cleared", "signOut token"]);
  expect(controller.state.details).toBeNull();
  expect(controller.state.error).toContain("could not confirm it");
});

test.each([
  ["already answered", { status: 400 }, false],
  ["still open", null, true],
] as const)(
  "a lost reply on a request that is %s",
  async (_, closed, offersAgain) => {
    const client = baseClient();
    let answered = false;
    client.oauth.getAuthorizationDetails = async (id) =>
      answered && closed
        ? { data: null, error: { message: "closed", ...closed } }
        : { data: detailsFor(id), error: null };
    client.oauth.approveAuthorization = async () => {
      answered = true;
      throw new Error("connection lost");
    };
    const { controller } = controllerFixture(client);
    await controller.setAuthorization("a");
    await controller.decide("approve");
    expect(controller.state.details !== null).toBe(offersAgain);
    expect(controller.state.error).toContain(
      offersAgain ? "try again" : "may already have been received",
    );
  },
);

test("an accepted answer with a refused callback is not offered again", async () => {
  const client = baseClient();
  client.oauth.approveAuthorization = async () => ({
    data: { redirect_url: "https://external.example/callback" },
    error: null,
  });
  const { controller } = controllerFixture(client);
  await controller.setAuthorization("a");
  await controller.decide("approve");
  expect(controller.state.details).toBeNull();
});

test("a lost reply follows the callback when consent is already recorded", async () => {
  const client = baseClient();
  let answered = false;
  client.oauth.getAuthorizationDetails = async (id) => ({
    data: answered ? { redirect_url: callbackUrl } : detailsFor(id),
    error: null,
  });
  client.oauth.approveAuthorization = async () => {
    answered = true;
    throw new Error("connection lost");
  };
  const { controller, navigated } = controllerFixture(client);
  await controller.setAuthorization("a");
  await controller.decide("approve");
  expect(navigated).toEqual([callbackUrl]);
});

test("a session that expires before the recheck returns to sign-in", async () => {
  const client = baseClient();
  let answered = false;
  client.oauth.getAuthorizationDetails = async (id) =>
    answered
      ? { data: null, error: { message: "expired", status: 401 } }
      : { data: detailsFor(id), error: null };
  client.oauth.approveAuthorization = async () => {
    answered = true;
    throw new Error("connection lost");
  };
  const { controller, replaced } = controllerFixture(client);
  await controller.setAuthorization("a");
  await controller.decide("approve");
  expect(replaced).toHaveLength(1);
});

test("a lost reply that cannot be rechecked is not offered again", async () => {
  const client = baseClient();
  let offline = false;
  client.oauth.getAuthorizationDetails = async (id) => {
    if (offline) throw new Error("offline");
    return { data: detailsFor(id), error: null };
  };
  client.oauth.approveAuthorization = async () => {
    offline = true;
    throw new Error("offline");
  };
  const { controller } = controllerFixture(client);
  await controller.setAuthorization("a");
  await controller.decide("approve");
  expect(controller.state.details).toBeNull();
  expect(controller.state.error).toContain("reload this page");
});

test.each([
  [500, false],
  [401, true],
])("sign out answered with %i counts as done: %p", async (status, done) => {
  const client = createAuthClient(
    { url: "https://project.example.test", key: "sb_publishable_test" },
    async () => new Response("{}", { status }),
  );
  const result = await client.signOut("token").then(
    () => true,
    () => false,
  );
  expect(result).toBe(done);
});

test("signing out while the request is loading leaves it signed out", async () => {
  const client = baseClient();
  let arrive = () => {};
  client.oauth.getAuthorizationDetails = (id) =>
    new Promise((resolve) => {
      arrive = () => resolve({ data: detailsFor(id), error: null });
    });
  const { controller } = controllerFixture(client);
  const loading = controller.setAuthorization("a");
  await Bun.sleep(0);
  await controller.signOut();
  arrive();
  await loading;
  expect(controller.state.details).toBeNull();
});

test("a recheck answering for another request is not offered again", async () => {
  const client = baseClient();
  let answered = false;
  client.oauth.getAuthorizationDetails = async (id) => ({
    data: detailsFor(answered ? "other" : id),
    error: null,
  });
  client.oauth.approveAuthorization = async () => {
    answered = true;
    throw new Error("connection lost");
  };
  const { controller } = controllerFixture(client);
  await controller.setAuthorization("a");
  await controller.decide("approve");
  expect(controller.state.details).toBeNull();
});

test("Google sign-in uses PKCE and returns to the pending request", async () => {
  const calls: { url: string; body: unknown }[] = [];
  const client = createAuthClient(
    { url: "https://project.example.test", key: "sb_publishable_test" },
    async (url, init) => {
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      return Response.json({ access_token: "google-token" });
    },
  );
  const redirectTo =
    "https://consent.example.test/oauth/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Da";
  const start = await client.startGoogleSignIn(redirectTo);
  const url = new URL(start.url);
  expect(url.origin + url.pathname).toBe(
    "https://project.example.test/auth/v1/authorize",
  );
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("redirect_to")).toBe(redirectTo);
  expect(url.searchParams.get("code_challenge_method")).toBe("s256");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(start.verifier),
  );
  expect(url.searchParams.get("code_challenge")).toBe(
    Buffer.from(digest).toString("base64url"),
  );
  expect(start.verifier.length).toBeGreaterThanOrEqual(43);

  expect(await client.exchangeCode("auth-code", start.verifier)).toEqual({
    accessToken: "google-token",
  });
  expect(calls).toEqual([
    {
      url: "https://project.example.test/auth/v1/token?grant_type=pkce",
      body: { auth_code: "auth-code", code_verifier: start.verifier },
    },
  ]);
});
