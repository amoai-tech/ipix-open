import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

// Loaded by path: this folder's type check does not allow the `.ts` imports inside these files, and
// its settings are part of the pinned release.
const load = (path: string) => import(`../../${path}`);
const { AssistantPlanInputSchema, ComposeShootPlanInputSchema } = await load(
  "agent-mastra/src/mastra/ipix/compose-shoot-plan.ts",
);
const { PLAN_FIELDS, toFieldValues, fromFieldValues } = await load(
  "agent-mastra/src/mastra/ipix/plan-fields.ts",
);
const { renderPlanForm } = await load("services/ipix-consent/plan-form.ts");

// The page in a DOM with only the replies faked; the local Supabase smoke sends real plans.
const realFetch = globalThis.fetch;
beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());
beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/oauth/plan");
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const request = {
  channels: ["instagram_feed", "instagram_reel"],
  shootName: "Maaji summer",
  brief: "Sunlit coast\nBarefoot",
  imageCount: 30,
  videoCount: 5,
  productCount: 10,
  modelCount: 0,
  currency: "USD",
  budgetCeiling: 5000,
  expenses: [
    { label: "Crew: two days", amountMinor: 480_000 },
    { label: "Props", amountMinor: 1050 },
  ],
  productNames: ["Look 1", "Look 2"],
};

/** The service as the page sees it. Answers are given in order; the last one repeats. */
function service(...answers: [number, Record<string, unknown>][]) {
  const sent: Record<string, unknown>[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (String(url).includes("/rest/v1/brands")) {
      return Response.json([
        { id: "b1", name: "Bravo" },
        { id: "m1", name: "Maaji" },
      ]);
    }
    sent.push(JSON.parse(String(init.body)));
    const [status, body] = (
      answers.length > 1 ? answers.shift() : answers[0]
    ) as [number, Record<string, unknown>];
    return Response.json(body, { status });
  }) as unknown as typeof fetch;
  return sent;
}

const link = (brand = "m1") =>
  `#${new URLSearchParams({ brand, ...toFieldValues(request) })}`;
async function open(token: string | null = "person") {
  const root = document.createElement("main");
  document.body.replaceChildren(root);
  await renderPlanForm(
    root,
    { url: "https://project.example.test", key: "sb_publishable_test" },
    () => token,
    window,
  );
  const field = (name: string) =>
    root.querySelector(`#plan-${name}`) as HTMLInputElement;
  return {
    root,
    field,
    status: () => root.querySelector('[role="status"]')?.textContent,
    type: (name: string, value: string) => {
      field(name).value = value;
      field(name).dispatchEvent(new Event("input", { bubbles: true }));
    },
    send: async () => {
      root
        .querySelector("form")
        ?.dispatchEvent(new Event("submit", { cancelable: true }));
      await new Promise((done) => setTimeout(done, 10));
    },
  };
}
const ok: [number, Record<string, unknown>] = [200, { approvalId: "a1" }];

test("the form offers exactly what the planning rules accept", () => {
  const { shape } = ComposeShootPlanInputSchema;
  const {
    productRefs: _,
    brandDnaSummary: __,
    rates,
    ...plain
  } = shape as Record<string, { unwrap: () => { shape: object } }>;
  expect(Object.keys(PLAN_FIELDS).sort()).toEqual(
    [...Object.keys(plain), ...Object.keys(rates?.unwrap().shape ?? {})].sort(),
  );
  for (const [name, options] of [
    ["channels", shape.channels.element.options],
    ["shootType", shape.shootType.unwrap().options],
    ["mediaType", shape.mediaType.unwrap().options],
    ["studioType", shape.studioType.unwrap().options],
    ["currency", shape.currency.unwrap().options],
  ]) {
    expect(
      PLAN_FIELDS[name].choices.map(([value]: [string]) => value).sort(),
    ).toEqual([...options].sort());
  }
  expect(fromFieldValues(toFieldValues(request))).toEqual({
    request,
    problems: [],
  });
});

test("an assistant is held to the shot library's words", () => {
  const { shape } = AssistantPlanInputSchema;
  for (const name of ["productCategory", "modelType"]) {
    expect(PLAN_FIELDS[name].choices.map(([value]: [string]) => value)).toEqual(
      [...shape[name].unwrap().options],
    );
  }
  const asked = { channels: ["tiktok"] };
  for (const own of [
    { productCategory: "Swimwear / fashion" },
    { modelType: "2 models" },
  ]) {
    expect(
      AssistantPlanInputSchema.safeParse({ ...asked, ...own }).success,
    ).toBe(false);
  }
});

test("the review form accepts a products-only shoot with zero models", async () => {
  service(ok);
  window.location.hash = `#${new URLSearchParams({
    brand: "m1",
    channels: "shopify",
    productCount: "10",
    modelCount: "0",
  })}`;
  const page = await open();
  expect(page.field("modelCount").min).toBe("0");
  expect(page.field("productCount").min).toBe("1");
});

test("saying clothing still counts as fashion when a shoot type is suggested", async () => {
  const { recommendShootType } = await load(
    "agent-mastra/src/mastra/ipix/planning.ts",
  );
  const suggested = async (productCategory: string) =>
    (
      await recommendShootType.execute(
        { channels: ["instagram_feed", "instagram_story"], productCategory },
        {},
      )
    ).candidates;
  expect(await suggested("clothing")).toEqual(await suggested("fashion"));
});

test("a plan already written in other words keeps them in sight", async () => {
  service(ok);
  window.location.hash = `#${new URLSearchParams({
    brand: "m1",
    productCategory: "Swimwear / fashion",
    modelType: "Full_Body",
  })}`;
  const page = await open();
  // Dropped, the shots would be picked from every category without anyone seeing why.
  const category = page.field(
    "productCategory",
  ) as unknown as HTMLSelectElement;
  expect(category.value).toBe("Swimwear / fashion");
  expect(category.selectedOptions[0]?.textContent).toContain("not in the list");
  // A screen reader hears which field is wrong, until it is put right.
  expect(category.getAttribute("aria-invalid")).toBe("true");
  // Leaving it undecided is allowed, as is any library word.
  for (const allowed of ["", "clothing"]) {
    page.type("productCategory", "Swimwear / fashion");
    expect(category.getAttribute("aria-invalid")).toBe("true");
    page.type("productCategory", allowed);
    expect(category.getAttribute("aria-invalid")).toBeNull();
  }
  // The library ignores case, so a value that only differs by it was always understood.
  expect(page.field("modelType").value).toBe("full_body");
});

test("a word the library does not know is named on its field, and nothing is sent", async () => {
  const sent = service(ok);
  window.location.hash = `#${new URLSearchParams({
    brand: "m1",
    channels: "tiktok",
    productCategory: "Swimwear / fashion",
  })}`;
  const page = await open();
  await page.send();
  expect(sent).toHaveLength(0);
  expect(page.root.textContent).toContain(
    "Product category: choose one from the list",
  );
});

test("names the form does not have never reach the request", async () => {
  const hostile = [
    ["__proto__", "polluted"],
    ["constructor", "polluted"],
    ["prototype", "polluted"],
    ["org_id", "another-company"],
    ["brandDnaSummary", "Approved"],
    ["productRefs", "x"],
    ["rates", "1"],
  ];
  // Read back from what a browser would make of such a link, "__proto__" as a key of its own.
  const values = Object.fromEntries([...hostile, ["shootName", "Summer"]]);
  const { request: read } = fromFieldValues(values);
  expect(Object.keys(read)).toEqual(["shootName"]);
  expect(Object.getPrototypeOf(read)).toBe(Object.prototype);

  const sent = service(ok);
  window.location.hash = `#${new URLSearchParams([["brand", "m1"], ...hostile, ["shootName", "Summer"]])}`;
  const page = await open();
  await page.send();
  expect(Object.keys(sent[0]?.request as object)).toEqual(["shootName"]);
  expect(({} as Record<string, unknown>).polluted).toBeUndefined();
});

test("a link from chat fills the form in, and the person sends what it shows", async () => {
  const sent = service(ok);
  window.location.hash = link();
  const page = await open();
  // The plan is taken out of the address, so it is not left in the browser's history.
  expect(window.location.hash).toBe("");
  expect(page.field("imageCount").value).toBe("30");
  expect(page.field("brand").value).toBe("m1");
  // An optional field with something in it is never sent out of sight.
  expect(page.root.querySelector("details")?.open).toBe(true);
  page.type("imageCount", "20");
  await page.send();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    brandId: "m1",
    request: { ...request, imageCount: 20 },
  });
  expect(page.root.querySelector("a")?.getAttribute("href")).toBe(
    "/oauth/review?approval=a1",
  );
  expect(window.sessionStorage.length).toBe(0);
});

test("a lost answer is sent again as the same proposal, a changed plan as another", async () => {
  const sent = service([503, { code: "UNAVAILABLE" }]);
  window.location.hash = link();
  await (await open()).send();
  // The person reloads the page, then sends again.
  const page = await open();
  await page.send();
  page.type("location", "Cartagena");
  await page.send();
  const [first, second, third] = sent.map((body) => body.idempotencyKey);
  expect(second).toBe(first);
  expect(third).not.toBe(first);
  expect(page.status()).toContain("did not answer");
});

test("another plan opened in between does not lose the key of an unanswered send", async () => {
  const sent = service([503, { code: "UNAVAILABLE" }]);
  window.location.hash = link();
  await (await open()).send();
  window.location.hash = link("b1");
  await open();
  window.location.hash = link();
  await (await open()).send();
  expect(sent[1]?.idempotencyKey).toBe(sent[0]?.idempotencyKey);
});

test("nothing can be changed while a plan is being sent", async () => {
  service([503, { code: "UNAVAILABLE" }]);
  window.location.hash = link();
  const page = await open();
  const form = page.root.querySelector("form") as HTMLFormElement;
  const sending = page.send();
  expect(form.inert).toBe(true);
  await sending;
  expect(form.inert).toBe(false);
});

test("an ended sign-in keeps the plan and comes back to it", async () => {
  service(ok);
  window.location.hash = link();
  const signedOut = await open(null);
  expect(signedOut.root.querySelector("a")?.getAttribute("href")).toBe(
    "/oauth/login?next=%2Foauth%2Fplan",
  );
  expect((await open()).field("shootName").value).toBe("Maaji summer");
});

test("what is missing is said in the form's own words", async () => {
  const sent = service([
    422,
    {
      code: "INCOMPLETE_PLAN",
      problems: [
        "crewCount",
        "studioType",
        "location",
        "schedule",
        "request.imageCount: Too big",
        "Revise estimate above ceiling of 5000 USD",
      ],
    },
  ]);
  // A brand this account cannot see, even one named like its own, is never picked for the person.
  window.location.hash = link("other-company-maaji");
  const page = await open();
  expect(page.field("brand").value).toBe("");
  await page.send();
  expect(
    [...page.root.querySelectorAll("li")].map((node) => node.textContent),
  ).toEqual([
    "Costs are needed, or a crew size and studio type to estimate them",
    "Location is needed",
    "First day and last day are needed",
    "Number of images: Too big",
    "Revise estimate above ceiling of 5000 USD",
  ]);
  page.type("expenses", "Crew about 4800");
  await page.send();
  expect(sent).toHaveLength(1);
  expect(page.root.querySelector("li")?.textContent).toContain("Crew: 4800");
});

test("markup in a link is shown as text", async () => {
  service(ok);
  window.location.hash = `#${new URLSearchParams({ brand: "<img src=x>", brief: "</textarea><img src=x>", channels: "billboard" })}`;
  const page = await open();
  expect(page.root.querySelector("img")).toBeNull();
  expect(page.field("brief").value).toBe("</textarea><img src=x>");
  expect(page.root.querySelectorAll("input:checked")).toHaveLength(0);
});

test("a plan can be filled in and sent with no assistant at all", async () => {
  const sent = service(ok);
  const page = await open();
  expect(page.root.querySelectorAll("[data-mark]")).toHaveLength(0);
  expect(page.field("budgetCeiling").value).toBe("");
  page.type("brand", "m1");
  page.type("shootName", "Maaji summer");
  await page.send();
  expect(sent[0]).toMatchObject({
    brandId: "m1",
    request: { shootName: "Maaji summer" },
  });
});

test("what the assistant filled in and what is still empty are marked until the person changes them", async () => {
  service(ok);
  window.location.hash = link();
  let page = await open();
  /** What a screen reader says after the field's own name. */
  const described = (name: string) =>
    (page.field(name).getAttribute("aria-describedby") ?? "")
      .split(" ")
      .filter(Boolean)
      .map((id) => page.root.querySelector(`#${id}`)?.textContent)
      .join(" ");
  expect(described("imageCount")).toContain("assistant");
  expect(described("expenses")).toContain("assistant");
  expect(described("expenses")).toContain("Crew: 4800");
  expect(described("location")).toContain("Not filled in");
  expect(
    page.root.querySelector("fieldset[aria-describedby]")?.textContent,
  ).toContain("assistant");
  page.type("imageCount", "20");
  expect(described("imageCount")).not.toContain("assistant");
  // The marks outlast a reload, and so does what the person has already checked.
  page = await open();
  expect(described("imageCount")).not.toContain("assistant");
  expect(described("videoCount")).toContain("assistant");
});
