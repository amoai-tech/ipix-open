// The person reads the stored plan, then approves and saves exactly that revision, or rejects it
// (IPI-1495). The database makes every check: the session, the role, the revision and its fingerprint.

import type { ComposeShootPlanInput } from "../../agent-mastra/src/mastra/ipix/compose-shoot-plan.ts";
import { toFieldValues } from "../../agent-mastra/src/mastra/ipix/plan-fields.ts";
import type { ShootPlan } from "../../agent-mastra/src/mastra/ipix/plan-schema.ts";
import type { AuthConfig } from "./client";
import {
  decision,
  LOST,
  MESSAGES,
  PLAN_PATH,
  REVIEW_PATH,
  Refusal,
  signInLink,
  supabaseAs,
} from "./person";
import { keepDraft } from "./plan-form";
import { element } from "./view";

type Stored = {
  approvalId: string;
  brandId: string;
  revision: number;
  planHash: string;
  hashMatches: boolean;
  isCurrent: boolean;
  status: string;
  expiresAt: string | null;
  decisionNote?: string | null;
  // The service keeps the request with the plan, so it can be opened in the form again.
  plan: ShootPlan & {
    request?: ComposeShootPlanInput;
    brandDna?: { revision: number } | null;
  };
};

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

const counted = (field?: { status: string; value?: number }) =>
  field?.value === undefined
    ? undefined
    : said({ status: field.status, value: String(field.value) });

function planDetails(plan: Stored["plan"]) {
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
      [
        "Production notes",
        schedule.status === "needs_input" ? undefined : schedule.value.notes,
      ],
      ["Total cost", cost(budget.total)],
      ["Budget ceiling", cost(plan.budgetCeiling)],
      [
        "Brand DNA",
        plan.brandDna
          ? `Follows approved version ${plan.brandDna.revision}`
          : "None approved, so none was followed",
      ],
      ["Objective", said(plan.objective)],
      ["Brief", said(plan.brief)],
      ["Photo or video", said(plan.mediaType)],
      ["Location", said(plan.location)],
      ["Lighting", said(plan.lighting)],
      ["Background", said(plan.setBackground)],
      ["Products", counted(plan.productCount)],
      ["Models", counted(plan.modelCount)],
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
  go = (path: string) => window.location.assign(path),
) {
  const approvalId = new URLSearchParams(location.search).get("approval");
  // Stays in the page so screen readers hear it change.
  const status = element("p", "Loading the plan…");
  status.setAttribute("role", "status");
  const body = element("div");
  root.replaceChildren(element("h1", "Review a shoot plan"), status, body);

  const supabase = supabaseAs(config, getToken);

  function explain(error: unknown) {
    status.textContent = error instanceof Refusal ? error.message : LOST;
    if (
      !(error instanceof Refusal) ||
      !["UNAUTHENTICATED", "FORBIDDEN"].includes(error.code)
    )
      return;
    body.querySelector("a")?.remove();
    body.prepend(signInLink(`${location.pathname}${location.search}`));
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
    const decide = async (decided: "approved" | "rejected") => {
      await supabase(
        "rpc/decide_shoot_plan_revision",
        decision(stored, decided),
      );
      if (decided === "approved") return save();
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

    const { request } = plan;
    /** Opens the form with this plan in it. Sending from there closes this one. */
    const change = (label: string, replaces?: Stored) => {
      if (!request) return;
      const node = element("button", label);
      node.type = "button";
      node.addEventListener("click", () => {
        keepDraft(window, {
          brand: stored.brandId,
          values: toFieldValues(request),
          replaces: replaces && {
            approvalId: replaces.approvalId,
            revision: replaces.revision,
            planHash: replaces.planHash,
          },
        });
        go(PLAN_PATH);
      });
      buttons.push(node);
    };
    const newer = /^Replaced by ([0-9a-f-]{36})$/.exec(
      stored.decisionNote ?? "",
    )?.[1];

    const expired =
      stored.expiresAt !== null && Date.parse(stored.expiresAt) < Date.now();
    if (!stored.hashMatches) {
      status.textContent = MESSAGES.HASH_MISMATCH as string;
    } else if (!stored.isCurrent) {
      status.textContent = MESSAGES.SUPERSEDED_REVISION as string;
    } else if (stored.status === "approved") {
      status.textContent = "Approved. If it is already saved, this opens it.";
      button("Save or open the shoot", save);
    } else if (newer) {
      status.textContent = MESSAGES.SUPERSEDED_REVISION as string;
    } else if (stored.status !== "pending") {
      status.textContent = MESSAGES.ALREADY_DECIDED as string;
      change("Change and send again");
    } else if (expired) {
      status.textContent = MESSAGES.EXPIRED as string;
      change("Change and send again");
    } else {
      status.textContent = "Nothing is saved until you approve.";
      button("Approve and save", () => decide("approved"));
      change("Change this plan", stored);
      button("Reject", () => decide("rejected"));
    }
    const link = element("a", "Open the newer version");
    link.href = `${REVIEW_PATH}?${new URLSearchParams({ approval: newer ?? "" })}`;
    body.replaceChildren(
      ...(newer ? [link] : []),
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
