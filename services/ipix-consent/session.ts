// The person's sign-in on the consent pages. A review link opens in a new tab, so it is kept for
// every tab of this browser, until it runs out or they sign out (IPI-1508).
const KEY = "ipix-consent-session";

/** Only what the token says about itself: whether to use it at all is Supabase's decision. */
function ranOut(token: string) {
  try {
    const claims = token
      .split(".")[1]
      ?.replaceAll("-", "+")
      .replaceAll("_", "/");
    const { exp } = JSON.parse(atob(claims ?? ""));
    return typeof exp === "number" && exp * 1000 <= Date.now();
  } catch {
    return false;
  }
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
