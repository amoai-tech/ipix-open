export type AuthConfig = { url: string; key: string };

export type AuthError = { message: string; status?: number };

export type AuthResult<T> = {
  data: T | null;
  error: AuthError | null;
};

export interface AuthorizationDetails {
  authorization_id?: string;
  redirect_url?: string;
  user?: { email?: string | null } | null;
  client?: { name?: string } | null;
  redirect_uri?: string;
  scope?: string;
}

export interface OAuthApi {
  getAuthorizationDetails(
    authorizationId: string,
    token: string,
  ): Promise<AuthResult<AuthorizationDetails>>;
  approveAuthorization(
    authorizationId: string,
    token: string,
  ): Promise<AuthResult<{ redirect_url?: string }>>;
  denyAuthorization(
    authorizationId: string,
    token: string,
  ): Promise<AuthResult<{ redirect_url?: string }>>;
}

export interface OAuthClient {
  signInWithPassword(
    email: string,
    password: string,
  ): Promise<{ accessToken: string }>;
  getUser(
    token: string,
  ): Promise<AuthResult<{ user: { email?: string | null } | null }>>;
  signOut(token: string): Promise<void>;
  oauth: OAuthApi;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(body: unknown, response: Response): string {
  if (isRecord(body)) {
    const { error_description, msg, message, error } = body;
    for (const value of [error_description, msg, message, error]) {
      if (typeof value === "string" && value) return value;
    }
  }
  return `HTTP ${response.status}`;
}

export function createAuthClient(
  config: AuthConfig,
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response> = fetch,
): OAuthClient {
  const authBase = `${config.url.replace(/\/+$/, "")}/auth/v1`;
  const baseHeaders = {
    apikey: config.key,
    "Content-Type": "application/json",
  };

  async function request(
    path: string,
    options: { method?: string; token?: string; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = { ...baseHeaders };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const response = await fetchImpl(`${authBase}${path}`, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    const text = await response.text();
    let body: unknown = null;
    let parseFailed = false;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        parseFailed = true;
      }
    }
    if (!response.ok) {
      return {
        ok: false as const,
        response,
        body,
        message: errorMessage(body, response),
      };
    }
    if (parseFailed) {
      return {
        ok: false as const,
        response,
        body: null,
        message: "Invalid JSON response",
      };
    }
    return { ok: true as const, response, body, message: "" };
  }

  async function postConsent(
    authorizationId: string,
    token: string,
    action: "approve" | "deny",
  ): Promise<AuthResult<{ redirect_url?: string }>> {
    const result = await request(
      `/oauth/authorizations/${encodeURIComponent(authorizationId)}/consent`,
      { method: "POST", token, body: { action } },
    );
    if (!result.ok) {
      return {
        data: null,
        error: { message: result.message, status: result.response.status },
      };
    }
    return {
      data: isRecord(result.body)
        ? (result.body as { redirect_url?: string })
        : null,
      error: null,
    };
  }

  return {
    async signInWithPassword(email, password) {
      const result = await request("/token?grant_type=password", {
        method: "POST",
        body: { email, password },
      });
      if (!result.ok) throw new Error(result.message);
      if (
        !isRecord(result.body) ||
        typeof result.body.access_token !== "string"
      )
        throw new Error("Missing access token");
      return { accessToken: result.body.access_token };
    },
    async getUser(token) {
      const result = await request("/user", { token });
      if (
        !result.ok &&
        (result.response.status === 401 || result.response.status === 403)
      ) {
        return { data: { user: null }, error: null };
      }
      if (!result.ok) return { data: null, error: { message: result.message } };
      return {
        data: {
          user: isRecord(result.body)
            ? (result.body as { email?: string | null })
            : null,
        },
        error: null,
      };
    },
    async signOut(token) {
      const result = await request("/logout?scope=local", {
        method: "POST",
        token,
      });
      // 401, 403 and 404 mean the session is already gone.
      if (!result.ok && ![401, 403, 404].includes(result.response.status)) {
        throw new Error(result.message);
      }
    },
    oauth: {
      async getAuthorizationDetails(authorizationId, token) {
        const result = await request(
          `/oauth/authorizations/${encodeURIComponent(authorizationId)}`,
          { token },
        );
        if (!result.ok) {
          return {
            data: null,
            error: {
              message: result.message,
              status: result.response.status,
            },
          };
        }
        return {
          data: isRecord(result.body)
            ? (result.body as AuthorizationDetails)
            : null,
          error: null,
        };
      },
      approveAuthorization: (authorizationId, token) =>
        postConsent(authorizationId, token, "approve"),
      denyAuthorization: (authorizationId, token) =>
        postConsent(authorizationId, token, "deny"),
    },
  };
}
