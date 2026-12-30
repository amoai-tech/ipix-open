import { Refusal } from "./person";

// The person's sign-in on the consent pages. A review link opens in a new tab, so it is kept for
// every tab of this browser, until it runs out or they sign out (IPI-1508).
const KEY = "ipix-consent-session";

/** Only what the token says about itself: whether to use it at all is Supabase's decision. */
function claimsOf(token: string): { exp?: unknown; sub?: unknown } {
  try {
    const claims = token
      .split(".")[1]
      ?.replaceAll("-", "+")
      .replaceAll("_", "/");
    return JSON.parse(atob(claims ?? "")) ?? {};
  } catch {
    return {};
  }
}

export function ranOut(token: string) {
  const { exp } = claimsOf(token);
  return typeof exp === "number" && exp * 1000 <= Date.now();
}

export function forgetSignIn() {
  window.localStorage.removeItem(KEY);
}

export function keepSignIn(token: string) {
  window.localStorage.setItem(KEY, token);
}

export function storedSignIn(): string | null {
  const token = window.localStorage.getItem(KEY);
  if (!token || !ranOut(token)) return token;
  forgetSignIn();
  return null;
}

/**
 * The sign-in for one open page, held to the account it was opened by: another tab signing in must
 * not put somebody else's name on what this page sends, approves or saves.
 */
export function signInForThisPage() {
  const accountOf = (token: string) => claimsOf(token).sub ?? token;
  const first = storedSignIn();
  let account = first && accountOf(first);
  return () => {
    const token = storedSignIn();
    if (!token) return null;
    account ??= accountOf(token);
    if (accountOf(token) !== account) throw new Refusal("OTHER_ACCOUNT");
    return token;
  };
}
