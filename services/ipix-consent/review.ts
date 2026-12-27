// The person reads the stored plan, then approves and saves exactly that revision, or rejects it
// (IPI-1495). The database makes every check: the session, the role, the revision and its fingerprint.
import type { ShootPlan } from "../../agent-mastra/src/mastra/ipix/plan-schema.ts";
import type { AuthConfig } from "./client";
import { element } from "./view";

export const REVIEW_PATH = "/oauth/review";

type Stored = {
  approvalId: string;
  brandId: string;
  revision: number;
  planHash: string;
  hashMatches: boolean;
  isCurrent: boolean;
  status: string;
  expiresAt: string | null;
  plan: ShootPlan;
};

const MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: "Your sign-in has ended. Sign in again to continue.",
  FORBIDDEN: "This account cannot do that for this plan.",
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
};
const LOST = "iPix did not answer. Try again: nothing is saved twice.";

class Refusal extends Error {
  readonly code: string;
  constructor(code: string) {
    super(MESSAGES[code] ?? `The plan was refused (${code}).`);
    this.code = code;
  }
}

function money(amount: number, currency = "USD") {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(
    amount,
  );
}

function rows(entries: [string, string | undefined][]) {
  const list = element("dl");
  for (const [term, value] of entries) {
    if (value) list.append(element("dt", term), element("dd", value));
  }
  return list;
}

function bullets(title: string, items: string[], tag: "ul" | "ol" = "ul") {
  if (!items.length) return [];
  const list = element(tag);
  list.append(...items.map((item) => element("li", item)));
  return [element("h2", title), list];
}

const said = (field: { status: string; value?: string }) =>
  field.status === "assumed" ? `${field.value} (not confirmed)` : field.value;

function planDetails(plan: ShootPlan) {
  const { budgetResult: budget, schedule } = plan;
  const cost = (amount?: number) =>
    amount === undefined ? undefined : money(amount, budget.currency);
  const raw = element("details");
  raw.append(
    element("summary", "Everything stored in this plan"),
    element("pre", JSON.stringify(plan, null, 2)),
  );
  return [
    rows([
      ["Channels", plan.channels.join(", ")],
      ["Shoot type", plan.shootTypeResult.shootType],
      [
        "Dates",
        schedule.status === "needs_input"
          ? undefined
          : `${schedule.value.startDate} to ${schedule.value.endDate}`,
      ],
      ["Total cost", cost(budget.total)],
      ["Budget ceiling", cost(plan.budgetCeiling)],
      ["Objective", said(plan.objective)],
      ["Brief", said(plan.brief)],
      ["Photo or video", said(plan.mediaType)],
      ["Location", said(plan.location)],
      ["Lighting", said(plan.lighting)],
      ["Background", said(plan.setBackground)],
      ["Talent", said(plan.talent)],
      ["Crew", said(plan.crew)],
      ["Studio", said(plan.studio)],
      ["Equipment", said(plan.equipment)],
    ]),
    ...(budget.disclaimer ? [element("p", budget.disclaimer)] : []),
    ...bullets(
      "Assumed values — nobody confirmed these",
      plan.assumptions.map(({ key, value, currency }) => {
        const name = key.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`);
        const shown =
          currency && typeof value === "number"
            ? money(value, currency)
            : value;
        return `${name}: ${shown}`;
      }),
    ),
    ...bullets("Check before approving", [...plan.warnings, ...plan.risks]),
    ...bullets(
      "Costs",
      (budget.expenses ?? []).map(
        ({ label, amountMinor }) => `${label}: ${cost(amountMinor / 100)}`,
      ),
    ),
    ...bullets(
      "Deliverables",
      plan.deliverablesResult.deliverables.map(
        ({ quantity, channel, format }) =>
          `${quantity} × ${channel}, ${format}`,
      ),
    ),
    ...bullets(
      "Shots",
      (plan.shotListResult?.shots ?? []).map(
        ({ description, angle }) => `${description} (${angle})`,
      ),
      "ol",
    ),
    raw,
  ];
}

export function renderReview(
  root: HTMLElement,
  config: AuthConfig,
  getToken: () => string | null,
  location: { pathname: string; search: string },
) {
  const approvalId = new URLSearchParams(location.search).get("approval");
  // Stays in the page so screen readers hear it change.
  const status = element("p", "Loading the plan…");
  status.setAttribute("role", "status");
  const body = element("div");
  root.replaceChildren(element("h1", "Review a shoot plan"), status, body);

  async function supabase(path: string, data?: Record<string, unknown>) {
    const token = getToken();
    if (!token) throw new Refusal("UNAUTHENTICATED");
    const response = await fetch(`${config.url}/rest/v1/${path}`, {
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
    if (response.status === 401) throw new Refusal("UNAUTHENTICATED");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const answer = await response.json();
    if (answer.ok === false) throw new Refusal(answer.code);
    return answer;
  }

  function explain(error: unknown) {
    status.textContent = error instanceof Refusal ? error.message : LOST;
    if (
      !(error instanceof Refusal) ||
      !["UNAUTHENTICATED", "FORBIDDEN"].includes(error.code)
    )
      return;
    const link = element("a", "Sign in");
    body.querySelector("a")?.remove();
    link.href = `/oauth/login?${new URLSearchParams({
      next: `${location.pathname}${location.search}`,
    })}`;
    body.prepend(link);
  }

  async function save() {
    const { shootId } = await supabase("rpc/save_approved_shoot", {
      p_approval_id: approvalId,
    });
    // What is shown is read back from the saved shoot, not repeated from the plan above.
    const { shoot, shots } = await supabase("rpc/get_saved_shoot", {
      p_shoot_id: shootId,
    });
    status.textContent = `Saved: ${shoot.name}, ${shots.length} shots, ${money(shoot.estimated_budget, shoot.currency)}.`;
    body.replaceChildren();
  }

  async function show() {
    const stored: Stored = await supabase("rpc/get_shoot_plan_approval", {
      p_approval_id: approvalId,
    });
    const [brand] = await supabase(
      `brands?select=name&id=eq.${encodeURIComponent(stored.brandId)}`,
    );
    const { plan } = stored;
    const decide = async (decision: "approved" | "rejected") => {
      await supabase("rpc/decide_shoot_plan_revision", {
        p_approval_id: stored.approvalId,
        p_revision: stored.revision,
        p_plan_hash: stored.planHash,
        p_decision: decision,
        // The same press again, after a lost answer, gets the same decision back.
        p_idempotency_key: `review-${decision}`,
      });
      if (decision === "approved") return save();
      status.textContent = "Rejected. Nothing was saved.";
      body.replaceChildren();
    };

    const buttons: HTMLButtonElement[] = [];
    const button = (label: string, act: () => Promise<void>) => {
      const node = element("button", label);
      node.type = "button";
      node.addEventListener("click", async () => {
        for (const each of buttons) each.disabled = true;
        status.textContent = "Working…";
        try {
          await act();
        } catch (error) {
          // The answer may have been lost after the database acted, so show what it holds now.
          const shown = await show().then(
            () => true,
            () => false,
          );
          if (!shown) for (const each of buttons) each.disabled = false;
          // With nothing left to press, what was just loaded says it better than "try again".
          if (error instanceof Refusal || body.querySelector("button")) {
            explain(error);
          }
        }
        status.focus();
      });
      buttons.push(node);
    };

    const expired =
      stored.expiresAt !== null && Date.parse(stored.expiresAt) < Date.now();
    if (!stored.hashMatches) {
      status.textContent = MESSAGES.HASH_MISMATCH as string;
    } else if (!stored.isCurrent) {
      status.textContent = MESSAGES.SUPERSEDED_REVISION as string;
    } else if (stored.status === "approved") {
      status.textContent = "Approved. If it is already saved, this opens it.";
      button("Save or open the shoot", save);
    } else if (stored.status !== "pending") {
      status.textContent = MESSAGES.ALREADY_DECIDED as string;
    } else if (expired) {
      status.textContent = MESSAGES.EXPIRED as string;
    } else {
      status.textContent = "Nothing is saved until you approve.";
      button("Approve and save", () => decide("approved"));
      button("Reject", () => decide("rejected"));
    }
    body.replaceChildren(
      element(
        "h2",
        `${brand?.name ?? "Unknown brand"}: ${said(plan.shootName)}`,
      ),
      ...planDetails(plan),
      ...buttons,
    );
  }

  status.tabIndex = -1;
  return show().catch(explain);
}
