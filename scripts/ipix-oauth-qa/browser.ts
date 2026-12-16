import { createQaClient } from "./client";
import { type ConsentState, OAuthConsentController } from "./consent";
import { safeNextPath } from "./safe-next-path";

type QaConfig = {
  url: string;
  key: string;
  origin: string;
  allowedRedirectOrigins: string[];
};

declare global {
  interface Window {
    __IPIX_OAUTH_QA__?: QaConfig;
  }
}

const SESSION_KEY = "ipix-qa-oauth-session";
const config = window.__IPIX_OAUTH_QA__;
if (!config) throw new Error("Missing iPix QA OAuth configuration");

const client = createQaClient({ url: config.url, key: config.key });

function rootElement(): HTMLElement {
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing QA OAuth root element");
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
  autocomplete: string,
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
  root.append(element("h1", "Sign in to iPix QA"));

  const email = labelledInput("Email", "ipix-qa-email", "email", "email");
  const password = labelledInput(
    "Password",
    "ipix-qa-password",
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
      error.textContent = "Sign-in failed. Check your QA account.";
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
  root.append(element("h1", "iPix QA OAuth"));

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
      "Allow access only if you recognize this application. iPix MCP tools read authorized brand summaries. The OAuth identity scopes are not a database permission boundary.",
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
} else if (window.location.pathname === "/oauth/test-callback") {
  rootElement().textContent = "Local QA OAuth callback";
}
