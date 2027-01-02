import { randomBytes } from "node:crypto";

export type HostSession = {
  id: string;
  userId: string;
  email: string;
  name: string;
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  csrf: string;
  createdAt: number;
  expiresAt: number;
};

/**
 * Opaque host sessions, kept only in this dev process.
 *
 * The browser receives the random id and a CSRF value; the Supabase access/refresh tokens never
 * leave the server. A restart signs everyone out, which is acceptable for the isolated PoC.
 */
export class SessionStore {
  private readonly sessions = new Map<string, HostSession>();

  constructor(private readonly ttlSeconds: number) {}

  create(input: {
    userId: string;
    email: string;
    name: string;
    accessToken: string;
    refreshToken: string;
    expiresInSeconds: number;
    now?: number;
  }): HostSession {
    const now = input.now ?? Date.now();
    const session: HostSession = {
      id: randomBytes(32).toString("base64url"),
      userId: input.userId,
      email: input.email,
      name: input.name,
      accessToken: input.accessToken,
      refreshToken: input.refreshToken,
      accessExpiresAt: now + input.expiresInSeconds * 1000,
      csrf: randomBytes(32).toString("base64url"),
      createdAt: now,
      expiresAt: now + this.ttlSeconds * 1000,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  get(id: string | undefined, now = Date.now()): HostSession | undefined {
    if (!id) return undefined;
    const session = this.sessions.get(id);
    if (!session) return undefined;
    if (session.expiresAt <= now) {
      this.sessions.delete(id);
      return undefined;
    }
    return session;
  }

  delete(id: string | undefined): void {
    if (id) this.sessions.delete(id);
  }

  size(): number {
    return this.sessions.size;
  }
}
