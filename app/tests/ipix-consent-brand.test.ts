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

test("validation focuses the rejected field and clears its message on edit", async () => {
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.resolve(Response.json({}, { status: 422 }));
  }) as unknown as typeof fetch;
  await open("a");
  const name = field("#brand-name");
  const website = field("#brand-website");
  name.value = "   ";
  website.value = "https://host.local";
  await submit();
  expect(document.activeElement === name).toBe(true);
  expect(calls).toBe(0);
  name.value = "Maaji";
  name.dispatchEvent(new Event("input", { bubbles: true }));
  await submit();
  expect(calls).toBe(1);
  expect(document.activeElement === website).toBe(true);
  expect(website.getAttribute("aria-invalid")).toBe("true");
  const status = document.querySelector('[role="status"]')!;
  expect(website.getAttribute("aria-describedby")).toBe(status.id);
  expect(status.textContent).toContain("website");
  website.value = "https://maaji.com.co/";
  website.dispatchEvent(new Event("input", { bubbles: true }));
  expect(website.hasAttribute("aria-invalid")).toBe(false);
  expect(website.hasAttribute("aria-describedby")).toBe(false);
  expect(status.textContent).toBe("");
});

test("registration distinguishes company and origin refusals from permission denial", async () => {
  for (const [code, message] of [
    ["ORGANIZATION_SELECTION_REQUIRED", "single eligible company"],
    ["FORBIDDEN_ORIGIN", "not configured for this address"],
    ["FORBIDDEN", "does not have permission"],
  ]) {
    globalThis.fetch = (() =>
      Promise.resolve(
        Response.json({ code }, { status: 403 }),
      )) as unknown as typeof fetch;
    await open("a");
    field("#brand-name").value = "Maaji";
    field("#brand-website").value = "https://maaji.com.co/";
    await submit();
    expect(document.querySelector('[role="status"]')?.textContent).toContain(
      message,
    );
  }
});

test("conflict preserves the request id and directs users to existing brands", async () => {
  const sent: string[] = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push(String(init.body));
    return Response.json({}, { status: 409 });
  }) as unknown as typeof fetch;
  await open("a");
  field("#brand-name").value = "Maaji";
  field("#brand-website").value = "https://maaji.com.co/";
  await submit();
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "Check existing brands",
  );
  await submit();
  expect(sent).toHaveLength(2);
  expect(sent[0]).toBe(sent[1]);
});
test("a pending actor lookup cannot restore a signed-out form", async () => {
  let token: string | null = "person";
  let finish!: (actor: string) => void;
  const pending = renderBrandForm(
    document.querySelector("main"),
    () => token,
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
    origins,
  );
  token = null;
  document.querySelector("main")!.textContent = "Signed out";
  finish("a");
  await pending;
  expect(document.querySelector("form")).toBeNull();
  expect(document.querySelector("main")?.textContent).toBe("Signed out");
});

test("storage write failure prevents submission and explains recovery", async () => {
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.reject(new Error("unexpected request"));
  }) as unknown as typeof fetch;
  await open("a");
  field("#brand-name").value = "Maaji";
  field("#brand-website").value = "https://maaji.com.co/";
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      setItem: () => {
        throw new Error("Storage unavailable");
      },
    },
  });
  try {
    await submit();
    expect(calls).toBe(0);
    expect(document.querySelector('[role="status"]')?.textContent).toContain(
      "Enable browser session storage",
    );
  } finally {
    if (original) Object.defineProperty(globalThis, "sessionStorage", original);
  }
});

test("expired or renewed session explains how to sign in again without sending", async () => {
  let token: string | null = "person";
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.reject(new Error("unexpected request"));
  }) as unknown as typeof fetch;
  await renderBrandForm(
    document.querySelector("main"),
    () => token,
    async () => "a",
    origins,
  );
  field("#brand-name").value = "Maaji";
  field("#brand-website").value = "https://maaji.com.co/";
  for (const next of [null, "renewed"]) {
    token = next;
    await submit();
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      "Sign in again",
    );
  }
  expect(calls).toBe(0);
});
test("account switch during actor lookup shows sign-in instead of restoring form", async () => {
  let switched = false;
  let finish!: (actor: string) => void;
  const pending = renderBrandForm(
    document.querySelector("main"),
    () => {
      if (switched) throw new Error("OTHER_ACCOUNT");
      return "person";
    },
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
    origins,
  );
  switched = true;
  finish("a");
  await pending;
  expect(document.querySelector("form")).toBeNull();
  expect(document.querySelector("a")?.textContent).toContain("Sign in");
});
