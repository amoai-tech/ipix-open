import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

// Loaded by path: this folder's type check does not allow the `.ts` imports inside these files, and
// its settings are part of the pinned release.
const load = (path: string) => import(`../../${path}`);
const { composeShootPlan } = await load(
  "agent-mastra/src/mastra/ipix/compose-shoot-plan.ts",
);
const { renderReview } = await load("services/ipix-consent/review.ts");
const { renderPlanForm } = await load("services/ipix-consent/plan-form.ts");
const { signInForThisPage } = await load("services/ipix-consent/session.ts");

// The review page in a DOM, on a plan from the real rules, with only the database's replies faked.
// The local Supabase smoke proves the same calls against the real functions.
const realFetch = globalThis.fetch;
beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());
afterEach(() => {
  globalThis.fetch = realFetch;
});

const text = Object.fromEntries(
  [
    "shootName",
    "objective",
    "location",
    "lighting",
    "setBackground",
    "talent",
    "crew",
    "studio",
    "equipment",
  ].map((name) => [name, `Agreed ${name}`]),
);
const references = {
  loadChannelSpecs: async () => new Map(),
  loadTrustedShotReferences: async () => [
    {
      id: "11111111-1111-4111-8111-111111111111",
      angle: "front",
      description: "Front view",
      channelFit: ["shopify"],
    },
  ],
};
const request = {
  channels: ["shopify"],
  shootType: "ecommerce_pdp",
  mediaType: "photo",
  imageCount: 30,
  scheduleStartDate: "2027-06-01",
  scheduleEndDate: "2027-06-02",
  scheduleNotes: "Start at sunrise",
  currency: "USD",
  budgetCeiling: 5000,
  expenses: [{ label: "Crew", amountMinor: 480_000 }],
  ...text,
};
const plan = await composeShootPlan(request, references, "operator");

/** The database as the page sees it, holding one plan. */
function database(stored: Record<string, unknown> = {}) {
  const row = {
    ok: true,
    approvalId: "a",
    brandId: "b",
    revision: 3,
    planHash: "exact",
    hashMatches: true,
    isCurrent: true,
    status: "pending",
    expiresAt: null,
    plan,
    ...stored,
  };
  const calls: [string, Record<string, unknown>][] = [];
  let lose: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const name = new URL(url).pathname.split("/").pop() as string;
    const data = init.body ? JSON.parse(String(init.body)) : {};
    calls.push([name, data]);
    if (name === "decide_shoot_plan_revision") row.status = data.p_decision;
    if (lose.includes(name)) {
      lose = lose.filter((each) => each !== name);
      throw new TypeError("connection lost");
    }
    const answers: Record<string, unknown> = {
      get_shoot_plan_approval: row,
      brands: [{ name: "Maaji" }],
      decide_shoot_plan_revision: { ok: true },
      save_approved_shoot: { ok: true, shootId: "s" },
      get_saved_shoot: {
        ok: true,
        shoot: { name: "Summer", estimated_budget: 4800, currency: "USD" },
        shots: [{}, {}],
      },
    };
    return Response.json(answers[name]);
  }) as unknown as typeof fetch;
  return {
    calls: (name: string) =>
      calls.filter(([called]) => called === name).map(([, data]) => data),
    loseAnswerTo: (...names: string[]) => {
      lose = names;
    },
  };
}

const settle = () => new Promise((done) => setTimeout(done, 10));
async function open(
  token: string | null = "person",
  signIn: () => string | null = () => token,
) {
  const root = document.createElement("main");
  document.body.replaceChildren(root);
  const visited: string[] = [];
  await renderReview(
    root,
    { url: "https://project.example.test", key: "sb_publishable_test" },
    signIn,
    { pathname: "/oauth/review", search: "?approval=a" },
    (path: string) => visited.push(path),
  );
  const buttons = () =>
    [...root.querySelectorAll("button")].map((node) => node.textContent);
  return {
    root,
    visited,
    buttons,
    status: () => root.querySelector('[role="status"]')?.textContent,
    press: async (label: string) => {
      const found = [...root.querySelectorAll("button")].find(
        (node) => node.textContent === label,
      );
      if (!found) throw new Error(`No button "${label}"`);
      found.click();
      await settle();
    },
  };
}

test("approving sends the exact revision on screen, saves it and reads it back", async () => {
  const db = database();
  const page = await open();
  page.root.querySelector("details")?.remove();
  expect(page.root.textContent).toContain("Maaji: Agreed shootName");
  expect(page.root.textContent).toContain("Start at sunrise");
  expect(page.root.textContent).toContain("$4,800.00");
  expect(db.calls("decide_shoot_plan_revision")).toEqual([]);

  await page.press("Approve and save");
  expect(db.calls("decide_shoot_plan_revision")).toEqual([
    {
      p_approval_id: "a",
      p_revision: 3,
      p_plan_hash: "exact",
      p_decision: "approved",
      p_idempotency_key: "review-approved",
    },
  ]);
  expect(page.status()).toBe("Saved: Summer, 2 shots, $4,800.00.");
  expect(page.buttons()).toEqual([]);
});

test("rates nobody supplied are shown as assumed before approval", async () => {
  const assumed = await composeShootPlan(
    {
      channels: ["shopify"],
      shootType: "ecommerce_pdp",
      mediaType: "photo",
      scheduleStartDate: "2027-06-01",
      scheduleEndDate: "2027-06-02",
      currency: "USD",
      budgetCeiling: 5000,
      crewCount: 2,
      studioType: "rental",
      ...text,
    },
    references,
    "operator",
  );
  database({ plan: assumed });
  const page = await open();
  page.root.querySelector("details")?.remove();
  expect(page.root.textContent).toContain("Assumed values");
  expect(page.root.textContent).toMatch(/crew day rate: \$[\d,.]+/);
  expect(page.root.textContent).toContain("Estimate only");
});

test("a requested count that is still unknown is omitted, never shown as undefined", async () => {
  database({
    plan: {
      ...plan,
      productCount: { status: "needs_input" },
      modelCount: { status: "needs_input" },
    },
  });
  const page = await open();
  expect(page.root.textContent).not.toContain("Products undefined");
  expect(page.root.textContent).not.toContain("Models undefined");
  expect(page.root.textContent).not.toContain("Products");
  expect(page.root.textContent).not.toContain("Models");
});

test("rejecting saves nothing", async () => {
  const db = database();
  const page = await open();
  await page.press("Reject");
  expect(db.calls("decide_shoot_plan_revision")[0]?.p_decision).toBe(
    "rejected",
  );
  expect(db.calls("save_approved_shoot")).toEqual([]);
  expect(page.buttons()).toEqual([]);
});

test("a lost answer after approval leaves only the save to finish", async () => {
  const db = database();
  const page = await open();
  db.loseAnswerTo("save_approved_shoot");
  await page.press("Approve and save");
  expect(page.buttons()).toEqual(["Save or open the shoot"]);
  await page.press("Save or open the shoot");
  expect(db.calls("decide_shoot_plan_revision")).toHaveLength(1);
  expect(page.status()).toStartWith("Saved:");
});

test("a connection that stays down leaves the button to press again", async () => {
  const db = database();
  const page = await open();
  db.loseAnswerTo("decide_shoot_plan_revision", "get_shoot_plan_approval");
  await page.press("Approve and save");
  expect(page.status()).toContain("Try again");
  await page.press("Approve and save");
  expect(page.status()).toStartWith("Saved:");
});

test("a lost answer to a rejection reads as decided, not as try again", async () => {
  const db = database();
  const page = await open();
  db.loseAnswerTo("decide_shoot_plan_revision");
  await page.press("Reject");
  expect(page.buttons()).toEqual([]);
  expect(page.status()).toBe("This plan has already been decided.");
});

test("a changed, replaced, decided or expired plan cannot be approved", async () => {
  for (const stored of [
    { hashMatches: false },
    { isCurrent: false },
    { status: "rejected" },
    { expiresAt: "2020-01-01T00:00:00Z" },
  ]) {
    database(stored);
    expect((await open()).buttons()).toEqual([]);
  }
});

test("a signed-out person is sent to sign in and back to this plan", async () => {
  database();
  const page = await open(null);
  expect(page.root.querySelector("a")?.getAttribute("href")).toBe(
    "/oauth/login?next=%2Foauth%2Freview%3Fapproval%3Da",
  );
});

/** The form after "Change this plan", with the service and the decisions of the database faked. */
async function change(
  answerTo: (decision: Record<string, unknown>) => object | null,
) {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/oauth/plan");
  database({ plan: { ...plan, request } });
  const review = await open();
  await review.press("Change this plan");
  expect(review.visited).toEqual(["/oauth/plan"]);

  const sent: Record<string, unknown>[] = [];
  const decisions: Record<string, unknown>[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (String(url).includes("/brands")) {
      return Response.json([{ id: "b", name: "Maaji" }]);
    }
    const body = JSON.parse(String(init.body));
    if (url === "/oauth/shoot-plans") {
      sent.push(body);
      return Response.json({ approvalId: "new", revision: 1, planHash: "h" });
    }
    decisions.push(body);
    const answer = answerTo(body);
    if (!answer) throw new TypeError("connection lost");
    return Response.json(answer);
  }) as unknown as typeof fetch;
  const root = document.createElement("main");
  document.body.replaceChildren(root);
  await renderPlanForm(
    root,
    { url: "https://project.example.test", key: "sb_publishable_test" },
    () => "person",
    window,
  );
  const images = root.querySelector("#plan-imageCount") as HTMLInputElement;
  expect(images.value).toBe("30");
  expect(root.querySelector<HTMLSelectElement>("#plan-brand")?.value).toBe("b");
  images.value = "20";
  const send = async () => {
    root
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { cancelable: true }));
    await settle();
  };
  return { root, sent, decisions, send };
}
const closing = {
  p_approval_id: "a",
  p_revision: 3,
  p_plan_hash: "exact",
  p_decision: "changes_requested",
  p_idempotency_key: "review-changes_requested",
  p_note: "Replaced by new",
};

test("a changed plan is sent as a new version and closes the one it replaces", async () => {
  const form = await change(() => ({ ok: true }));
  await form.send();
  expect(form.sent[0]?.request).toEqual({ ...request, imageCount: 20 });
  expect(form.decisions).toEqual([closing]);
  expect(form.root.querySelector("a")?.getAttribute("href")).toBe(
    "/oauth/review?approval=new",
  );
});

test("a change that comes second is withdrawn", async () => {
  const form = await change(({ p_approval_id }) =>
    p_approval_id === "a"
      ? { ok: false, code: "ALREADY_DECIDED" }
      : { ok: true },
  );
  await form.send();
  expect(form.decisions[1]).toMatchObject({
    p_approval_id: "new",
    p_decision: "cancelled",
  });
  expect(form.root.querySelector('[role="status"]')?.textContent).toContain(
    "was not sent for review",
  );
  // Nothing is left to replace, so sending again proposes it as a plan of its own.
  await form.send();
  expect(form.sent[1]?.idempotencyKey).not.toBe(form.sent[0]?.idempotencyKey);
  expect(form.decisions).toHaveLength(2);
  expect(form.root.querySelector("form")).toBeNull();
});

test("a lost answer while replacing is finished by sending again", async () => {
  let lost = true;
  const form = await change(() => {
    const answer = lost ? null : { ok: true };
    lost = false;
    return answer;
  });
  await form.send();
  await form.send();
  expect(form.sent[1]?.idempotencyKey).toBe(form.sent[0]?.idempotencyKey);
  expect(form.decisions).toEqual([closing, closing]);
  expect(form.root.querySelector("form")).toBeNull();
});

test("a replaced plan leads to its newer version; a rejected one can be sent again", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  database({
    plan: { ...plan, request },
    status: "changes_requested",
    decisionNote: `Replaced by ${id}`,
  });
  const replaced = await open();
  expect(replaced.buttons()).toEqual([]);
  expect(replaced.root.querySelector("a")?.getAttribute("href")).toBe(
    `/oauth/review?approval=${id}`,
  );
  database({ plan: { ...plan, request }, status: "rejected" });
  expect((await open()).buttons()).toEqual(["Change and send again"]);
  database({ plan: { ...plan, request }, status: "approved" });
  expect((await open()).buttons()).toEqual(["Save or open the shoot"]);
});

test("a page opened by one account never decides for another that signed in since", async () => {
  const account = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`;
  const stored = (sub: string) =>
    window.localStorage.setItem("ipix-consent-session", account(sub));
  stored("ana");
  const db = database();
  const page = await open(null, signInForThisPage());
  // Another tab signs in as somebody else.
  stored("ben");
  await page.press("Approve and save");
  expect(db.calls("decide_shoot_plan_revision")).toHaveLength(0);
  expect(page.status()).toContain("Another account signed in");
  // The same person signing in again keeps the page usable.
  stored("ana");
  await page.press("Approve and save");
  expect(db.calls("decide_shoot_plan_revision")).toHaveLength(1);
  window.localStorage.clear();
});
