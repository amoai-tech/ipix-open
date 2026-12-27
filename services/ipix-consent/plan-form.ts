// The person checks, changes and sends a shoot plan (IPI-1495). It is worked out again by the service,
// so nothing calculated here is trusted, and sending approves and saves nothing.
import {
  fromFieldValues,
  PLAN_FIELDS,
  type PlanField,
  type PlanFieldName,
  type PlanFieldValues,
} from "../../agent-mastra/src/mastra/ipix/plan-fields.ts";
import type { AuthConfig } from "./client";
import {
  asPerson,
  LOST,
  PLAN_PATH,
  REVIEW_PATH,
  Refusal,
  signInLink,
} from "./person";
import { element } from "./view";

const DRAFT_KEY = "ipix-shoot-plan";
const FIELDS = Object.entries<PlanField>(PLAN_FIELDS) as [
  PlanFieldName,
  PlanField,
][];

/** What the page keeps in this tab, so a reload, a new sign-in or a lost answer loses nothing. */
export type Draft = {
  /** Its ID: another company can have a brand with the same name. */
  brand?: string;
  values: PlanFieldValues;
  /** The last thing sent and its key: the same plan sent again is the same proposal. */
  sent?: { body: string; key: string };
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
    const draft = { brand, values, sent: kept.sent };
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

/** One field, and how to read it. A value no choice offers is left undecided. */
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
    input.value = field.choices.some(([each]) => each === value) ? value : "";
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
      input.setAttribute("aria-describedby", hint.id);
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
    const answer = await call(
      `${config.url}/rest/v1/brands?select=id,name&order=name`,
    );
    if (answer.status === 401) throw new Refusal("UNAUTHENTICATED");
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    brands = await answer.json();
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
  extras.append(element("summary", "More details"));
  // Never hide something the person is about to send.
  extras.open = controls.some(([, field, { read }]) => field.extra && read());
  const send = element("button", "Send for review");
  send.type = "submit";
  const form = element("form");
  form.append(labelled("brand", "Brand", brand));
  for (const [, field, { node }] of controls) {
    (field.extra ? extras : form).append(node);
  }
  form.append(extras, send);

  const current = (): Draft => ({
    ...draft,
    brand: brand.value,
    values: Object.fromEntries(
      controls.map(([name, , { read }]) => [name, read()]),
    ),
  });
  form.addEventListener("input", () => keepDraft(page, current()));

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
    ? "Check every field: the plan is worked out from exactly what is here."
    : "Your company has no brands yet.";
  body.replaceChildren(...(brands.length ? [form] : []));
}
