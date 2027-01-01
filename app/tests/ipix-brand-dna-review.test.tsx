import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  APPROVAL_ID,
  BRAND_ID,
  clearReviewClients,
  fakeService,
  HASH,
  incompleteSnapshot,
  openReview,
  profile,
  SERVICE_ORIGIN,
  scoreRows,
  snapshot,
  TOKEN,
} from "./ipix-brand-dna-review.fixture";
import { settleReactWork } from "./settle-react-work";

const originalFetch = globalThis.fetch;

beforeAll(() => {
  GlobalRegistrator.register({ url: "http://localhost/" });
});
afterEach(async () => {
  cleanup();
  await settleReactWork();
  clearReviewClients();
});
afterAll(async () => {
  globalThis.fetch = originalFetch;
  await GlobalRegistrator.unregister();
});

type ReviewView = ReturnType<typeof openReview>;

function expectCitations(view: ReviewView) {
  const about = view
    .getAllByRole("link")
    .filter(
      (link) =>
        link.getAttribute("href") === "https://fashion.example.invalid/about",
    );
  expect(about.length).toBeGreaterThan(0);
  expect(about[0]?.getAttribute("target")).toBe("_blank");
  expect(about[0]?.getAttribute("rel")).toBe("noreferrer");
  expect(view.getByText("“Everyday linen essentials”")).toBeTruthy();
}

function expectNoEditControls(view: ReviewView) {
  // No editing, saving or generation is offered: only reads and the exact decision exist.
  expect(view.queryByRole("textbox")).toBeNull();
  expect(
    view.queryByRole("button", { name: /edit|save|generate/i }),
  ).toBeNull();
  expect(
    view.getByText(
      /Editing claims or generating a new revision needs the trusted staging workflow/,
    ),
  ).toBeTruthy();
  expect(
    view.getByRole("button", { name: "Approve this revision" }),
  ).toBeTruthy();
  expect(
    view.getByRole("button", { name: "Reject this revision" }),
  ).toBeTruthy();
}

function expectSingleDecision(
  service: ReturnType<typeof fakeService>,
  decision: "approved" | "rejected",
) {
  const decisions = service.calls.filter((call) =>
    call.url.endsWith("/oauth/brand-dna/decision"),
  );
  expect(decisions).toHaveLength(1);
  expect(decisions[0]).toMatchObject({
    method: "POST",
    authorization: `Bearer ${TOKEN}`,
    credentials: "omit",
    redirect: "error",
    body: { brandId: BRAND_ID, expectedDraftHash: HASH, decision },
  });
}

test("without a secure first-party session bridge the screen says so and sends nothing", async () => {
  const service = fakeService({ snapshots: snapshot() });
  const view = openReview({ session: null, fetchImpl: service.fetchImpl });
  expect(
    await view.findByRole("heading", { name: "Review Brand DNA" }),
  ).toBeTruthy();
  expect(
    view.getByText("Secure first-party session bridge not configured"),
  ).toBeTruthy();
  expect(
    view.queryByRole("button", { name: "Approve this revision" }),
  ).toBeNull();
  expect(
    view.queryByRole("button", { name: "Reject this revision" }),
  ).toBeNull();
  expect(service.calls).toEqual([]);
});

test("shows the exact stored revision, claims and citations", async () => {
  const stored = snapshot();
  const service = fakeService({ snapshots: stored });
  const view = openReview({ fetchImpl: service.fetchImpl });

  await view.findByRole("heading", { name: "QA Linen Studio" });
  expect(service.calls).toHaveLength(1);
  expect(service.calls[0]).toMatchObject({
    method: "GET",
    url: `${SERVICE_ORIGIN}/oauth/brand-dna?brand=${BRAND_ID}`,
    authorization: `Bearer ${TOKEN}`,
    credentials: "omit",
    redirect: "error",
  });
  expect(view.getByText("AI draft — not approved")).toBeTruthy();
  expect(view.getByText(String(stored.revision))).toBeTruthy();
  expect(view.getByText(stored.hash)).toBeTruthy();
  expect(view.getByText("Everyday linen essentials")).toBeTruthy();
  expect(view.getByText("clothing")).toBeTruthy();
  expect(
    view.getByText("Customers seeking breathable wardrobe basics"),
  ).toBeTruthy();
  expect(view.getByText("Visual")).toBeTruthy();
  expect(view.getByText("Commerce readiness")).toBeTruthy();
  expect(view.getAllByText(/Source: manual/).length).toBeGreaterThan(0);
  expectCitations(view);
  expectNoEditControls(view);
});

test("shows confidence only when the stored revision records it", async () => {
  const withConfidence = snapshot({
    draft: profile({
      tagline: {
        value: "Everyday linen essentials",
        confidence: "high",
        evidence: [
          {
            sourceUrl: "https://fashion.example.invalid/about",
            quote: "Everyday linen essentials",
          },
        ],
      },
    }),
    scores: scoreRows({ confidence: "medium" }),
  });
  const service = fakeService({ snapshots: withConfidence });
  const view = openReview({ fetchImpl: service.fetchImpl });
  await view.findByRole("heading", { name: "QA Linen Studio" });
  expect(view.getByText("Confidence: high")).toBeTruthy();
  expect(view.getAllByText(/Confidence: medium/).length).toBeGreaterThan(0);
  expect(
    view.queryByText("Confidence: not recorded in this revision."),
  ).toBeNull();
});

test("says plainly when the revision records no confidence", async () => {
  const service = fakeService({ snapshots: snapshot() });
  const view = openReview({ fetchImpl: service.fetchImpl });
  await view.findByRole("heading", { name: "QA Linen Studio" });
  expect(
    view.getByText("Confidence: not recorded in this revision."),
  ).toBeTruthy();
  expect(view.queryByText(/Confidence: (high|medium|low)/)).toBeNull();
});

test("approve sends the exact stored revision hash and reports the receipt", async () => {
  const stored = snapshot();
  const service = fakeService({
    snapshots: stored,
    onDecision: (body) => {
      expect(body).toEqual({
        brandId: BRAND_ID,
        expectedDraftHash: HASH,
        decision: "approved",
      });
      return Response.json({
        ok: true,
        code: "APPROVED",
        approvalId: APPROVAL_ID,
        revision: stored.revision,
        draftHash: HASH,
      });
    },
  });
  const view = openReview({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "QA Linen Studio" });

  await user.click(view.getByRole("button", { name: "Approve this revision" }));
  expect(await view.findByText("Brand DNA approved")).toBeTruthy();
  // The outcome must not sit beside the pending-draft badge for the revision it just approved.
  expect(view.getByText("Approved Brand DNA")).toBeTruthy();
  expect(view.queryByText("AI draft — not approved")).toBeNull();
  expect(
    view.getByText(
      `Revision ${stored.revision} (${HASH}) is now this brand's approved Brand DNA. Approval ID ${APPROVAL_ID}.`,
    ),
  ).toBeTruthy();
  expectSingleDecision(service, "approved");
  expect(
    view.queryByRole("button", { name: "Approve this revision" }),
  ).toBeNull();
  expect(
    view.queryByRole("button", { name: "Reject this revision" }),
  ).toBeNull();
});

test("reject sends the exact hash and writes no approved Brand DNA", async () => {
  const stored = snapshot();
  let approvals = 0;
  const service = fakeService({
    snapshots: stored,
    onDecision: (body) => {
      expect(body).toEqual({
        brandId: BRAND_ID,
        expectedDraftHash: HASH,
        decision: "rejected",
      });
      approvals++;
      return Response.json({
        ok: true,
        code: "REJECTED",
        approvalId: APPROVAL_ID,
        revision: stored.revision,
        draftHash: HASH,
      });
    },
  });
  const view = openReview({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "QA Linen Studio" });

  await user.click(view.getByRole("button", { name: "Reject this revision" }));
  expect(await view.findByText("Brand DNA draft rejected")).toBeTruthy();
  expect(view.getByText("AI draft — rejected")).toBeTruthy();
  expect(view.queryByText("AI draft — not approved")).toBeNull();
  expect(
    view.getByText(
      /Nothing was approved or changed in this brand's approved Brand DNA/,
    ),
  ).toBeTruthy();
  expect(approvals).toBe(1);
  const decisions = service.calls.filter((call) =>
    call.url.endsWith("/oauth/brand-dna/decision"),
  );
  expect(decisions).toHaveLength(1);
  expect(decisions[0]?.body?.decision).toBe("rejected");
  expect(decisions[0]?.body?.expectedDraftHash).toBe(HASH);
  expect(view.queryByText("Brand DNA approved")).toBeNull();
  expect(
    view.queryByRole("button", { name: "Approve this revision" }),
  ).toBeNull();
});

test("an incomplete draft shows its missing claims and cannot be approved, only rejected", async () => {
  const stored = incompleteSnapshot();
  const service = fakeService({
    snapshots: stored,
    onDecision: (body) => {
      expect(body).toEqual({
        brandId: BRAND_ID,
        expectedDraftHash: HASH,
        decision: "rejected",
      });
      return Response.json({
        ok: true,
        code: "REJECTED",
        approvalId: APPROVAL_ID,
        revision: stored.revision,
        draftHash: HASH,
      });
    },
  });
  const view = openReview({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "QA Linen Studio" });

  expect(view.getByText("Missing required claims")).toBeTruthy();
  expect(
    view.getByText(/The website does not publish a tagline\./),
  ).toBeTruthy();
  const approve = view.getByRole("button", {
    name: "Approve this revision",
  }) as HTMLButtonElement;
  expect(approve.disabled).toBe(true);
  await user.click(view.getByRole("button", { name: "Reject this revision" }));
  expect(await view.findByText("Brand DNA draft rejected")).toBeTruthy();
  expect(
    service.calls.filter((call) =>
      call.url.endsWith("/oauth/brand-dna/decision"),
    ),
  ).toHaveLength(1);
  expect(service.calls.some((call) => call.body?.decision === "approved")).toBe(
    false,
  );
});
