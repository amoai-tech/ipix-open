import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { OAuthClient } from "../../services/ipix-consent/client";
import { OAuthConsentController } from "../../services/ipix-consent/consent";
import { consentView } from "../../services/ipix-consent/view";

beforeAll(() => {
  GlobalRegistrator.register();
});
afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const failed = async () => ({ data: null, error: { message: "offline" } });

function screen(overrides: Partial<OAuthClient> = {}) {
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  const controller = new OAuthConsentController({
    client: {
      signInWithPassword: async () => ({ accessToken: "token" }),
      getUser: async () => ({
        data: { user: { email: "qa@example.test" } },
        error: null,
      }),
      oauth: {
        getAuthorizationDetails: async () => ({
          data: { authorization_id: "a", user: { email: "qa@example.test" } },
          error: null,
        }),
        approveAuthorization: failed,
        denyAuthorization: failed,
      },
      signOut: async () => {},
      ...overrides,
    },
    getToken: () => "token",
    replace: () => {},
    navigate: () => {},
    currentUrl: () => "http://127.0.0.1:4175/oauth/consent?authorization_id=a",
    allowedRedirectOrigins: [],
    clearToken: () => {},
  });
  controller.subscribe(
    consentView(root, controller, {
      pathname: "/oauth/consent",
      search: "?authorization_id=a",
    }),
  );
  return { controller, root };
}

describe("consent screen", () => {
  test("a session that cannot be verified offers a way to sign in", async () => {
    const { controller, root } = screen({ getUser: failed });
    await controller.setAuthorization("a");
    expect(root.querySelector("a")?.getAttribute("href")).toBe(
      "/oauth/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Da",
    );
  });

  test.each([
    ["approve", "Allow access"],
    ["deny", "Deny"],
  ] as const)(
    "a failed %s keeps focus on its button",
    async (action, label) => {
      const { controller } = screen();
      await controller.setAuthorization("a");
      await controller.decide(action);
      expect(document.activeElement?.textContent).toBe(label);
    },
  );

  test("offers another account and keeps one status region", async () => {
    const { controller, root } = screen();
    const region = root.querySelector('[role="status"]');
    await controller.setAuthorization("a");
    expect(root.querySelector('[role="status"]')).toBe(region);
    expect(region?.textContent).toBe("Request ready.");
    expect(
      [...root.querySelectorAll("button")].map((b) => b.textContent),
    ).toContain("Sign out");
  });

  test("an error screen still offers sign out", async () => {
    const { controller, root } = screen({ getUser: failed });
    await controller.setAuthorization("a");
    root.querySelector("button")?.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(root.textContent).toContain("You are signed out");
    expect(root.querySelector("button")).toBeNull();
  });
});
