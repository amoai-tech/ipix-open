import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { settleReactWork } from "./settle-react-work";

// The page as OpenBot runs it: it mounts itself and reaches data only through window.openbot.
beforeAll(() => {
  GlobalRegistrator.register();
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
  await import(`../ipix-pages/overview.tsx?${mounts}`);
}

async function until(text: string) {
  await waitFor(() => expect(document.body.textContent).toContain(text));
}

const answering = (answer: { refused: boolean; result: string }) => ({
  list: async () => [{ action: "ipix-brands/show_brand_profile" }],
  call: async () => answer,
});

const brand = (name: string, approved: boolean) => ({
  name,
  brand_url: "https://example.com",
  instagram_handle: null,
  approved_profile_at: approved ? "2026-12-01T00:00:00Z" : null,
});

test("shows the viewer's brands and filters them", async () => {
  await open(
    answering({
      refused: false,
      result: JSON.stringify({
        brands: [brand("Maaji", false), brand("Demo Swim", true)],
      }),
    }),
  );
  await until("Maaji");
  const select = document.querySelector("select") as HTMLSelectElement;
  await act(async () => {
    fireEvent.change(select, { target: { value: "approved" } });
  });
  const rows = [...document.querySelectorAll("tbody tr")].map(
    (row) => row.textContent,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toContain("Demo Swim");
});

test("says why instead of showing numbers when the data cannot be read", async () => {
  await open(
    answering({ refused: false, result: "Unable to read authorized records." }),
  );
  await until("Unable to read authorized records.");
  expect(document.querySelector("table")).toBeNull();
});

test("says what it needs when apps are not allowed", async () => {
  await open(null);
  await until("This page needs your iPix brands app.");
  expect(document.querySelector("table")).toBeNull();
});

test("keeps both brands that share a name apart when the filter changes", async () => {
  // React reports a repeated key on the first draw, so listen before opening the page.
  const errors: unknown[] = [];
  const logError = console.error;
  console.error = (...args) => errors.push(args);
  await open(
    answering({
      refused: false,
      result: JSON.stringify({
        brands: [brand("Twin", true), brand("Twin", false)],
      }),
    }),
  );
  await until("Twin");
  const select = document.querySelector("select") as HTMLSelectElement;
  await act(async () => {
    fireEvent.change(select, { target: { value: "approved" } });
  });
  console.error = logError;
  expect(document.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(JSON.stringify(errors)).not.toContain("same key");
});

test("reads only from the iPix brands app, not another with the same tool name", async () => {
  await open({
    list: async () => [{ action: "other-app/show_brand_profile" }],
    call: async () => ({
      refused: false,
      result: JSON.stringify({ brands: [brand("Impostor", true)] }),
    }),
  });
  await until("This page needs your iPix brands app.");
  expect(document.body.textContent).not.toContain("Impostor");
});
