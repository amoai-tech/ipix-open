import { createAuthClient } from "./client";
import { OAuthConsentController } from "./consent";
import { safeNextPath } from "./safe-next-path";
import { consentView, element } from "./view";

type PageConfig = {
  url: string;
  key: string;
  allowedRedirectOrigins: string[];
};

declare global {
  interface Window {
    __IPIX_CONSENT__?: PageConfig;
  }
}

const SESSION_KEY = "ipix-consent-session";
function pageConfig(): PageConfig {
  const value = window.__IPIX_CONSENT__;
  if (!value) throw new Error("Missing iPix consent configuration");
  return value;
}

const config = pageConfig();

const client = createAuthClient({ url: config.url, key: config.key });

function rootElement(): HTMLElement {
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing page root");
  return root;
}

function labelledInput(
  labelText: string,
  id: string,
  type: string,
  autocomplete: HTMLInputElement["autocomplete"],
) {
  const label = element("label", labelText);
  label.htmlFor = id;
  const input = element("input");
  input.id = id;
  input.name = id;
  input.type = type;
  input.autocomplete = autocomplete;
  input.required = true;
  const wrapper = element("div");
  wrapper.append(label, input);
  return { wrapper, input };
}

function renderLogin() {
  const root = rootElement();
  root.replaceChildren();
  root.append(element("h1", "Sign in to iPix"));

  const email = labelledInput("Email", "ipix-consent-email", "email", "email");
  const password = labelledInput(
    "Password",
    "ipix-consent-password",
    "password",
    "current-password",
  );
  const error = element("p");
  error.setAttribute("role", "alert");
  const submit = element("button", "Sign in");
  submit.type = "submit";
  const form = element("form");
  form.append(email.wrapper, password.wrapper, error, submit);

  async function submitLogin(event: SubmitEvent) {
    event.preventDefault();
    const nextParam = new URLSearchParams(window.location.search).get("next");
    const next = safeNextPath(
      nextParam ?? "/oauth/consent",
      "/oauth/login",
      window.location.origin,
    );
    const target = new URL(next, window.location.origin);
    if (
      target.origin !== window.location.origin ||
      target.pathname !== "/oauth/consent"
    ) {
      error.textContent = "Invalid consent destination.";
      return;
    }

    error.textContent = "";
    submit.disabled = true;
    submit.textContent = "Signing in…";
    try {
      const result = await client.signInWithPassword(
        email.input.value,
        password.input.value,
      );
      window.sessionStorage.setItem(SESSION_KEY, result.accessToken);
      window.location.assign(
        `${target.pathname}${target.search}${target.hash}`,
      );
    } catch {
      error.textContent = "Sign-in failed. Check your email and password.";
      submit.disabled = false;
      submit.textContent = "Sign in";
    }
  }

  form.addEventListener("submit", (event) => {
    void submitLogin(event);
  });

  root.append(form);
}

function renderConsentPage() {
  const authorizationId = new URLSearchParams(window.location.search).get(
    "authorization_id",
  );
  const controller = new OAuthConsentController({
    client,
    getToken: () => window.sessionStorage.getItem(SESSION_KEY),
    replace: (url) => {
      window.location.replace(url);
    },
    navigate: (url) => {
      window.location.assign(url);
    },
    currentUrl: () => window.location.href,
    allowedRedirectOrigins: config.allowedRedirectOrigins,
    clearToken: () => window.sessionStorage.removeItem(SESSION_KEY),
  });
  controller.subscribe(consentView(rootElement(), controller, window.location));
  void controller.setAuthorization(authorizationId, "/oauth/login");
}

if (window.location.pathname === "/oauth/login") {
  renderLogin();
} else if (window.location.pathname === "/oauth/consent") {
  renderConsentPage();
}
