import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const load = (path: string) => import(`../../${path}`);
const { renderBrandForm, registrationReturn } = await load(
  "services/ipix-consent/brand-form.ts",
);
const realFetch = globalThis.fetch;
beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());
beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = "<main></main>";
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
const origins = ["https://ipix.example.test"];
const open = (actor: string, token: string | null = "person") =>
  renderBrandForm(
    document.querySelector("main"),
    () => token,
    async () => actor,
    origins,
  );
const field = (id: string) => document.querySelector<HTMLInputElement>(id)!;
const submit = async () => {
  document
    .querySelector("form")!
    .dispatchEvent(new Event("submit", { cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 10));
};
test("only configured root return addresses are accepted", () => {
  expect(registrationReturn(origins[0], origins)).toBe(`${origins[0]}/`);
  for (const value of [
    "https://evil.example",
    "https://ipix.example.test@evil.example",
    `${origins[0]}/redirect`,
    `${origins[0]}/?next=evil`,
  ])
    expect(registrationReturn(value, origins)).toBeNull();
});
test("unsigned visitor must sign in", async () => {
  await open("a", null);
  expect(document.querySelector("form")).toBeNull();
  expect(document.querySelector("a")?.getAttribute("href")).toContain(
    "/oauth/login?",
  );
});
test("failed submission restores only the same account and retries the same id", async () => {
  const sent: string[] = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push(String(init.body));
    return Response.json({}, { status: 503 });
  }) as unknown as typeof fetch;
  await open("a");
  field("#brand-name").value = "Maaji";
  field("#brand-website").value = "https://maaji.com.co/";
  await submit();
  await open("b");
  expect(field("#brand-name").value).toBe("");
  await open("a");
  expect(field("#brand-name").value).toBe("Maaji");
  await submit();
  expect(sent).toHaveLength(2);
  expect(sent[0]).toBe(sent[1]);
});

test("unfinished fields survive refresh without sending a request", async () => {
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.reject(new Error("unexpected request"));
  }) as unknown as typeof fetch;
  await open("a");
  field("#brand-name").value = "Maaji";
  field("#brand-name").dispatchEvent(new Event("input", { bubbles: true }));
  await open("a");
  expect(field("#brand-name").value).toBe("Maaji");
  expect(calls).toBe(0);
});

test("corrupt draft can be replaced and successful registration disables submission", async () => {
  sessionStorage.setItem("ipix-brand-registration:a", "{broken");
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    return Response.json({ id: JSON.parse(String(init.body)).id });
  }) as unknown as typeof fetch;
  await open("a");
  field("#brand-name").value = "Maaji";
  field("#brand-website").value = "https://maaji.com.co/";
  await submit();
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "Brand registered",
  );
  expect(field("#brand-name").disabled).toBe(true);
  expect(
    document.querySelector<HTMLButtonElement>('button[type="submit"]')
      ?.disabled,
  ).toBe(true);
});

test("edit and revert after uncertain registration preserves the submitted id across refresh", async () => {
  const sent: string[] = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push(String(init.body));
    return Response.json({}, { status: 503 });
  }) as unknown as typeof fetch;
  await open("a");
  field("#brand-name").value = "Maaji";
  field("#brand-website").value = "https://maaji.com.co/";
  await submit();
  field("#brand-name").value = "Maaji edited";
  field("#brand-name").dispatchEvent(new Event("input", { bubbles: true }));
  await open("a");
  field("#brand-name").value = "Maaji";
  field("#brand-name").dispatchEvent(new Event("input", { bubbles: true }));
  await submit();
  expect(sent).toHaveLength(2);
  expect(sent[0]).toBe(sent[1]);
});
