import {
  BOOKING_PATH,
  BOOKING_REVIEW_PATH,
  renderBookingForm,
  renderBookingReview,
  STUDIOS_PATH,
} from "./booking";
import { BRAND_FORM_PATH, renderBrandForm } from "./brand-form";
import { createAuthClient } from "./client";
import { OAuthConsentController } from "./consent";
import { MESSAGES, PLAN_PATH, REVIEW_PATH, signInLink } from "./person";
import { renderPlanForm } from "./plan-form";
import { renderReview } from "./review";
import { safeNextPath } from "./safe-next-path";
import {
  forgetSignIn,
  keepSignIn,
  ranOut,
  signInForThisPage,
  storedSignIn,
} from "./session";
import { renderStudios } from "./studios";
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

// The verifier and the consent request it was started for.
const PENDING_KEY = "ipix-consent-pkce";
const BAD_DESTINATION = "Invalid consent destination.";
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

/** The consent request or plan to go back to, or null when the address is not one. */
function consentTarget(): string | null {
  const nextParam = new URLSearchParams(window.location.search).get("next");
  const next = safeNextPath(
    nextParam ?? "/oauth/consent",
    "/oauth/login",
    window.location.origin,
  );
  const target = new URL(next, window.location.origin);
  return target.origin === window.location.origin &&
    [
      "/oauth/consent",
      PLAN_PATH,
      REVIEW_PATH,
      BRAND_FORM_PATH,
      BOOKING_PATH,
      BOOKING_REVIEW_PATH,
      STUDIOS_PATH,
    ].includes(target.pathname)
    ? `${target.pathname}${target.search}${target.hash}`
    : null;
}

/** Spends the verifier only on a return for the request it was started for. */
function takeVerifier(target: string): string | null {
  const stored = window.sessionStorage.getItem(PENDING_KEY);
  const pending = stored ? JSON.parse(stored) : null;
  if (pending?.target !== target) return null;
  window.sessionStorage.removeItem(PENDING_KEY);
  return pending.verifier;
}

// An app's request for access is bound to the first account that opens it, so it uses only the
// sign-in made in its own tab, never one another tab left behind.
const TAB_KEY = "ipix-consent-session";

function finishSignIn(accessToken: string, target: string) {
  window.sessionStorage.setItem(TAB_KEY, accessToken);
  keepSignIn(accessToken);
  window.location.assign(target);
}

/** Google returns here with `?code=`, or with `error` in the query or fragment. */
async function finishGoogle(
  error: HTMLElement,
  showBusy: VoidFunction,
  showIdle: VoidFunction,
) {
  const query = new URLSearchParams(window.location.search);
  const code = query.get("code");
  const failed =
    query.has("error") ||
    new URLSearchParams(window.location.hash.slice(1)).has("error");
  if (!code && !failed) return;
  // Keep the code and the error out of history; a reload must not replay them.
  const next = query.get("next");
  window.history.replaceState(
    null,
    "",
    next
      ? `?${new URLSearchParams({ next }).toString()}`
      : window.location.pathname,
  );
  const target = consentTarget();
  if (!target) {
    error.textContent = BAD_DESTINATION;
    return;
  }
  showBusy();
  try {
    // Supabase ties a request to the first account that opens it, so only the
    // request this sign-in started for may be opened.
    const verifier = takeVerifier(target);
    if (!code || !verifier) throw new Error("No Google sign-in to finish");
    finishSignIn(
      (await client.exchangeCode(code, verifier)).accessToken,
      target,
    );
  } catch {
    error.textContent = "Google sign-in failed. Try again.";
    showIdle();
  }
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

  const google = element("button", "Continue with Google");
  google.type = "button";
  // One way of signing in at a time.
  const setBusy = (active: HTMLButtonElement | null) => {
    submit.disabled = active !== null;
    google.disabled = active !== null;
    submit.textContent = "Sign in";
    google.textContent = "Continue with Google";
    if (active) active.textContent = "Signing in…";
  };

  async function submitLogin(event: SubmitEvent) {
    event.preventDefault();
    const target = consentTarget();
    if (!target) {
      error.textContent = BAD_DESTINATION;
      return;
    }

    error.textContent = "";
    setBusy(submit);
    try {
      const result = await client.signInWithPassword(
        email.input.value,
        password.input.value,
      );
      finishSignIn(result.accessToken, target);
    } catch {
      error.textContent = "Sign-in failed. Check your email and password.";
      setBusy(null);
    }
  }

  form.addEventListener("submit", (event) => {
    void submitLogin(event);
  });

  async function startGoogle() {
    const target = consentTarget();
    if (!target) {
      error.textContent = BAD_DESTINATION;
      return;
    }
    error.textContent = "";
    setBusy(google);
    try {
      const back = new URL("/oauth/login", window.location.origin);
      back.searchParams.set("next", target);
      const { url, verifier } = await client.startGoogleSignIn(back.href);
      window.sessionStorage.setItem(
        PENDING_KEY,
        JSON.stringify({ verifier, target }),
      );
      window.location.assign(url);
    } catch {
      error.textContent = "Google sign-in failed. Try again.";
      setBusy(null);
    }
  }

  google.addEventListener("click", () => {
    void startGoogle();
  });
  // The Back button can restore this page as it was left, still busy.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) setBusy(null);
  });

  root.append(form, google);
  void finishGoogle(
    error,
    () => {
      setBusy(google);
    },
    () => {
      setBusy(null);
    },
  );
}

function renderConsentPage() {
  const authorizationId = new URLSearchParams(window.location.search).get(
    "authorization_id",
  );
  const controller = new OAuthConsentController({
    client,
    getToken: () => window.sessionStorage.getItem(TAB_KEY),
    replace: (url) => {
      window.location.replace(url);
    },
    navigate: (url) => {
      window.location.assign(url);
    },
    currentUrl: () => window.location.href,
    allowedRedirectOrigins: config.allowedRedirectOrigins,
    clearToken: () => {
      window.sessionStorage.removeItem(TAB_KEY);
      forgetSignIn();
    },
  });
  controller.subscribe(consentView(rootElement(), controller, window.location));
  void controller.setAuthorization(authorizationId, "/oauth/login");
}

/** The sign-in outlives the tab, so the pages that act with it offer to end it. */
function offerSignOut() {
  if (!storedSignIn()) return;
  const button = element("button", "Sign out");
  button.type = "button";
  button.addEventListener("click", () => {
    const token = storedSignIn();
    // Forget it here even if Supabase cannot be reached.
    forgetSignIn();
    // The next person at this browser must not find a half-finished request.
    window.sessionStorage.clear();
    leave();
    const reload = () => window.location.reload();
    if (token) void client.signOut(token).then(reload, reload);
    else reload();
  });
  rootElement().after(button);
  // Signed out in another tab: what is on the screen was read with that sign-in.
  const leave = (event?: StorageEvent) => {
    if (storedSignIn()) return;
    // A sign-in that only ran out keeps the draft for the same person to continue.
    if (event?.oldValue && !ranOut(event.oldValue)) {
      window.sessionStorage.clear();
    }
    window.removeEventListener("storage", leave);
    button.remove();
    rootElement().replaceChildren(
      element("p", MESSAGES.UNAUTHENTICATED),
      signInLink(`${window.location.pathname}${window.location.search}`),
    );
  };
  window.addEventListener("storage", leave);
}

if (window.location.pathname === "/oauth/login") {
  renderLogin();
} else if (window.location.pathname === "/oauth/consent") {
  renderConsentPage();
} else if (window.location.pathname === BRAND_FORM_PATH) {
  offerSignOut();
  void renderBrandForm(
    rootElement(),
    signInForThisPage(),
    async (token) => {
      const result = await client.getUser(token);
      return result.data?.user?.id;
    },
    config.allowedRedirectOrigins,
  );
} else if (window.location.pathname === REVIEW_PATH) {
  offerSignOut();
  void renderReview(
    rootElement(),
    config,
    signInForThisPage(),
    window.location,
  );
} else if (window.location.pathname === PLAN_PATH) {
  offerSignOut();
  void renderPlanForm(rootElement(), config, signInForThisPage(), window);
} else if (window.location.pathname === BOOKING_PATH) {
  offerSignOut();
  // Another draft link opened in this tab, or Back to a form that was already sent.
  window.addEventListener("hashchange", () => window.location.reload());
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) window.location.reload();
  });
  void renderBookingForm(rootElement(), config, signInForThisPage(), window);
} else if (window.location.pathname === BOOKING_REVIEW_PATH) {
  offerSignOut();
  void renderBookingReview(
    rootElement(),
    config,
    signInForThisPage(),
    window.location,
  );
} else if (window.location.pathname === STUDIOS_PATH) {
  offerSignOut();
  void renderStudios(rootElement(), config, signInForThisPage());
}
