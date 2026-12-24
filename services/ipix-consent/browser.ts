import { createAuthClient } from "./client";
import { type ConsentState, OAuthConsentController } from "./consent";
import { safeNextPath } from "./safe-next-path";

type PageConfig = {
  url: string;
  key: string;
  origin: string;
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

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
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

function detailRow(labelText: string, value: string) {
  const row = element("div");
  const term = element("dt", labelText);
  const description = element("dd", value);
  row.append(term, description);
  return row;
}

function renderConsent(
  state: ConsentState,
  controller: OAuthConsentController,
) {
  const root = rootElement();
  root.replaceChildren();
  root.append(element("h1", "iPix sign-in"));

  if (state.isLoading || !state.details || !state.email) {
    if (state.isLoading) {
      const status = element("p", "Loading authorization request...");
      status.setAttribute("role", "status");
      root.append(status);
    } else {
      const alert = element(
        "p",
        state.error ??
          "Unable to load the authorization request. Start again from your OAuth client.",
      );
      alert.setAttribute("role", "alert");
      root.append(alert);
    }
    return;
  }

  const clientName = state.details.client?.name ?? "OAuth client";
  root.append(element("h1", `Authorize ${clientName}`));
  const details = element("dl");
  details.append(
    detailRow("Client", clientName),
    detailRow("Redirects to", state.details.redirect_uri ?? ""),
    detailRow("Signed in as", state.email),
  );
  if (state.details.scope)
    details.append(detailRow("Scopes", state.details.scope));
  root.append(details);
  root.append(
    element(
      "p",
      "Allow access only if you recognize this application. It will see your name and email address.",
    ),
  );

  if (state.error) {
    const alert = element("p", state.error);
    alert.setAttribute("role", "alert");
    root.append(alert);
  }

  const deny = element(
    "button",
    state.decision === "deny" ? "Denying..." : "Deny",
  );
  deny.type = "button";
  deny.disabled = state.decision !== null;
  const approve = element(
    "button",
    state.decision === "approve" ? "Allowing..." : "Allow access",
  );
  approve.type = "button";
  approve.disabled = state.decision !== null;
  root.append(deny, approve);

  deny.addEventListener("click", () => void controller.decide("deny"));
  approve.addEventListener("click", () => void controller.decide("approve"));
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
  });
  controller.subscribe((state) => {
    renderConsent(state, controller);
  });
  void controller.setAuthorization(authorizationId, "/oauth/login");
}

if (window.location.pathname === "/oauth/login") {
  renderLogin();
} else if (window.location.pathname === "/oauth/consent") {
  renderConsentPage();
}
