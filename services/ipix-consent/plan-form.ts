// The person checks, changes and sends a shoot plan (IPI-1495). It is worked out again by the service,
// so nothing calculated here is trusted, and sending approves and saves nothing.
import {
  fromFieldValues,
  libraryWord,
  PLAN_FIELDS,
  type PlanField,
  type PlanFieldName,
  type PlanFieldValues,
} from "../../agent-mastra/src/mastra/ipix/plan-fields.ts";
import type { AuthConfig } from "./client";
import {
  asPerson,
  decision,
  LOST,
  PLAN_PATH,
  REVIEW_PATH,
  Refusal,
  type Revision,
  signInLink,
  supabaseAs,
} from "./person";
import { element } from "./view";

const DRAFT_KEY = "ipix-shoot-plan";
const FIELDS = Object.entries<PlanField>(PLAN_FIELDS) as [
  PlanFieldName,
  PlanField,
][];

/** The field each part of the form starts with. */
const PARTS: Partial<Record<PlanFieldName, string>> = {
  shootName: "Basics",
  channels: "Images and videos",
  currency: "Budget",
  scheduleStartDate: "Dates",
  location: "Production",
};

/** What the page keeps in this tab, so a reload, a new sign-in or a lost answer loses nothing. */
export type Draft = {
  /** Its ID: another company can have a brand with the same name. */
  brand?: string;
  values: PlanFieldValues;
  /** The last thing sent and its key: the same plan sent again is the same proposal. */
  sent?: { body: string; key: string };
  /** Fields as an assistant's link left them, marked until the person changes them. */
  unchecked?: PlanFieldName[];
  /** The plan being changed, closed once the new one is in. */
  replaces?: Revision;
};
type Page = Pick<Window, "sessionStorage" | "history"> & {
  location: Pick<Location, "hash" | "pathname">;
};

export function keepDraft(page: Pick<Page, "sessionStorage">, draft: Draft) {
  page.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
}

/** A link from chat carries the plan after "#", which browsers never send to a server. */
function openDraft(page: Page): Draft {
  const kept = JSON.parse(
    page.sessionStorage.getItem(DRAFT_KEY) ?? '{"values":{}}',
  ) as Draft;
  if (page.location.hash.length > 1) {
    const { brand, ...values } = Object.fromEntries(
      new URLSearchParams(page.location.hash.slice(1)),
    );
    // An unanswered send keeps its key, so opening its link again does not send it twice.
    const draft = {
      brand,
      values,
      sent: kept.sent,
      unchecked: FIELDS.map(([name]) => name),
    };
    keepDraft(page, draft);
    page.history.replaceState(null, "", page.location.pathname);
    return draft;
  }
  return kept;
}

function labelled(name: string, label: string, input: HTMLElement) {
  const wrapper = element("div");
  const caption = element("label", label);
  caption.htmlFor = input.id = `plan-${name}`;
  wrapper.append(caption, input);
  return wrapper;
}

function select(choices: readonly (readonly [string, string])[]) {
  const input = element("select");
  for (const [value, label] of [["", "Not decided"], ...choices] as const) {
    const option = element("option", label);
    option.value = value;
    input.append(option);
  }
  return input;
}

function describe(node: Element, ...ids: string[]) {
  const others = node.getAttribute("aria-describedby")?.split(" ") ?? [];
  node.setAttribute("aria-describedby", [...others, ...ids].join(" "));
}

/** Says who filled a field in, or that nobody did. Gone once the person changes it. */
function mark(name: PlanFieldName, node: HTMLElement, value: string) {
  const note = element(
    "small",
    value ? "Filled in by the assistant. Check it." : "Not filled in yet.",
  );
  note.id = `plan-${name}-mark`;
  note.dataset.mark = "";
  node.append(note);
  const described = node.matches("fieldset")
    ? node
    : (node.querySelector("input, select, textarea") ?? node);
  describe(described, note.id);
  node.addEventListener("input", () => note.remove(), { once: true });
}

/** One field, and how to read it. Outside the library fields, a value no choice offers is left undecided. */
function control(name: PlanFieldName, field: PlanField, value: string) {
  if (field.many) {
    const chosen = value.split("\n");
    const group = element("fieldset");
    group.append(element("legend", field.label));
    const boxes = (field.choices ?? []).map(([each, label]) => {
      const box = element("input");
      box.type = "checkbox";
      box.value = each;
      box.checked = chosen.includes(each);
      const caption = element("label");
      caption.append(box, ` ${label}`);
      group.append(caption);
      return box;
    });
    const read = () =>
      boxes
        .filter((box) => box.checked)
        .map((box) => box.value)
        .join("\n");
    return { node: group, read };
  }
  if (field.choices) {
    const input = select(field.choices);
    const shown = field.library ? libraryWord(field, value) : value;
    const known = field.choices.some(([each]) => each === shown);
    if (field.library && value && !known) {
      const option = element(
        "option",
        `${value} (not in the list: choose one)`,
      );
      option.value = value;
      input.append(option);
      // The option's own words are the message.
      input.setAttribute("aria-invalid", "true");
      input.addEventListener("input", () => {
        if (input.value === value) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
      });
    }
    input.value = known || field.library ? shown : "";
    return {
      node: labelled(name, field.label, input),
      read: () => input.value,
    };
  }
  if (field.kind === "long" || field.kind === "lines") {
    const input = element("textarea");
    input.rows = 3;
    input.value = value;
    const node = labelled(name, field.label, input);
    if (field.hint) {
      const hint = element("small", field.hint);
      hint.id = `plan-${name}-hint`;
      describe(input, hint.id);
      node.append(hint);
    }
    return { node, read: () => input.value };
  }
  const input = element("input");
  input.type =
    field.kind === "count" || field.kind === "money" ? "number" : field.kind;
  if (field.kind === "count") input.min = "1";
  if (field.kind === "money") {
    input.min = "0";
    input.step = "0.01";
  }
  input.value = value;
  return { node: labelled(name, field.label, input), read: () => input.value };
}

/** The service names a field the way the rules do; the person knows it by its label. */
function inWords(problem: string) {
  const [, name, rest] = /^(?:request\.)?(\w+)(?:\.\d+)*(.*)$/.exec(
    problem,
  ) ?? [null, "", ""];
  const field = FIELDS.find(([each]) => each === name)?.[1];
  if (name === "schedule") return "First day and last day are needed";
  if (!rest && (name === "crewCount" || name === "studioType")) {
    return "Costs are needed, or a crew size and studio type to estimate them";
  }
  if (!field) return problem;
  return rest ? `${field.label}${rest}` : `${field.label} is needed`;
}

export async function renderPlanForm(
  root: HTMLElement,
  config: AuthConfig,
  getToken: () => string | null,
  page: Page,
) {
  const draft = openDraft(page);
  // Stays in the page so screen readers hear it change.
  const status = element("p", "Loading your brands…");
  status.setAttribute("role", "status");
  status.tabIndex = -1;
  const body = element("div");
  root.replaceChildren(
    element("h1", "Send a shoot plan for review"),
    status,
    body,
  );
  const call = asPerson(config, getToken);
  const supabase = supabaseAs(config, getToken);

  function explain(error: unknown) {
    root.querySelector("[data-problems]")?.remove();
    status.textContent = error instanceof Refusal ? error.message : LOST;
    if (!(error instanceof Refusal)) return;
    const more = element("div");
    more.dataset.problems = "";
    if (["UNAUTHENTICATED", "FORBIDDEN"].includes(error.code)) {
      more.append(signInLink(PLAN_PATH));
    }
    if (error.problems.length) {
      status.textContent = "This plan cannot be sent yet:";
      const list = element("ul");
      list.append(
        ...[...new Set(error.problems.map(inWords))].map((each) =>
          element("li", each),
        ),
      );
      more.append(list);
    }
    status.after(more);
  }

  let brands: { id: string; name: string }[];
  try {
    brands = await supabase("brands?select=id,name&order=name");
  } catch (error) {
    explain(error);
    return;
  }

  const brand = select(brands.map(({ id, name }) => [id, name]));
  brand.required = true;
  // One this account cannot see is left for the person to choose.
  if (brands.some(({ id }) => id === draft.brand)) {
    brand.value = draft.brand ?? "";
  }
  const controls = FIELDS.map(
    ([name, field]) =>
      [name, field, control(name, field, draft.values[name] ?? "")] as const,
  );
  const extras = element("details");
  const more = element("div");
  extras.append(element("summary", "More details"), more);
  // Never hide something the person is about to send.
  extras.open = controls.some(([, field, { read }]) => field.extra && read());
  const send = element("button", "Send for review");
  send.type = "submit";
  const form = element("form");
  let part: HTMLElement = form;
  for (const [name, field, { node, read }] of controls) {
    const heading = PARTS[name];
    if (heading) {
      part = element("section");
      part.append(element("h2", heading));
      form.append(part);
    }
    (field.extra ? more : part).append(node);
    // An empty extra is only for some plans, so it is not missing.
    if (draft.unchecked?.includes(name) && (read() || !field.extra)) {
      mark(name, node, read());
    }
    node.addEventListener("input", () => {
      draft.unchecked = draft.unchecked?.filter((each) => each !== name);
    });
  }
  form.querySelector("h2")?.after(labelled("brand", "Brand", brand));
  form.append(extras, send);

  const current = (): Draft => ({
    ...draft,
    brand: brand.value,
    values: Object.fromEntries(
      controls.map(([name, , { read }]) => [name, read()]),
    ),
  });
  form.addEventListener("input", () => keepDraft(page, current()));

  /**
   * Closes the earlier version, which only one person can do. Whoever comes second withdraws the
   * version just sent, so one plan never leaves two behind to approve.
   */
  async function replace(earlier: Revision, sent: Revision) {
    const decide = "rpc/decide_shoot_plan_revision";
    try {
      await supabase(
        decide,
        decision(
          earlier,
          "changes_requested",
          `Replaced by ${sent.approvalId}`,
        ),
      );
    } catch (error) {
      if (!(error instanceof Refusal) || error.code === "UNAUTHENTICATED") {
        throw error;
      }
      // An expired plan can no longer be approved, so there is nothing to close.
      if (error.code === "EXPIRED") return;
      await supabase(decide, decision(sent, "cancelled"));
      // The next send is a plan of its own, with a new key.
      draft.replaces = draft.sent = undefined;
      keepDraft(page, current());
      throw new Refusal("DECIDED_MEANWHILE");
    }
  }

  async function submit() {
    const { request, problems } = fromFieldValues(current().values);
    if (problems.length) throw new Refusal("INVALID_INPUT", problems);
    const content = JSON.stringify({ brandId: brand.value, request });
    if (draft.sent?.body !== content) {
      draft.sent = { body: content, key: crypto.randomUUID() };
    }
    keepDraft(page, current());
    const response = await call("/oauth/shoot-plans", {
      brandId: brand.value,
      request,
      idempotencyKey: draft.sent.key,
    });
    const answer = await response.json();
    if (response.status >= 500) throw new Error(answer.code);
    if (!response.ok) throw new Refusal(answer.code, answer.problems);
    if (draft.replaces) await replace(draft.replaces, answer);
    page.sessionStorage.removeItem(DRAFT_KEY);
    status.textContent = "Sent for review. Nothing is approved or saved yet.";
    const link = element("a", "Open the plan to review it");
    link.href = `${REVIEW_PATH}?${new URLSearchParams({ approval: answer.approvalId })}`;
    body.replaceChildren(link);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    // Success clears the page, so nothing may be changed meanwhile.
    send.disabled = form.inert = true;
    root.querySelector("[data-problems]")?.remove();
    status.textContent = "Sending…";
    await submit().catch(explain);
    send.disabled = form.inert = false;
    status.focus();
  });

  status.textContent = brands.length
    ? draft.replaces
      ? "Change what you need. Sending this replaces the version you opened."
      : draft.unchecked
        ? "Check every field: the plan is worked out from exactly what is here."
        : "Fill in the plan, then send it for review. You do not need the assistant."
    : "Your company has no brands yet.";
  body.replaceChildren(...(brands.length ? [form] : []));
}
