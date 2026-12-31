// Supabase as the signed-in person, for the pages that send and review a shoot plan (IPI-1495).
import type { AuthConfig } from "./client";
import { element } from "./view";

export const PLAN_PATH = "/oauth/plan";
export const REVIEW_PATH = "/oauth/review";

export const MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: "Your sign-in has ended. Sign in again to continue.",
  FORBIDDEN: "This account cannot do that for this plan.",
  OTHER_ACCOUNT:
    "Another account signed in on this browser. Reload this page to continue.",
  NOT_FOUND: "This plan does not exist.",
  EXPIRED:
    "This plan expired before it was approved. Send it for review again.",
  SUPERSEDED_REVISION: "There is a newer version of this plan.",
  STALE_REVISION: "There is a newer version of this plan.",
  HASH_MISMATCH: "This plan was changed after it was sent.",
  NOT_APPROVED: "This plan has not been approved.",
  INVALID_INPUT: "This address does not name a plan.",
  ALREADY_DECIDED: "This plan has already been decided.",
  // Someone else pressed the same button first.
  IDEMPOTENCY_CONFLICT: "This plan has already been decided.",
  RATE_LIMITED: "You have sent many plans this hour. Try again later.",
  DECIDED_MEANWHILE:
    "Someone decided the earlier version while you were changing it, so your version was not sent for review. Send it again to propose it as a separate plan.",
};
export const LOST =
  "iPix did not answer. Try again: nothing is sent or saved twice.";

export class Refusal extends Error {
  readonly code: string;
  readonly problems: string[];
  constructor(code: string, problems: string[] = []) {
    super(MESSAGES[code] ?? `The plan was refused (${code}).`);
    this.code = code;
    this.problems = problems;
  }
}

export type Revision = {
  approvalId: string;
  revision: number;
  planHash: string;
};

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

/** The database's own functions and tables. A refusal it words as a code is thrown as one. */
export function supabaseAs(config: AuthConfig, getToken: () => string | null) {
  const call = asPerson(config, getToken);
  return async (path: string, data?: Record<string, unknown>) => {
    const response = await call(`${config.url}/rest/v1/${path}`, data);
    if (response.status === 401) throw new Refusal("UNAUTHENTICATED");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const answer = await response.json();
    if (answer.ok === false) throw new Refusal(answer.code);
    return answer;
  };
}

/** Records the person's decision on exactly this revision. The same press again gets the same answer. */
export function decision(
  of: Revision,
  decided: "approved" | "rejected" | "changes_requested" | "cancelled",
  note?: string,
) {
  return {
    p_approval_id: of.approvalId,
    p_revision: of.revision,
    p_plan_hash: of.planHash,
    p_decision: decided,
    p_idempotency_key: `review-${decided}`,
    ...(note && { p_note: note }),
  };
}

export function signInLink(next: string) {
  const link = element("a", "Sign in");
  link.href = `/oauth/login?${new URLSearchParams({ next })}`;
  return link;
}
