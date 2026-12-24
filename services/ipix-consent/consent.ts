import type { AuthorizationDetails, OAuthClient } from "./client";
import { safeNextPath } from "./safe-next-path";

export type ConsentDecision = "approve" | "deny";

export interface ConsentState {
  details: AuthorizationDetails | null;
  email: string | null;
  error: string | null;
  isLoading: boolean;
  decision: ConsentDecision | null;
}

export interface ConsentControllerDependencies {
  client: OAuthClient;
  getToken: () => Promise<string | null> | string | null;
  replace: (url: string) => void;
  navigate: (url: string) => void;
  currentUrl: () => string;
  allowedRedirectOrigins: string[];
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
          this.update({ error: fallbackError, isLoading: false });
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
            : { error: fallbackError },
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

      const user = await this.deps.client.getUser(token);
      if (!this.isCurrent(owner)) return;
      if (user.error) {
        this.update({
          isLoading: false,
          error: "Unable to verify your session. Sign in again.",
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
        this.update({
          error:
            "Unable to submit authorization. Check your connection and try again.",
        });
        return;
      }
      if (!result.data?.redirect_url) {
        this.update({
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
      if (this.isCurrent(owner)) {
        this.update({
          error:
            "Unable to submit authorization. Check your connection and try again.",
        });
      }
    } finally {
      if (!redirecting && this.isCurrent(owner)) {
        owner.busy = false;
        this.update({ decision: null });
      }
    }
  }
}
