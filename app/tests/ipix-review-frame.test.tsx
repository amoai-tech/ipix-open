import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { cleanup, render } from "@testing-library/react";
import { ReviewFrame } from "@/components/shoots/review-frame";

beforeAll(() => {
  // The frame's address is what is checked; nothing is loaded from it.
  GlobalRegistrator.register({
    url: "http://localhost/",
    settings: { disableIframePageLoading: true },
  });
});
afterEach(cleanup);
afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const base = "https://review.example";

test("shows the review service's page, keeping the draft after #", () => {
  const view = render(
    <ReviewFrame
      base={base}
      path="/oauth/plan#brand=1&shootName=Summer"
      title="Shoot plan"
    />,
  );
  const frame = view.getByTitle("Shoot plan") as HTMLIFrameElement;
  expect(frame.getAttribute("src")).toBe(
    `${base}/oauth/plan#brand=1&shootName=Summer`,
  );
});

test("says so where no review service is set", () => {
  const view = render(
    <ReviewFrame base={undefined} path="/oauth/review" title="Shoot plan" />,
  );
  expect(view.queryByTitle("Shoot plan")).toBeNull();
  expect(view.getByRole("alert").textContent).toContain("isn't set up");
});
