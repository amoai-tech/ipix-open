// Supabase as the signed-in person, for the pages that send and review a shoot plan (IPI-1495).
import type { AuthConfig } from "./client";
import { element } from "./view";

export const PLAN_PATH = "/oauth/plan";
export const REVIEW_PATH = "/oauth/review";

const MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: "Your sign-in has ended. Sign in again to continue.",
  FORBIDDEN: "This account cannot do that for this plan.",
  RATE_LIMITED: "You have sent many plans this hour. Try again later.",
};
export const LOST = "iPix did not answer. Try again: nothing is sent twice.";

export class Refusal extends Error {
  readonly code: string;
  readonly problems: string[];
  constructor(code: string, problems: string[] = []) {
    super(MESSAGES[code] ?? `The plan was refused (${code}).`);
    this.code = code;
    this.problems = problems;
  }
}

export type Call = (
  url: string,
  data?: Record<string, unknown>,
) => Promise<Response>;

/** One request with the person's own sign-in; the answer is for the caller to read. */
export function asPerson(
  config: AuthConfig,
  getToken: () => string | null,
): Call {
  return (url, data) => {
    const token = getToken();
    if (!token) throw new Refusal("UNAUTHENTICATED");
    return fetch(url, {
      method: data ? "POST" : "GET",
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: data && JSON.stringify(data),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  };
}

export function signInLink(next: string) {
  const link = element("a", "Sign in");
  link.href = `/oauth/login?${new URLSearchParams({ next })}`;
  return link;
}
