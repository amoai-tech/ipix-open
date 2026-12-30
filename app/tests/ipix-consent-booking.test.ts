import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

// Loaded by path, like the plan review tests: this folder's type check does not cover the service.
const load = (path: string) => import(`../../services/ipix-consent/${path}`);
const { renderBookingForm, renderBookingReview } = await load("booking.ts");
const { renderStudios } = await load("studios.ts");

// The booking pages in a DOM, with only the database's replies faked. The local Supabase smoke
// proves the same calls against the real functions.
const realFetch = globalThis.fetch;
beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());
afterEach(() => {
  globalThis.fetch = realFetch;
  window.sessionStorage.clear();
});

const config = {
  url: "https://project.example.test",
  key: "sb_publishable_test",
};
const signedIn = () => "person";
const settle = () => new Promise((done) => setTimeout(done, 10));
const studio = {
  resourceId: "s1",
  revision: 4,
  name: "North",
  timeZone: "America/New_York",
  hours: [{ weekday: 5, opens: "09:00", closes: "24:00" }],
  hoursValidUntil: "2099-01-01T00:00:00Z",
  blocked: [],
  booked: [],
};

/** Answers each database function by name; null loses the answer after the call arrived. */
function database(answers: Record<string, unknown>) {
  const calls: [string, Record<string, unknown>][] = [];
  answers = { list_pending_booking_requests: { requests: [] }, ...answers };
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const name = new URL(url).pathname.split("/").pop() as string;
    const data = JSON.parse(String(init.body));
    calls.push([name, data]);
    const answer = answers[name];
    const reply = typeof answer === "function" ? answer(data) : answer;
    if (!reply) throw new TypeError("connection lost");
    return Response.json({ ok: true, ...reply });
  }) as unknown as typeof fetch;
  return (name: string) =>
    calls.filter(([called]) => called === name).map(([, data]) => data);
}

function mount() {
  const root = document.createElement("main");
  document.body.replaceChildren(root);
  return {
    root,
    status: () => root.querySelector('[role="status"]')?.textContent,
    buttons: () =>
      [...root.querySelectorAll("button")].map((node) => node.textContent),
    press: async (label: string) => {
      const found = [...root.querySelectorAll("button")].find(
        (node) => node.textContent === label,
      );
      if (!found) throw new Error(`No button "${label}"`);
      found.click();
      await settle();
    },
    submit: async () => {
      root
        .querySelector("form")
        ?.dispatchEvent(new Event("submit", { cancelable: true }));
      await settle();
    },
  };
}

const link = new URLSearchParams({
  studio: "s1",
  date: "2027-03-05",
  start: "10:00",
  end: "24:00",
  price: "450.10",
  currency: "USD",
  priceUntil: "2027-03-01",
});
const found = ({ p_date, p_starts, p_ends }: Record<string, unknown>) => ({
  spaces: [
    {
      ...studio,
      startsAt: `${p_date} ${p_starts} NY`,
      endsAt: `${p_date} ${p_ends} NY`,
      free: true,
    },
  ],
});

async function form(hash: string, visited: string[] = []) {
  const page = mount();
  await renderBookingForm(page.root, config, signedIn, {
    sessionStorage: window.sessionStorage,
    history: window.history,
    location: {
      hash,
      pathname: "/oauth/booking",
      assign: (path: string) => visited.push(path),
    },
  });
  return page;
}

test("a link from chat fills the form; the person's send keeps one key until it is answered", async () => {
  let lost = true;
  const calls = database({
    list_booking_spaces: { spaces: [studio] },
    find_booking_spaces: found,
    submit_booking_request: () => {
      if (!lost) return { requestId: "r1" };
      lost = false;
      return null;
    },
  });
  const visited: string[] = [];
  const page = await form(`#${link}`, visited);
  expect(page.status()).toContain("Check every field");
  expect(calls("submit_booking_request")).toEqual([]);

  await page.submit();
  expect(page.status()).toContain("did not answer");
  // Reloaded without the link: the tab still has the request and its key.
  const again = await form("", visited);
  await again.submit();
  const [first, second] = calls("submit_booking_request");
  expect(first).toEqual({
    p_resource_id: "s1",
    p_starts_at: "2027-03-05 10:00 NY",
    p_ends_at: "2027-03-05 24:00 NY",
    p_price_minor: 45010,
    p_currency: "USD",
    p_price_expires_at: "2027-03-01 24:00 NY",
    p_idempotency_key: expect.any(String),
  });
  expect(second).toEqual(first as Record<string, unknown>);
  expect(visited).toEqual(["/oauth/booking/review?request=r1"]);
  expect(window.sessionStorage.length).toBe(0);
});

test("a time that is taken is not sent at all", async () => {
  const calls = database({
    list_booking_spaces: { spaces: [studio] },
    find_booking_spaces: (data: Record<string, unknown>) => ({
      spaces: found(data).spaces.map((each) => ({ ...each, free: false })),
    }),
  });
  const page = await form(`#${link}`);
  await page.submit();
  expect(page.status()).toContain("not free");
  expect(calls("submit_booking_request")).toEqual([]);
});

test("a refused request says why and keeps what was typed", async () => {
  database({
    list_booking_spaces: { spaces: [studio] },
    find_booking_spaces: found,
    submit_booking_request: { ok: false, code: "UNAVAILABLE" },
  });
  const page = await form(`#${link}`);
  await page.submit();
  expect(page.status()).toContain("not free");
  expect(page.root.querySelector<HTMLInputElement>("#start")?.value).toBe(
    "10:00",
  );
});

function stored(status = "pending") {
  const row = {
    requestId: "r1",
    revision: 2,
    proposalHash: "exact",
    status,
    holdUntil: "2027-03-01T00:00:00Z",
    resourceName: "North",
    timeZone: "America/New_York",
    startsAt: "2027-03-05T15:00:00Z",
    endsAt: "2027-03-05T21:00:00Z",
    priceMinor: 45010,
    currency: "USD",
    priceExpiresAt: "2027-03-02T05:00:00Z",
  };
  return row;
}
async function review() {
  const page = mount();
  await renderBookingReview(page.root, config, signedIn, {
    pathname: "/oauth/booking/review",
    search: "?request=r1",
  });
  return page;
}

test("approving sends the exact stored request, also when the answer is lost", async () => {
  const row = stored();
  const calls = database({
    get_booking_request: () => row,
    decide_booking_request: () => {
      row.status = "held";
      return null;
    },
    record_booking_response: () => {
      row.status = "confirmed";
      return {};
    },
  });
  const page = await review();
  // The studio's own clock, wherever the person is.
  expect(page.root.textContent).toContain("10:00");
  expect(page.root.textContent).toContain("$450.10");
  await page.press("Approve and hold");
  expect(calls("decide_booking_request")).toEqual([
    {
      p_request_id: "r1",
      p_revision: 2,
      p_proposal_hash: "exact",
      p_decision: "approved",
      p_idempotency_key: "r1:2:approved",
    },
  ]);
  expect(page.buttons()).toContain("Studio accepted");
  expect(page.status()).toContain("Held until");

  // The studio's answer needs where it came from.
  await page.press("Studio accepted");
  expect(calls("record_booking_response")).toEqual([]);
  const proof = page.root.querySelector("#evidence") as HTMLInputElement;
  proof.value = "Email from Ana";
  await page.press("Studio accepted");
  expect(calls("record_booking_response")[0]).toMatchObject({
    p_revision: 2,
    p_response: "accepted",
    p_evidence_ref: "Email from Ana",
  });
  expect(page.buttons()).toEqual(["Cancel this booking"]);
});

test("a decided or expired request offers nothing to press", async () => {
  for (const status of ["rejected", "released", "expired"]) {
    database({ get_booking_request: stored(status) });
    expect((await review()).buttons()).toEqual([]);
  }
});

test("a failed answer keeps the evidence, and a colleague's decision is shown", async () => {
  const row = stored("held");
  database({ get_booking_request: () => row, record_booking_response: null });
  const page = await review();
  const proof = () => page.root.querySelector("#evidence") as HTMLInputElement;
  proof().value = "Email from Ana";
  await page.press("Studio accepted");
  expect(page.status()).toContain("did not answer");
  expect(proof().value).toBe("Email from Ana");
  database({
    get_booking_request: () => row,
    record_booking_response: () => {
      row.status = "confirmed";
      return { ok: false, code: "IDEMPOTENCY_CONFLICT" };
    },
  });
  await page.press("Studio accepted");
  expect(page.status()).toContain("already been recorded. Confirmed.");
});

test("saving a studio names the version it was edited from and keeps a refused form", async () => {
  let answer: object | null = { ok: false, code: "NAME_TAKEN" };
  let revision = 4;
  const calls = database({
    list_booking_spaces: () => ({ spaces: [{ ...studio, revision }] }),
    save_booking_space: () => answer,
  });
  const page = mount();
  await renderStudios(page.root, config, signedIn);
  const name = page.root.querySelector("form input") as HTMLInputElement;
  name.value = "North 2";
  await page.submit();
  expect(calls("save_booking_space")).toEqual([
    {
      p_name: "North 2",
      p_time_zone: "America/New_York",
      p_hours: studio.hours,
      p_resource_id: "s1",
      p_expected_revision: 4,
    },
  ]);
  expect(page.status()).toContain("already has a studio with that name");
  expect(name.isConnected && name.value).toBe("North 2");
  // Saved, but the answer was lost: the next save starts from the version stored now.
  answer = null;
  revision = 5;
  await page.submit();
  expect(page.status()).toContain("what is stored now");
  answer = { outsideHours: ["r1"] };
  await page.submit();
  expect(calls("save_booking_space")[2]?.p_expected_revision).toBe(5);
  expect(page.status()).toContain("1 existing booking is now outside");
});

test("the year asked for never passes the limit when the clock ticks meanwhile", async () => {
  const calls = database({ list_booking_spaces: { spaces: [studio] } });
  const clock = Date.now;
  let ticks = 0;
  Date.now = () => clock() + ++ticks * 1000;
  try {
    await renderStudios(mount().root, config, signedIn);
  } finally {
    Date.now = clock;
  }
  const [asked] = calls("list_booking_spaces") as {
    p_from: string;
    p_to: string;
  }[];
  expect(Date.parse(asked.p_to) - Date.parse(asked.p_from)).toBe(366 * 864e5);
});

test("another form's unsaved typing is not thrown away unasked", async () => {
  const calls = database({
    list_booking_spaces: { spaces: [studio] },
    find_booking_spaces: found,
    block_booking_space: {},
  });
  const page = mount();
  await renderStudios(page.root, config, signedIn);
  const [hours, closing] = page.root.querySelectorAll("form");
  const name = hours?.querySelector("input") as HTMLInputElement;
  name.value = "North 2";
  name.dispatchEvent(new Event("input", { bubbles: true }));
  const real = window.confirm;
  let word = false;
  const asked: unknown[] = [];
  window.confirm = (question) => {
    asked.push(question);
    return word;
  };
  const close = async () => {
    closing?.dispatchEvent(new Event("submit", { cancelable: true }));
    await settle();
  };
  try {
    await close();
    expect(calls("block_booking_space")).toHaveLength(0);
    expect(name.isConnected && name.value).toBe("North 2");
    word = true;
    await close();
    expect(calls("block_booking_space")).toHaveLength(1);
    expect(asked).toHaveLength(2);
  } finally {
    window.confirm = real;
  }
});

test("requests waiting for approval can be found without their link", async () => {
  database({
    list_booking_spaces: { spaces: [studio] },
    list_pending_booking_requests: {
      requests: [{ ...stored(), requestId: "r9" }],
    },
  });
  const page = await form("");
  expect(page.root.querySelector("li a")?.getAttribute("href")).toBe(
    "/oauth/booking/review?request=r9",
  );
});

test("hours that run out within a month ask to be saved again", async () => {
  const hoursValidUntil = new Date(Date.now() + 20 * 864e5).toISOString();
  database({
    list_booking_spaces: { spaces: [{ ...studio, hoursValidUntil }] },
  });
  const page = mount();
  await renderStudios(page.root, config, signedIn);
  expect(page.root.textContent).toContain("run out soon");
});

test("hours that ran out are said so", async () => {
  database({
    list_booking_spaces: {
      spaces: [
        { ...studio, hours: [], hoursValidUntil: "2020-01-01T00:00:00Z" },
      ],
    },
  });
  const page = mount();
  await renderStudios(page.root, config, signedIn);
  expect(page.root.textContent).toContain("opening hours ran out");
});
