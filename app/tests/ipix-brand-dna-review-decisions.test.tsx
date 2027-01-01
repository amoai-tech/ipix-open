import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BRAND_DNA_MESSAGES } from "@/lib/brand-dna/review";
import {
  APPROVAL_ID,
  BRAND_ID,
  clearReviewClients,
  fakeService,
  HASH,
  HASH_TWO,
  openReview,
  SERVICE_ORIGIN,
  snapshot,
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

function staleService() {
  const first = snapshot({ name: "First Studio", hash: HASH, revision: 3 });
  const second = snapshot({
    name: "Second Studio",
    hash: HASH_TWO,
    revision: 4,
  });
  return fakeService({
    snapshots: [first, second],
    onDecision: (body) => {
      if (body.expectedDraftHash === HASH) {
        return Response.json(
          { ok: false, code: "STALE_DRAFT" },
          { status: 409 },
        );
      }
      expect(body.expectedDraftHash).toBe(HASH_TWO);
      return Response.json({
        ok: true,
        code: "APPROVED",
        approvalId: APPROVAL_ID,
        revision: 4,
        draftHash: HASH_TWO,
      });
    },
  });
}

test("a stale approval reloads the newer revision and the next click uses its hash", async () => {
  const service = staleService();
  const view = openReview({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "First Studio" });

  await user.click(view.getByRole("button", { name: "Approve this revision" }));
  expect(await view.findByText("Decision not recorded")).toBeTruthy();
  expect(
    view.getByText(
      "There is a newer Brand DNA draft. Review the latest revision before deciding.",
    ),
  ).toBeTruthy();
  expect(
    await view.findByRole("heading", { name: "Second Studio" }),
  ).toBeTruthy();
  expect(view.getByText(HASH_TWO)).toBeTruthy();
  expect(view.queryByText("Brand DNA approved")).toBeNull();

  await user.click(view.getByRole("button", { name: "Approve this revision" }));
  expect(await view.findByText("Brand DNA approved")).toBeTruthy();
  expect(
    service.calls
      .filter((call) => call.url.endsWith("/oauth/brand-dna/decision"))
      .map((call) => call.body?.expectedDraftHash),
  ).toEqual([HASH, HASH_TWO]);
});

test("an approval refused as incomplete is shown as not recorded, with no approved write", async () => {
  const service = fakeService({
    snapshots: snapshot(),
    onDecision: () =>
      Response.json({ ok: false, code: "INCOMPLETE_DRAFT" }, { status: 409 }),
  });
  const view = openReview({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "QA Linen Studio" });

  await user.click(view.getByRole("button", { name: "Approve this revision" }));
  expect(await view.findByText("Decision not recorded")).toBeTruthy();
  expect(
    view.getByText(BRAND_DNA_MESSAGES.INCOMPLETE_DRAFT as string),
  ).toBeTruthy();
  expect(view.queryByText("Brand DNA approved")).toBeNull();
});

test("an idempotent replay is shown as already decided, not as an error", async () => {
  const service = fakeService({
    snapshots: snapshot(),
    onDecision: () =>
      Response.json({
        ok: true,
        code: "ALREADY_APPROVED",
        approvalId: APPROVAL_ID,
        revision: 3,
        draftHash: HASH,
      }),
  });
  const view = openReview({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "QA Linen Studio" });

  await user.click(view.getByRole("button", { name: "Approve this revision" }));
  expect(await view.findByText("Brand DNA already approved")).toBeTruthy();
  expect(view.getByText(/no second decision was written/)).toBeTruthy();
  expect(view.queryByText("Decision not recorded")).toBeNull();
});

test("a decision clears the review cache so revisiting reads again instead of showing a stale draft", async () => {
  const first = snapshot({ name: "First Studio", hash: HASH, revision: 3 });
  const second = snapshot({
    name: "Second Studio",
    hash: HASH_TWO,
    revision: 4,
  });
  let readsOpen = false;
  const waiting: (() => void)[] = [];
  let reads = 0;
  const service = fakeService({
    snapshots: [first, second],
    onDecision: () =>
      Response.json({
        ok: true,
        code: "APPROVED",
        approvalId: APPROVAL_ID,
        revision: 3,
        draftHash: HASH,
      }),
  });
  // Hold the next snapshot read open so the revisit is observed before the fresh draft arrives.
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    if (
      (init?.method ?? "GET") === "GET" &&
      url.pathname === "/oauth/brand-dna" &&
      reads++ > 0
    ) {
      if (!readsOpen)
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
        });
    }
    return service.fetchImpl(input, init);
  };
  const view = openReview({ fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "First Studio" });
  expect(view.getByText("AI draft — not approved")).toBeTruthy();

  await user.click(view.getByRole("button", { name: "Approve this revision" }));
  expect(await view.findByText("Brand DNA approved")).toBeTruthy();
  expect(view.getByText("Approved Brand DNA")).toBeTruthy();
  expect(view.queryByText("AI draft — not approved")).toBeNull();
  // The decided draft is gone from the review cache: the refresh starts with no data, so a revisit
  // shows the loading state, never the decided draft with its Approve/Reject buttons.
  expect(
    view.client.getQueryState(["brand-dna-review", BRAND_ID, SERVICE_ORIGIN])
      ?.data,
  ).toBeUndefined();

  const { unmount } = view;
  unmount();
  const revisit = openReview({ client: view.client, fetchImpl });
  expect(await revisit.findByText("Loading the Brand DNA draft…")).toBeTruthy();
  expect(
    revisit.queryByRole("button", { name: "Approve this revision" }),
  ).toBeNull();
  expect(revisit.queryByText("First Studio")).toBeNull();

  readsOpen = true;
  for (const resolve of waiting.splice(0)) resolve();
  expect(
    await revisit.findByRole("heading", { name: "Second Studio" }),
  ).toBeTruthy();
  expect(
    revisit.getByRole("button", { name: "Approve this revision" }),
  ).toBeTruthy();
});

test("a foreign brand reads as not found", async () => {
  const foreign = fakeService({
    snapshots: { ok: false, code: "NOT_FOUND" },
  });
  const view = openReview({ fetchImpl: foreign.fetchImpl });
  expect(
    await view.findByText("Could not load the Brand DNA draft"),
  ).toBeTruthy();
  expect(view.getByText(BRAND_DNA_MESSAGES.NOT_FOUND as string)).toBeTruthy();
  expect(
    view.queryByRole("button", { name: "Approve this revision" }),
  ).toBeNull();
});

test("a viewer may read but not decide", async () => {
  const viewer = fakeService({
    snapshots: snapshot(),
    onDecision: () =>
      Response.json({ ok: false, code: "FORBIDDEN" }, { status: 403 }),
  });
  const viewerView = openReview({ fetchImpl: viewer.fetchImpl });
  const user = userEvent.setup({ document });
  await viewerView.findByRole("heading", { name: "QA Linen Studio" });
  await user.click(
    viewerView.getByRole("button", { name: "Approve this revision" }),
  );
  expect(await viewerView.findByText("Decision not recorded")).toBeTruthy();
  expect(
    viewerView.getByText(BRAND_DNA_MESSAGES.FORBIDDEN as string),
  ).toBeTruthy();
  expect(viewerView.queryByText("Brand DNA approved")).toBeNull();
});

test("a missing first-party session sends no request and says so", async () => {
  const service = fakeService({ snapshots: snapshot() });
  const view = openReview({
    session: { serviceOrigin: SERVICE_ORIGIN, getToken: () => null },
    fetchImpl: service.fetchImpl,
  });
  expect(
    await view.findByText("Could not load the Brand DNA draft"),
  ).toBeTruthy();
  expect(
    view.getByText(BRAND_DNA_MESSAGES.UNAUTHENTICATED as string),
  ).toBeTruthy();
  expect(service.calls).toEqual([]);
});

test("an invalid brand address and an empty pending draft are honest states", async () => {
  const service = fakeService({ snapshots: snapshot() });
  const invalid = openReview({
    brandId: "not-a-brand",
    fetchImpl: service.fetchImpl,
  });
  expect(
    await invalid.findByText("This review address does not name a brand"),
  ).toBeTruthy();
  expect(service.calls).toEqual([]);

  cleanup();
  const empty = fakeService({
    snapshots: { ok: true, draft: null, hash: null, revision: null },
  });
  const view = openReview({ fetchImpl: empty.fetchImpl });
  expect(
    await view.findByText("No Brand DNA draft is awaiting review"),
  ).toBeTruthy();
  expect(
    view.queryByRole("button", { name: "Approve this revision" }),
  ).toBeNull();
});
