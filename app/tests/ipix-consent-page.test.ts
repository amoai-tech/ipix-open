import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { refuseStorageWrites } from "./refused-storage";

// The sign-in page itself, in a DOM, with only Supabase's replies faked.
const origin = "https://consent.example.test";
const request = "/oauth/consent?authorization_id=a";
const login = (next: string) =>
  `${origin}/oauth/login?${new URLSearchParams({ next })}`;

const realFetch = globalThis.fetch;
let tokenCalls = 0;
let reply: () => Promise<Response>;
let went: string[] = [];
let pages = 0;

beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());

beforeEach(() => {
  tokenCalls = 0;
  went = [];
  reply = async () => Response.json({ access_token: "token" });
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Loads the page at an address, as a fresh navigation in the same tab does. */
async function open(url: string) {
  (
    window as unknown as { happyDOM: { setURL(url: string): void } }
  ).happyDOM.setURL(url);
  document.body.innerHTML = '<main id="root"></main>';
  Object.assign(window, {
    __IPIX_CONSENT__: {
      url: "https://project.example.test",
      key: "sb_publishable_test",
      allowedRedirectOrigins: [],
    },
  });
  globalThis.fetch = (async () => {
    tokenCalls += 1;
    return reply();
  }) as unknown as typeof fetch;
  spyOn(window.location, "assign").mockImplementation((to) => {
    went.push(String(to));
  });
  await import(`../../services/ipix-consent/browser.ts?page=${pages++}`);
  await settle();
}

const settle = () => new Promise((done) => setTimeout(done, 10));
const button = (text: string) => {
  const found = [...document.querySelectorAll("button")].find(
    (node) => node.textContent === text,
  );
  if (!found) throw new Error(`No button "${text}"`);
  return found;
};
const submitButton = () =>
  document.querySelector<HTMLButtonElement>('button[type="submit"]');
const alertText = () => document.querySelector('[role="alert"]')?.textContent;

/** Presses Google and returns the address Google would send the person back to. */
async function startGoogle(next = request) {
  await open(login(next));
  button("Continue with Google").click();
  await settle();
  const sent = went.pop();
  if (!sent) throw new Error("Google sign-in did not start");
  return new URL(sent).searchParams.get("redirect_to") as string;
}

const storedToken = () => window.localStorage.getItem("ipix-consent-session");
const submitForm = () =>
  document
    .querySelector("form")
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
const refused = async () => Response.json({ msg: "no" }, { status: 401 });

test("iPhone Safari does not zoom in on a field", async () => {
  await open(login(request));
  const style = document.createElement("style");
  style.textContent = await Bun.file(
    `${import.meta.dir}/../../services/ipix-consent/style.css`,
  ).text();
  document.head.append(style);
  const email = document.querySelector('input[type="email"]');
  // It zooms the page into anything smaller.
  expect(
    Number.parseFloat(getComputedStyle(email as Element).fontSize),
  ).toBeGreaterThanOrEqual(16);
  style.remove();
});

describe("consent sign-in page with a password", () => {
  test("stores the session and returns to the request", async () => {
    await open(login(request));
    submitForm();
    await settle();
    expect(storedToken()).toBe("token");
    expect(went).toEqual([request]);
  });

  test("a refused password stores nothing and can be retried", async () => {
    await open(login(request));
    reply = refused;
    submitForm();
    await settle();
    expect(storedToken()).toBeNull();
    expect(went).toEqual([]);
    expect(alertText()).toBe("Sign-in failed. Check your email and password.");
    expect(submitButton()?.disabled).toBe(false);
  });
});

describe("one sign-in for every tab", () => {
  const review = "https://consent.example.test/oauth/review?approval=a1";
  const asked: string[] = [];
  /** A token Supabase would have issued, running out `seconds` from now. */
  const jwt = (seconds: number) =>
    `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds }))}.s`;

  /** A review link opens in a new tab, which starts with no session storage. */
  async function newTab(url: string) {
    window.sessionStorage.clear();
    asked.length = 0;
    reply = async () => Response.json({ msg: "no" }, { status: 500 });
    await open(url);
  }

  test("a sign-in made in one tab is used by the review opened in another", async () => {
    await open(login(request));
    reply = async () => Response.json({ access_token: jwt(3600) });
    submitForm();
    await settle();
    tokenCalls = 0;
    await newTab(review);
    expect(tokenCalls).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain("Your sign-in has ended");
  });

  test("a sign-in that ran out is dropped and asked for again", async () => {
    window.localStorage.setItem("ipix-consent-session", jwt(-60));
    tokenCalls = 0;
    await newTab(review);
    expect(tokenCalls).toBe(0);
    expect(storedToken()).toBeNull();
    expect(document.body.textContent).toContain("Your sign-in has ended");
  });

  test("signing out removes brand fields before remote logout completes", async () => {
    window.localStorage.setItem("ipix-consent-session", jwt(3600));
    reply = async () => Response.json({ id: "actor" });
    await open(`${origin}/oauth/register-brand`);
    expect(document.querySelector("form")).not.toBeNull();
    window.sessionStorage.setItem("draft", "private");
    const reload = spyOn(window.location, "reload").mockImplementation(
      () => {},
    );
    button("Sign out").click();
    expect(document.querySelector("form")).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
    await settle();
    expect(reload).toHaveBeenCalled();
  });

  test("signing out on the review page forgets the sign-in for every tab", async () => {
    window.localStorage.setItem("ipix-consent-session", jwt(3600));
    await newTab(review);
    const reload = spyOn(window.location, "reload").mockImplementation(
      () => {},
    );
    button("Sign out").click();
    await settle();
    expect(storedToken()).toBeNull();
    expect(reload).toHaveBeenCalled();
  });
});

describe("an app's request for access", () => {
  test("asks for a sign-in in its own tab, whatever another tab left behind", async () => {
    window.localStorage.setItem("ipix-consent-session", "somebody-else");
    tokenCalls = 0;
    const replaced: string[] = [];
    const replace = spyOn(window.location, "replace").mockImplementation(
      (to) => {
        replaced.push(String(to));
      },
    );
    await open(`https://consent.example.test${request}`);
    // Supabase ties the request to the first account that opens it.
    expect(tokenCalls).toBe(0);
    expect(replaced[0]).toContain("/oauth/login");
    replace.mockRestore();
  });
});

describe("a plan or review left open", () => {
  test("is taken off the screen once the person signs out in another tab", async () => {
    window.localStorage.setItem("ipix-consent-session", "token");
    reply = async () => Response.json({ ok: false, code: "NOT_FOUND" });
    await open("https://consent.example.test/oauth/review?approval=a1");
    expect(document.body.textContent).toContain("This plan does not exist.");
    window.localStorage.removeItem("ipix-consent-session");
    window.dispatchEvent(new Event("storage"));
    expect(document.body.textContent).not.toContain(
      "This plan does not exist.",
    );
    expect(document.body.textContent).toContain("Your sign-in has ended");
    expect(document.querySelector("a")?.getAttribute("href")).toContain(
      "/oauth/login",
    );
    expect(document.querySelector("button")).toBeNull();
  });
});

describe("consent sign-in page with Google", () => {
  test("a refused code stores nothing and can be retried", async () => {
    const back = await startGoogle();
    reply = refused;
    await open(`${back}&code=c`);
    expect(storedToken()).toBeNull();
    expect(went).toEqual([]);
    expect(alertText()).toBe("Google sign-in failed. Try again.");
    expect(button("Continue with Google").disabled).toBe(false);
    expect(submitButton()?.disabled).toBe(false);
  });

  test("blocked browser storage fails safely", async () => {
    await open(login(request));
    refuseStorageWrites("sessionStorage");
    button("Continue with Google").click();
    await settle();
    expect(went).toEqual([]);
    expect(alertText()).toBe("Google sign-in failed. Try again.");
    expect(button("Continue with Google").disabled).toBe(false);
  });

  test("a return finishes the request that started it, once", async () => {
    const back = await startGoogle();
    await open(`${back}&code=c`);
    expect(storedToken()).toBe("token");
    expect(went).toEqual([request]);
    expect(window.location.search).not.toContain("code=");

    await open(`${back}&code=c`);
    expect(tokenCalls).toBe(1);
    expect(alertText()).toBe("Google sign-in failed. Try again.");
  });

  test("a return naming another request signs nobody in", async () => {
    await startGoogle();
    await open(`${login("/oauth/consent?authorization_id=b")}&code=c`);
    expect(tokenCalls).toBe(0);
    expect(went).toEqual([]);
    expect(storedToken()).toBeNull();
    expect(alertText()).toBe("Google sign-in failed. Try again.");
  });

  test("a stray return leaves the sign-in in progress usable", async () => {
    const back = await startGoogle();
    await open(`${login("/oauth/consent?authorization_id=b")}&code=x`);
    await open(`${back}&code=c`);
    expect(went).toEqual([request]);
  });

  test.each(["&error=access_denied", "#error=access_denied"])(
    "a cancelled return (%s) offers both ways again",
    async (failure) => {
      const back = await startGoogle();
      await open(`${back}${failure}`);
      expect(alertText()).toBe("Google sign-in failed. Try again.");
      expect(button("Continue with Google").disabled).toBe(false);
      expect(submitButton()?.disabled).toBe(false);
    },
  );

  test("only one way of signing in runs at a time", async () => {
    await open(login(request));
    reply = () => new Promise(() => {});
    document
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(button("Continue with Google").disabled).toBe(true);

    await open(login(request));
    const google = button("Continue with Google");
    google.click();
    expect(submitButton()?.disabled).toBe(true);
    expect(google.textContent).toBe("Signing in…");
    expect(submitButton()?.textContent).toBe("Sign in");
  });

  test("neither way can start while a Google return is being finished", async () => {
    const back = await startGoogle();
    reply = () => new Promise(() => {});
    await open(`${back}&code=c`);
    expect(submitButton()?.disabled).toBe(true);
    expect(button("Signing in…").disabled).toBe(true);
  });

  test("coming back with the Back button offers Google again", async () => {
    await startGoogle();
    window.dispatchEvent(
      Object.assign(new Event("pageshow"), { persisted: true }),
    );
    expect(button("Continue with Google").disabled).toBe(false);
    expect(submitButton()?.disabled).toBe(false);
  });
});

test("brand registration route renders using the shared sign-in", async () => {
  window.localStorage.setItem("ipix-consent-session", "token");
  reply = async () => Response.json({ id: "brand-owner" });
  await open(`${origin}/oauth/register-brand`);
  expect(document.querySelector("#brand-name")).not.toBeNull();
  expect(document.querySelector("#brand-website")).not.toBeNull();
  expect(tokenCalls).toBe(1);
});
