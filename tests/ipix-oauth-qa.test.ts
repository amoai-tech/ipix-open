import { describe, expect, test } from "bun:test";
import type {
  QaAuthorizationDetails,
  QaOAuthClient,
} from "../scripts/ipix-oauth-qa/client";
import { createQaClient } from "../scripts/ipix-oauth-qa/client";
import {
  type ConsentState,
  OAuthConsentController,
} from "../scripts/ipix-oauth-qa/consent";
import { isOAuthEnvironmentEnabled } from "../scripts/ipix-oauth-qa/environment";
import { safeNextPath } from "../scripts/ipix-oauth-qa/safe-next-path";

const localQa = {
  dev: true,
  origin: "http://127.0.0.1:4175",
  url: "http://127.0.0.1:56421",
  key: "sb_publishable_test",
};

describe("isolated QA OAuth environment", () => {
  test("existing loopback QA is allowed in development", () => {
    expect(isOAuthEnvironmentEnabled(localQa)).toBe(true);
  });
  test.each([
    { dev: false },
    { origin: "http://localhost:4175" },
    { origin: "https://ipix-qa.example.test" },
    { origin: "https://wrong.example.test" },
    { url: "http://localhost:56421" },
    { url: "http://127.0.0.1.:56421" },
    { url: "https://wrong.supabase.co" },
    { key: "sb_secret_test" },
    { key: undefined },
    {
      url: "https://nvdlhrodvevgwdsneplk.supabase.co",
      origin: "http://127.0.0.1:4175",
    },
    {
      url: "https://zjaybqqzobhyvknzfrph.supabase.co",
      origin: "http://127.0.0.1:4175",
    },
    {
      origin: "https://ipix-open-pilot-production.up.railway.app",
    },
    {
      origin: "https://ipixai-amo-agency.vercel.app",
    },
    {
      origin: "https://ipix-open-pilot-production.up.railway.app.",
    },
  ])("fails closed on invalid or production config %#", (overrides) => {
    expect(isOAuthEnvironmentEnabled({ ...localQa, ...overrides })).toBe(false);
  });
});

describe("isolated QA OAuth return path", () => {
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

function detailsFor(id: string): QaAuthorizationDetails {
  return {
    authorization_id: id,
    user: { email: "qa@example.test" },
    client: { name: "iPix local MCP compatibility test" },
    redirect_uri: "http://127.0.0.1:4175/oauth/test-callback",
    scope: "openid email",
  };
}

function baseClient(overrides: Partial<QaOAuthClient> = {}): QaOAuthClient {
  return {
    async signInWithPassword() {
      return { accessToken: "token" };
    },
    async getUser() {
      return { data: { user: { email: "qa@example.test" } }, error: null };
    },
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
  client: QaOAuthClient,
  options: { token?: string | null; currentUrl?: string } = {},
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

test("signed-out QA user is returned to the QA login with the original request", async () => {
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
  expect(controller.state.error).toContain("Unable to verify your QA session");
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
  const pending = deferred<{ data: QaAuthorizationDetails; error: null }>();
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

test("QA REST client sends publishable-key headers and maps auth errors", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const client = createQaClient(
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

  const unauthorized = createQaClient(
    { url: "http://127.0.0.1:56421", key: "sb_publishable_test" },
    async () => new Response(null, { status: 401 }),
  );
  expect(await unauthorized.getUser("expired")).toEqual({
    data: { user: null },
    error: null,
  });

  const malformed = createQaClient(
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
