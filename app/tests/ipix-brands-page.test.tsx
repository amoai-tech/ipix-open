import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { settleReactWork } from "./settle-react-work";

// The page as OpenBot runs it: it mounts itself and reaches data only through window.openbot.
// Imported once there is a document: React decides as it loads whether typing raises onChange.
// "pure" adds no hooks of its own, which could not be added from inside beforeAll.
let act: typeof import("@testing-library/react").act;
let fireEvent: typeof import("@testing-library/react").fireEvent;
let waitFor: typeof import("@testing-library/react").waitFor;
beforeAll(async () => {
  GlobalRegistrator.register();
  ({ act, fireEvent, waitFor } = await import("@testing-library/react/pure"));
  // The page renders itself, outside act(), as it does in OpenBot.
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = false;
});
afterAll(async () => {
  await settleReactWork();
  GlobalRegistrator.unregister();
});
afterEach(() => {
  document.body.innerHTML = "";
});

let mounts = 0;
async function open(apps: unknown) {
  (window as { openbot?: unknown }).openbot = { use: async () => apps };
  // A query string makes each test load a fresh copy of the page. Loaded by path, like the other iPix tests.
  mounts += 1;
  await import(`../ipix-pages/brands.tsx?${mounts}`);
}

async function until(text: string) {
  await waitFor(() => expect(document.body.textContent).toContain(text));
}

const answering = (answer: { refused: boolean; result: string }) => ({
  list: async () => [{ action: "ipix-brands/show_brand_profile" }],
  call: async () => answer,
});

// The fields show_brand_profile selects, as supabase/functions/mcp/tool.ts returns them.
const brand = (name: string, intake_status: string, version?: number) => ({
  name,
  brand_url: "https://example.com",
  instagram_handle: null,
  intake_status,
  approved_profile_at: version ? "2026-12-01T00:00:00Z" : null,
  approved_profile_version: version ?? null,
});
const returning = (brands: unknown[], note?: string) =>
  answering({ refused: false, result: JSON.stringify({ brands, note }) });

const rows = () =>
  [...document.querySelectorAll("tbody tr")].map((row) => row.textContent);
async function change(selector: string, value: string) {
  const field = document.querySelector(selector) as HTMLInputElement;
  await act(async () => {
    fireEvent.change(field, { target: { value } });
  });
}
async function press(name: string) {
  const button = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === name,
  ) as HTMLButtonElement;
  await act(async () => {
    fireEvent.click(button);
  });
}

test("lists brands, searches them and filters by status", async () => {
  await open(
    returning([
      brand("Demo Swim", "ready", 2),
      brand("Maaji", "draft_ready"),
      brand("Maaji Kids", "failed"),
    ]),
  );
  await until("Maaji Kids");
  await change("input", "maaji");
  expect(rows()).toHaveLength(2);
  await change("select", "failed");
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toContain("Maaji Kids");
  await change("select", "ready");
  await until("No brands match.");
  await press("Clear");
  expect(rows()).toHaveLength(3);
});

test("shows one brand's profile and comes back to the list", async () => {
  // Two brands with one name: the one pressed is the one shown.
  await open(
    returning([brand("Twin", "brand_created"), brand("Twin", "ready", 3)]),
  );
  await until("Twin");
  const second = document.querySelectorAll("tbody button")[1] as HTMLElement;
  await act(async () => {
    fireEvent.click(second);
  });
  expect(document.querySelector("table")).toBeNull();
  expect(document.querySelector("dl")?.textContent).toContain("Version 3");
  expect(document.querySelector("dl")?.textContent).toContain(
    "InstagramNot set",
  );
  await press("Back to all brands");
  expect(rows()).toHaveLength(2);
});

test("says when the company has no brands", async () => {
  await open(returning([], "Your company has no brands yet."));
  await until("Your company has no brands yet.");
  expect(rows()).toHaveLength(0);
});

test("says why when the tool cannot read, and reads again on retry", async () => {
  let calls = 0;
  await open({
    list: async () => [{ action: "ipix-brands/show_brand_profile" }],
    call: async () => {
      calls += 1;
      return {
        refused: false,
        result:
          calls === 1
            ? "Current organization membership required."
            : JSON.stringify({ brands: [brand("Maaji", "ready", 1)] }),
      };
    },
  });
  await until("Current organization membership required.");
  expect(document.querySelector("table")).toBeNull();
  await press("Try again");
  await until("Maaji");
});

test("reads only from the iPix brands app", async () => {
  await open({
    list: async () => [{ action: "other-app/show_brand_profile" }],
    call: async () => ({
      refused: false,
      result: JSON.stringify({ brands: [brand("Impostor", "ready", 1)] }),
    }),
  });
  await until("This page needs your iPix brands app.");
  expect(document.body.textContent).not.toContain("Impostor");
});
