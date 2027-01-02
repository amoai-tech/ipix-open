/**
 * Thin server-side Supabase Auth client for the dev-only host shell.
 *
 * Uses the publishable key only (never a service/secret key). It exists so the browser never
 * receives a first-party Supabase access or refresh token: the host exchanges email/password
 * server-side and keeps the session behind an opaque HttpOnly cookie.
 */

export type SupabaseUser = {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

export type SupabaseSession = {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: SupabaseUser;
};

export class SupabaseAuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SupabaseAuthError";
  }
}

function messageOf(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    for (const key of [
      "error_description",
      "msg",
      "message",
      "error",
    ] as const) {
      const value = record[key];
      if (typeof value === "string" && value) return value;
    }
  }
  return fallback;
}

function codeOf(body: unknown): string {
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    for (const key of ["error_code", "code", "error"] as const) {
      const value = record[key];
      if (typeof value === "string" && value) return value;
    }
  }
  return "SUPABASE_ERROR";
}

function sessionOf(body: unknown): SupabaseSession {
  if (!body || typeof body !== "object") {
    throw new SupabaseAuthError(
      502,
      "INVALID_AUTH_RESPONSE",
      "Bad auth answer",
    );
  }
  const record = body as Record<string, unknown>;
  const user = record.user;
  if (
    typeof record.access_token !== "string" ||
    typeof record.refresh_token !== "string" ||
    !user ||
    typeof user !== "object" ||
    typeof (user as Record<string, unknown>).id !== "string"
  ) {
    throw new SupabaseAuthError(
      502,
      "INVALID_AUTH_RESPONSE",
      "Auth answer had no session",
    );
  }
  return {
    accessToken: record.access_token,
    refreshToken: record.refresh_token,
    expiresInSeconds:
      typeof record.expires_in === "number" ? record.expires_in : 3600,
    user: user as SupabaseUser,
  };
}

export type SupabaseAuth = ReturnType<typeof createSupabaseAuth>;

export function createSupabaseAuth(
  config: { url: string; publishableKey: string },
  fetchImpl: typeof fetch = fetch,
) {
  const base = `${config.url.replace(/\/+$/, "")}/auth/v1`;
  const headers: Record<string, string> = {
    apikey: config.publishableKey,
    "Content-Type": "application/json",
  };

  async function request(
    path: string,
    options: { method?: string; token?: string; body?: unknown } = {},
  ) {
    const requestHeaders: Record<string, string> = { ...headers };
    if (options.token) {
      requestHeaders.Authorization = `Bearer ${options.token}`;
    }
    const response = await fetchImpl(`${base}${path}`, {
      method: options.method ?? "GET",
      headers: requestHeaders,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    const text = await response.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }
    if (!response.ok) {
      throw new SupabaseAuthError(
        response.status,
        codeOf(body),
        messageOf(body, `Supabase Auth answered ${response.status}`),
      );
    }
    return body;
  }

  return {
    async signUp(email: string, password: string): Promise<void> {
      await request("/signup", {
        method: "POST",
        body: { email, password },
      });
    },

    async signInWithPassword(
      email: string,
      password: string,
    ): Promise<SupabaseSession> {
      const body = await request("/token?grant_type=password", {
        method: "POST",
        body: { email, password },
      });
      return sessionOf(body);
    },

    async refresh(refreshToken: string): Promise<SupabaseSession> {
      const body = await request("/token?grant_type=refresh_token", {
        method: "POST",
        body: { refresh_token: refreshToken },
      });
      return sessionOf(body);
    },

    async getUser(accessToken: string): Promise<SupabaseUser> {
      const body = await request("/user", { token: accessToken });
      if (!body || typeof body !== "object") {
        throw new SupabaseAuthError(
          502,
          "INVALID_AUTH_RESPONSE",
          "Bad user answer",
        );
      }
      const user = body as Record<string, unknown>;
      if (typeof user.id !== "string") {
        throw new SupabaseAuthError(
          502,
          "INVALID_AUTH_RESPONSE",
          "User answer had no id",
        );
      }
      return user as SupabaseUser;
    },

    async signOut(accessToken: string): Promise<void> {
      try {
        await request("/logout?scope=local", {
          method: "POST",
          token: accessToken,
        });
      } catch (error) {
        // An expired or already-ended session is still signed out locally.
        if (
          !(error instanceof SupabaseAuthError) ||
          ![401, 403, 404].includes(error.status)
        ) {
          throw error;
        }
      }
    },
  };
}
