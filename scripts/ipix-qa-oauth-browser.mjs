// Local-only OAuth compatibility proof for the actual Supabase consent route.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:56421";
const ui = "http://127.0.0.1:4175";
const callback = `${ui}/oauth/test-callback`;
const isCallback = (url) =>
  url.origin === ui && url.pathname === "/oauth/test-callback";
const resource = "http://127.0.0.1:8787/mcp";
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const password = process.env.IPIX_QA_FIXTURE_PASSWORD;
assert.ok(
  process.env.SUPABASE_URL === origin &&
    key?.startsWith("sb_publishable_") &&
    password,
  "Refusing non-QA configuration or missing fixture credentials",
);
const discovery = await fetch(
  `${origin}/auth/v1/.well-known/oauth-authorization-server`,
  { redirect: "error" },
).then((r) => {
  assert.equal(r.status, 200);
  return r.json();
});
assert.equal(discovery.issuer, `${origin}/auth/v1`);
const {
  registration_endpoint: registrationEndpoint,
  authorization_endpoint: authorizationEndpoint,
  token_endpoint: tokenEndpoint,
} = discovery;
for (const endpoint of [
  registrationEndpoint,
  authorizationEndpoint,
  tokenEndpoint,
]) {
  assert.equal(new URL(endpoint).origin, origin);
}
const registration = await fetch(discovery.registration_endpoint, {
  redirect: "error",
  method: "POST",
  headers: { "Content-Type": "application/json", apikey: key },
  body: JSON.stringify({
    client_name: "iPix local MCP compatibility test",
    redirect_uris: [callback],
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  }),
});
assert.ok(registration.ok, `DCR failed HTTP ${registration.status}`);
const client = await registration.json();
assert.ok(client.client_id);
console.log("Dynamic client registration PASS");
// Separate browser contexts prevent one user's cookies or consent from
// being mistaken for the other user's. No tokens or callback URLs are logged.
async function tokenRequest(parameters) {
  return fetch(discovery.token_endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      apikey: key,
    },
    body: new URLSearchParams({ client_id: client.client_id, ...parameters }),
  });
}

async function authorizeActor(browser, email, label) {
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(24).toString("base64url");
  const authorize = new URL(discovery.authorization_endpoint);
  for (const [k, v] of Object.entries({
    client_id: client.client_id,
    redirect_uri: callback,
    response_type: "code",
    scope: "openid email",
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    resource,
  }))
    authorize.searchParams.set(k, v);

  const context = await browser.newContext();
  const page = await context.newPage();
  let phase = "authorization request";
  try {
    await page.route(isCallback, (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/plain",
        body: "Local QA OAuth callback",
      }),
    );
    const response = await page.goto(authorize.toString(), {
      waitUntil: "domcontentloaded",
    });
    assert.ok(
      response?.ok(),
      `Authorization navigation HTTP ${response?.status() ?? 0}`,
    );
    phase = "login route";
    await page.waitForURL(
      (url) => url.origin === ui && url.pathname === "/oauth/login",
      { timeout: 30000 },
    );
    phase = "login form";
    await page.getByLabel("Email", { exact: true }).fill(email);
    try {
      const field = page.getByLabel("Password", { exact: true });
      await field.waitFor({ state: "visible" });
      await field.focus();
      await page.keyboard.insertText(password);
    } catch {
      throw new Error("Local QA password entry failed.");
    }
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    phase = "consent form";
    await page
      .getByRole("button", { name: "Allow access", exact: true })
      .waitFor({ timeout: 20000 });
    assert.ok(
      await page
        .getByText("iPix local MCP compatibility test", { exact: true })
        .count(),
      "Expected client consent screen",
    );
    await page
      .getByRole("button", { name: "Allow access", exact: true })
      .click();
    phase = "exact callback";
    await page.waitForURL(isCallback, { timeout: 15000 });
    const params = new URL(page.url()).searchParams;
    assert.ok(params.get("state") === state, "OAuth state mismatch");
    assert.ok(params.get("code"), "Missing OAuth code");
    console.log(
      `Actor ${label}: real QA login, consent and PKCE callback PASS`,
    );

    phase = "token exchange";
    const exchange = await tokenRequest({
      grant_type: "authorization_code",
      redirect_uri: callback,
      code: params.get("code"),
      code_verifier: verifier,
      resource,
    });
    assert.ok(exchange.ok, `Token exchange failed HTTP ${exchange.status}`);
    const initial = await exchange.json();
    assert.ok(
      typeof initial.access_token === "string" &&
        initial.access_token &&
        typeof initial.refresh_token === "string" &&
        initial.refresh_token,
      "Missing OAuth access/refresh token",
    );

    // Per the documented public-client refresh flow, omit resource to test
    // whether the original authorization survives refresh.
    phase = "token refresh";
    const refresh = await tokenRequest({
      grant_type: "refresh_token",
      refresh_token: initial.refresh_token,
    });
    assert.ok(refresh.ok, `Token refresh failed HTTP ${refresh.status}`);
    const renewed = await refresh.json();
    assert.ok(
      typeof renewed.access_token === "string" && renewed.access_token,
      "Missing refreshed access token",
    );
    console.log(
      `Actor ${label}: issuance and refresh returned tokens; verification pending`,
    );

    // A resource not granted by consent must not be newly authorized on refresh.
    phase = "wrong-resource refresh";
    const changedResource = await tokenRequest({
      grant_type: "refresh_token",
      refresh_token: renewed.refresh_token ?? initial.refresh_token,
      resource: `${resource}/other`,
    });
    const rejection = await changedResource.json();
    const tokenBearing = [
      rejection.access_token,
      rejection.refresh_token,
      rejection.id_token,
    ].some((value) => typeof value === "string" && value.length > 0);
    const denied =
      changedResource.status === 400 &&
      rejection.error === "invalid_target" &&
      !tokenBearing;
    // Collect both independent actor results before failing the certification.
    // Neither a generic token nor a successful wrong-resource refresh is accepted.
    console.log(
      `Actor ${label}: wrong-resource refresh HTTP ${changedResource.status}; issued access token: ${Boolean(rejection.access_token)}; denied: ${denied}`,
    );
    return {
      initial: initial.access_token,
      refreshed: renewed.access_token,
      denied,
    };
  } catch (error) {
    // Report the exact phase and a fixed route classification, not raw browser
    // URLs, callback parameters, token responses or Playwright call logs.
    const current = new URL(page.url());
    const route =
      current.origin === ui &&
      ["/oauth/login", "/oauth/consent", "/oauth/test-callback"].includes(
        current.pathname,
      )
        ? current.pathname
        : "unexpected route";
    const message = error instanceof Error ? error.message : "";
    const safeReason =
      /^(?:Authorization navigation|Token exchange failed|Token refresh failed) HTTP [0-9]{3}$/.test(
        message,
      )
        ? message
        : error instanceof Error && error.name === "TimeoutError"
          ? "timeout"
          : "failed";
    throw new Error(`Actor ${label}: ${phase} — ${route} — ${safeReason}`);
  } finally {
    await context.close();
  }
}

const chromePath = process.env.IPIX_QA_CHROME_PATH;
const browser = await chromium.launch({
  headless: true,
  ...(chromePath ? { executablePath: chromePath } : {}),
});
try {
  const a = await authorizeActor(browser, "ipi1084-owner-a@ipix.test", "A");
  const b = await authorizeActor(browser, "ipi1084-orgb@ipix.test", "B");
  assert.ok(
    a.denied && b.denied,
    "Issuer failed wrong-resource refresh denial; OAuth certification failed",
  );
  const test = spawnSync("deno", ["task", "test:qa"], {
    cwd: "supabase/functions/mcp",
    env: {
      ...process.env,
      IPIX_LOCAL_QA: "1",
      IPIX_QA_REQUIRE_OAUTH: "1",
      IPIX_QA_OAUTH_CLIENT_ID: client.client_id,
      IPIX_QA_OAUTH_TOKEN_A: a.initial,
      IPIX_QA_OAUTH_REFRESHED_A: a.refreshed,
      IPIX_QA_OAUTH_TOKEN_B: b.initial,
      IPIX_QA_OAUTH_REFRESHED_B: b.refreshed,
    },
    stdio: "inherit",
  });
  if (test.error) {
    throw new Error(`Could not start the Deno QA test: ${test.error.message}`);
  }
  assert.ok(
    test.status === 0,
    "MCP OAuth issuance/refresh and two-user test failed",
  );
} finally {
  await browser.close();
}
