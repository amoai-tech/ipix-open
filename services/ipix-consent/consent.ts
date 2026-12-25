import type { AuthorizationDetails, OAuthClient } from "./client";
import { safeNextPath } from "./safe-next-path";

export type ConsentDecision = "approve" | "deny";

export interface ConsentState {
  details: AuthorizationDetails | null;
  email: string | null;
  error: string | null;
  isLoading: boolean;
  decision: ConsentDecision | null;
  signInAgain: boolean;
  signedIn: boolean;
}

export interface ConsentControllerDependencies {
  client: OAuthClient;
  getToken: () => Promise<string | null> | string | null;
  replace: (url: string) => void;
  navigate: (url: string) => void;
  currentUrl: () => string;
  allowedRedirectOrigins: string[];
  clearToken: () => void;
}

type Owner = {
  id: string | null | undefined;
  busy: boolean;
  token?: string;
};

const withNextParam = (path: string, next: string, origin: string) => {
  const url = new URL(path, origin);
  const searchParams = new URLSearchParams(url.search);
  searchParams.set("next", next);
  url.search = searchParams.toString();
  return `${url.pathname}${url.search}${url.hash}`;
};

export class OAuthConsentController {
  state: ConsentState = {
    details: null,
    email: null,
    error: null,
    isLoading: true,
    decision: null,
    signInAgain: false,
    signedIn: false,
  };

  private owner: Owner | null = null;
  private active = false;
  private listener: ((state: ConsentState) => void) | null = null;

  constructor(private readonly deps: ConsentControllerDependencies) {}

  subscribe(listener: (state: ConsentState) => void) {
    this.listener = listener;
    listener(this.state);
  }

  dispose() {
    this.active = false;
    this.owner = null;
  }

  private emit() {
    this.listener?.(this.state);
  }

  private update(patch: Partial<ConsentState>) {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  private isCurrent(owner: Owner) {
    return this.active && this.owner === owner;
  }

  private redirectToLogin(owner: Owner, signInPath: string) {
    const current = new URL(this.deps.currentUrl());
    const path = safeNextPath(signInPath, "/oauth/login", current.origin);
    if (!this.isCurrent(owner)) return;
    this.deps.replace(
      withNextParam(
        path,
        `${current.pathname}${current.search}`,
        current.origin,
      ),
    );
  }

  private redirect(
    owner: Owner,
    url: string,
    fallbackError: string,
    ownerState: "loading" | "decision",
  ): boolean {
    try {
      const target = new URL(url, this.deps.currentUrl());
      if (!this.deps.allowedRedirectOrigins.includes(target.origin)) {
        if (this.isCurrent(owner)) {
          this.update({
            details: null,
            error: fallbackError,
            isLoading: false,
          });
        }
        return false;
      }
      if (this.isCurrent(owner)) this.deps.navigate(target.href);
      return true;
    } catch {
      if (this.isCurrent(owner)) {
        this.update(
          ownerState === "loading"
            ? { error: fallbackError, isLoading: false }
            : { details: null, error: fallbackError },
        );
      }
      return false;
    }
  }

  async setAuthorization(
    authorizationId: string | null | undefined,
    signInPath = "/oauth/login",
  ) {
    const owner: Owner = { id: authorizationId, busy: false };
    this.owner = owner;
    this.active = true;
    this.update({
      details: null,
      email: null,
      error: null,
      isLoading: true,
      decision: null,
      signInAgain: false,
      signedIn: false,
    });
    await this.load(owner, authorizationId, signInPath);
  }

  private async load(
    owner: Owner,
    authorizationId: string | null | undefined,
    signInPath: string,
  ) {
    if (!authorizationId) {
      if (this.isCurrent(owner)) {
        this.update({
          isLoading: false,
          error:
            "This page needs an authorization_id. Start again from your OAuth client.",
        });
      }
      return;
    }

    try {
      const token = await this.deps.getToken();
      if (!this.isCurrent(owner)) return;
      if (!token) {
        this.redirectToLogin(owner, signInPath);
        return;
      }
      this.update({ signedIn: true });

      const user = await this.deps.client.getUser(token);
      if (!this.isCurrent(owner)) return;
      if (user.error) {
        this.update({
          isLoading: false,
          error: "Unable to verify your session. Sign in again.",
          signInAgain: true,
        });
        return;
      }
      if (!user.data?.user) {
        this.redirectToLogin(owner, signInPath);
        return;
      }

      // Bind this authorization to the token that load() verified and displayed.
      owner.token = token;
      const result = await this.deps.client.oauth.getAuthorizationDetails(
        authorizationId,
        token,
      );
      if (!this.isCurrent(owner)) return;
      if (result.error) {
        this.update({
          isLoading: false,
          error:
            "Unable to load authorization. Start again from your OAuth client.",
          signInAgain: true,
        });
        return;
      }

      const details = result.data;
      if (!details || !("authorization_id" in details)) {
        if (!details?.redirect_url) {
          this.update({
            isLoading: false,
            error:
              "Unable to load authorization. Start again from your OAuth client.",
          });
          return;
        }
        this.redirect(
          owner,
          details.redirect_url,
          "Unable to load authorization. Start again from your OAuth client.",
          "loading",
        );
        return;
      }

      this.update({
        details,
        email: details.user?.email ?? null,
        isLoading: false,
      });
    } catch {
      if (this.isCurrent(owner)) {
        this.update({
          isLoading: false,
          error:
            "Unable to load authorization. Check your connection and start again.",
        });
      }
    }
  }

  // A failed or lost reply does not say whether the answer was recorded, so ask.
  private async recheck(owner: Owner, authorizationId: string, token: string) {
    const retry =
      "Unable to submit authorization. Check your connection and try again.";
    const unknown =
      "We could not confirm whether your answer was received. Check your connection, then reload this page.";
    const closed =
      "This request is no longer open. Your answer may already have been received. Start again from your OAuth client.";
    const check = await this.deps.client.oauth
      .getAuthorizationDetails(authorizationId, token)
      .catch(() => null);
    if (!this.isCurrent(owner)) return false;
    const status = check?.error?.status;
    if (status === 401 || status === 403) {
      this.redirectToLogin(owner, "/oauth/login");
      return true;
    }
    if (status === 400 || status === 404) {
      this.update({ details: null, error: closed });
      return false;
    }
    // Already consented: Supabase answers with the callback instead of details.
    const data = check?.data;
    if (data?.redirect_url && !("authorization_id" in data)) {
      return this.redirect(owner, data.redirect_url, closed, "decision");
    }
    // Offer the choice again only when Supabase shows the request is still open.
    const open =
      data !== undefined &&
      data !== null &&
      "authorization_id" in data &&
      data.authorization_id === authorizationId;
    this.update(open ? { error: retry } : { details: null, error: unknown });
    return false;
  }

  // Supabase ties a request to the first account that opens it, so another
  // account cannot finish this one: sign out and have them start again.
  async signOut() {
    const owner = this.owner;
    if (!owner || owner.busy) return;
    // A new owner makes anything still loading for the old one stop updating.
    const signedOut: Owner = { id: owner.id, busy: true };
    this.owner = signedOut;
    const token = owner.token ?? (await this.deps.getToken());
    // Forget the token here even if Supabase cannot be reached.
    this.deps.clearToken();
    this.update({
      details: null,
      email: null,
      error:
        "You are signed out of this page. To use another account, go back to OpenBot and sign in again.",
      signInAgain: false,
      signedIn: false,
    });
    if (!token) return;
    try {
      await this.deps.client.signOut(token);
    } catch {
      if (this.isCurrent(signedOut)) {
        this.update({
          error:
            "This tab is signed out, but we could not confirm it with the server. Close the browser on a shared computer.",
        });
      }
    }
  }

  async decide(action: ConsentDecision) {
    const owner = this.owner;
    const authorizationId = owner?.id;
    if (
      !owner ||
      !authorizationId ||
      owner.busy ||
      this.state.details?.authorization_id !== authorizationId
    )
      return;

    owner.busy = true;
    this.update({ decision: action, error: null });
    let redirecting = false;
    try {
      const token = owner.token;
      if (!this.isCurrent(owner)) return;
      if (!token) {
        this.update({
          error:
            "Unable to submit authorization. Check your connection and try again.",
        });
        return;
      }

      const result =
        action === "approve"
          ? await this.deps.client.oauth.approveAuthorization(
              authorizationId,
              token,
            )
          : await this.deps.client.oauth.denyAuthorization(
              authorizationId,
              token,
            );
      if (!this.isCurrent(owner)) return;
      if (result.error) {
        // The stored token has expired, so retrying with it can never succeed.
        if (result.error.status === 401 || result.error.status === 403) {
          redirecting = true;
          this.redirectToLogin(owner, "/oauth/login");
          return;
        }
        redirecting = await this.recheck(owner, authorizationId, token);
        return;
      }
      if (!result.data?.redirect_url) {
        this.update({
          details: null,
          error:
            "The server did not return a redirect. Start again from your OAuth client.",
        });
        return;
      }
      redirecting = this.redirect(
        owner,
        result.data.redirect_url,
        "Unable to submit authorization. Check your connection and try again.",
        "decision",
      );
    } catch {
      if (this.isCurrent(owner) && owner.token) {
        redirecting = await this.recheck(owner, authorizationId, owner.token);
      }
    } finally {
      if (!redirecting && this.isCurrent(owner)) {
        owner.busy = false;
        this.update({ decision: null });
      }
    }
  }
}
