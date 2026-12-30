import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Preview } from "../ipix-preview/preview";

beforeAll(() => GlobalRegistrator.register({ url: "http://localhost:3202" }));
afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());
test("six-screen preview preserves draft on Back and never calls fetch", async () => {
  const original = globalThis.fetch;
  const calls: unknown[] = [];
  globalThis.fetch = ((...args: unknown[]) => {
    calls.push(args);
    return Promise.reject(new Error("Unexpected request"));
  }) as typeof fetch;
  try {
    const v = render(<Preview />);
    const user = userEvent.setup({ document: v.container.ownerDocument });
    const click = (name: string) => user.click(v.getByRole("button", { name }));
    await click("Get started");
    await fillBrand(v, user);
    await click("Continue");
    await user.click(v.getByRole("checkbox", { name: "Shopify" }));
    await user.type(
      v.getByRole("textbox", { name: "Optional public handle or URL" }),
      "@demostore",
    );
    expect(v.getByText("Unverified hint only.")).toBeTruthy();
    await click("Back");
    expect(
      (v.getByRole("textbox", { name: "Brand name" }) as HTMLInputElement)
        .value,
    ).toBe("Demo Atelier");
    await click("Continue");
    expect(
      (v.getByRole("checkbox", { name: "Shopify" }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    await click("Continue");
    await user.click(v.getByRole("radio", { name: "Launch a collection" }));
    await click("Continue");
    expect(
      v.getByRole("heading", { name: "Building your Brand DNA" }),
    ).toBeTruthy();
    await click("Continue");
    expect(
      v.getByRole("heading", { name: "Review your Brand DNA" }),
    ).toBeTruthy();
    expectReviewDetails(v);
    await click("Simulate approval");
    expect(
      v.getByRole("button", { name: "Preview approval recorded locally" }),
    ).toBeTruthy();
    expect(calls).toEqual([]);
  } finally {
    globalThis.fetch = original;
  }
});

async function fillBrand(
  v: ReturnType<typeof render>,
  user: ReturnType<typeof userEvent.setup>,
) {
  await user.type(
    v.getByRole("textbox", { name: "Brand name" }),
    "Demo Atelier",
  );
  await user.type(
    v.getByRole("textbox", { name: /Website/ }),
    "https://example.com",
  );
  await user.type(v.getByRole("textbox", { name: "Instagram" }), "@demoig");
  await user.type(v.getByRole("textbox", { name: "TikTok" }), "@demott");
  expect(v.getByText("Website hint: example.com (unverified).")).toBeTruthy();
  await user.click(v.getByRole("radio", { name: "Fashion brand" }));
}

function expectReviewDetails(v: ReturnType<typeof render>) {
  expect(v.getByText("Goal: Launch a collection")).toBeTruthy();
  expect(v.getByText("Channels: Shopify")).toBeTruthy();
  expect(v.getByText("Instagram: @demoig")).toBeTruthy();
  expect(v.getByText("TikTok: @demott")).toBeTruthy();
  expect(v.getByText("Public handle or URL: @demostore")).toBeTruthy();
}

test("invalid brand details remain on step and focus the first error", async () => {
  const v = render(<Preview />);
  const user = userEvent.setup({ document: v.container.ownerDocument });
  expect(v.container.ownerDocument.activeElement).toBe(
    v.container.ownerDocument.body,
  );
  await user.click(v.getByRole("button", { name: "Get started" }));
  expect(v.container.ownerDocument.activeElement).toBe(
    v.getByRole("heading", { level: 1 }),
  );
  const name = v.getByRole("textbox", { name: "Brand name" });
  const website = v.getByRole("textbox", { name: /Website/ });
  const next = v.getByRole("button", { name: "Continue" });
  await user.type(website, "invalid");
  expect(v.queryByRole("alert")).toBeNull();
  expect(next.hasAttribute("disabled")).toBe(false);
  await user.click(next);
  expect(v.container.ownerDocument.activeElement).toBe(name);
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(website.getAttribute("aria-invalid")).toBe("true");
  await user.type(name, "   ");
  await user.click(next);
  expect(v.container.ownerDocument.activeElement).toBe(name);
  expect(v.getByText("Enter a brand name.")).toBeTruthy();
  await user.clear(name);
  await user.type(name, "Demo");
  await user.click(next);
  expect(v.container.ownerDocument.activeElement).toBe(website);
  await user.clear(website);
  await user.type(website, " HTTPS://EXAMPLE.COM:443/path ");
  expect(v.getByText("Website hint: example.com (unverified).")).toBeTruthy();
  expect(v.queryByRole("alert")).toBeNull();
  expect(
    v.getByRole("textbox", { name: "Instagram" }).getAttribute("name"),
  ).toBe("instagram");
  expect(v.getByRole("textbox", { name: "TikTok" }).getAttribute("name")).toBe(
    "tiktok",
  );
  await user.click(next);
  expect(v.container.ownerDocument.activeElement).toBe(
    v.getByRole("heading", { level: 1 }),
  );
  await user.click(v.getByRole("button", { name: "Back" }));
  expect(v.container.ownerDocument.activeElement).toBe(
    v.getByRole("heading", { level: 1 }),
  );
});
