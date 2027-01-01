import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrandDnaReviewScreen } from "@/components/brands/brand-dna-review";
import {
  BRAND_DNA_MESSAGES,
  type BrandDnaTransport,
  BrandDnaTransportContext,
} from "@/lib/brand-dna/review";
import { settleReactWork } from "./settle-react-work";

const originalFetch = globalThis.fetch;
const clients: QueryClient[] = [];

beforeAll(() => {
  GlobalRegistrator.register({ url: "http://localhost/" });
});
afterEach(async () => {
  cleanup();
  await settleReactWork();
  for (const client of clients.splice(0)) client.clear();
});
afterAll(async () => {
  globalThis.fetch = originalFetch;
  await GlobalRegistrator.unregister();
});

const BRAND_ID = "11111111-1111-4111-8111-111111111111";
const HASH = "a".repeat(64);
const HASH_TWO = "b".repeat(64);
const APPROVAL_ID = "22222222-2222-4222-8222-222222222222";
const TOKEN = "first-party-person-token";
const SERVICE_ORIGIN = "https://consent.example.test";

function profile(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 2,
    name: "QA Linen Studio",
    sourceUrl: "https://fashion.example.invalid/about",
    tagline: {
      value: "Everyday linen essentials",
      evidence: [
        {
          sourceUrl: "https://fashion.example.invalid/about",
          quote: "Everyday linen essentials",
        },
      ],
    },
    category: {
      value: "clothing",
      evidence: [
        {
          sourceUrl: "https://fashion.example.invalid/category",
          quote: "Clothing",
        },
      ],
    },
    targetAudience: {
      value: "Customers seeking breathable wardrobe basics",
      evidence: [
        {
          sourceUrl: "https://fashion.example.invalid/audience",
          quote: "Breathable wardrobe basics",
        },
      ],
    },
    visualIdentity: {
      mood: "warm minimal studio",
      colors: ["#E5D8C2", "navy"],
    },
    scores: {
      visual: 92,
      audience: 85,
      consistency: 88,
      commerce_readiness: 79,
    },
    ...overrides,
  };
}

function scoreRows(overrides: Record<string, unknown> = {}) {
  return [
    ["visual", 92],
    ["audience", 85],
    ["consistency", 88],
    ["commerce_readiness", 79],
  ].map(([score_type, score]) => ({
    score_type,
    score,
    score_version: 1,
    source: "manual",
    details: {
      evidence: [
        {
          sourceUrl: "https://fashion.example.invalid/about",
          quote: "Synthetic QA fixture only",
        },
      ],
      ...overrides,
    },
  }));
}

function snapshot({
  name = "QA Linen Studio",
  hash = HASH,
  revision = 3,
  draft = profile({ name }),
  scores = scoreRows(),
}: {
  name?: string;
  hash?: string;
  revision?: number;
  draft?: Record<string, unknown>;
  scores?: Record<string, unknown>[];
} = {}) {
  return {
    ok: true,
    draft: {
      ...draft,
      _draft_scores: scores,
      _workflow_run_id: "workflow-run-a",
    },
    hash,
    revision,
  };
}

function incompleteSnapshot() {
  const { tagline: _omitted, ...rest } = profile();
  return snapshot({
    draft: {
      ...rest,
      missingClaims: [
        {
          claim: "tagline",
          reason: "The website does not publish a tagline.",
        },
      ],
    },
  });
}

type RecordedCall = {
  method: string;
  url: string;
  authorization: string | null;
  credentials: RequestCredentials | undefined;
  redirect: RequestRedirect | undefined;
  body: Record<string, unknown> | undefined;
};

type FakeServiceOptions = {
  snapshots: unknown | unknown[] | ((read: number) => unknown);
  onDecision?: (body: Record<string, unknown>) => Response;
};

function fakeService({ snapshots, onDecision }: FakeServiceOptions) {
  const calls: RecordedCall[] = [];
  let reads = 0;
  const errorStatus: Record<string, number> = {
    UNAUTHENTICATED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    INVALID_INPUT: 422,
    STALE_DRAFT: 409,
    INCOMPLETE_DRAFT: 409,
    DECISION_FINALIZED: 409,
  };
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const headers = new Headers(init?.headers);
    const body =
      init?.body === undefined || init.method === "GET"
        ? undefined
        : (JSON.parse(String(init.body)) as Record<string, unknown>);
    calls.push({
      method: init?.method ?? "GET",
      url: url.href,
      authorization: headers.get("authorization"),
      credentials: init?.credentials,
      redirect: init?.redirect,
      body,
    });
    if (url.origin !== SERVICE_ORIGIN) throw new Error("Unexpected origin");
    if (
      url.pathname === "/oauth/brand-dna" &&
      (init?.method ?? "GET") === "GET"
    ) {
      const value =
        typeof snapshots === "function"
          ? snapshots(reads++)
          : Array.isArray(snapshots)
            ? snapshots[Math.min(reads++, snapshots.length - 1)]
            : snapshots;
      if (
        value &&
        typeof value === "object" &&
        (value as Record<string, unknown>).ok === false
      ) {
        const code = String((value as Record<string, unknown>).code ?? "");
        return Response.json(value, { status: errorStatus[code] ?? 500 });
      }
      return Response.json(value);
    }
    if (
      url.pathname === "/oauth/brand-dna/decision" &&
      init?.method === "POST"
    ) {
      if (!onDecision || !body) return new Response(null, { status: 500 });
      return onDecision(body);
    }
    return new Response(null, { status: 404 });
  };
  return { fetchImpl: fetchImpl as unknown as typeof fetch, calls };
}

const transport: BrandDnaTransport = {
  serviceOrigin: SERVICE_ORIGIN,
  getToken: () => TOKEN,
};

function open({
  brandId = BRAND_ID,
  session = transport,
  fetchImpl = () => Promise.reject(new Error("unexpected request")),
}: {
  brandId?: string;
  session?: BrandDnaTransport | null;
  fetchImpl?: (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => Promise<Response>;
} = {}) {
  globalThis.fetch = fetchImpl as typeof fetch;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/"] }),
    routeTree: createRootRoute({
      component: () => (
        <BrandDnaTransportContext.Provider value={session}>
          <BrandDnaReviewScreen brandId={brandId} />
        </BrandDnaTransportContext.Provider>
      ),
    }),
  });
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return view;
}

test("without a secure first-party session bridge the screen says so and sends nothing", async () => {
  const service = fakeService({ snapshots: snapshot() });
  const view = open({ session: null, fetchImpl: service.fetchImpl });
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

test("shows the exact stored revision, claims, citations and recorded confidence", async () => {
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
  const view = open({ fetchImpl: service.fetchImpl });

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
  expect(view.getByText(String(withConfidence.revision))).toBeTruthy();
  expect(view.getByText(withConfidence.hash)).toBeTruthy();
  expect(view.getByText("Everyday linen essentials")).toBeTruthy();
  expect(view.getByText("clothing")).toBeTruthy();
  expect(
    view.getByText("Customers seeking breathable wardrobe basics"),
  ).toBeTruthy();
  expect(view.getByText("Confidence: high")).toBeTruthy();
  expect(view.getAllByText(/Confidence: medium/).length).toBeGreaterThan(0);
  expect(view.getByText("Visual")).toBeTruthy();
  expect(view.getByText("Commerce readiness")).toBeTruthy();
  expect(view.getAllByText(/Source: manual/).length).toBeGreaterThan(0);
  // Citations are validated links with safe rel/target; the quote says what was cited.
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
});

test("says plainly when the revision records no confidence", async () => {
  const service = fakeService({ snapshots: snapshot() });
  const view = open({ fetchImpl: service.fetchImpl });
  await view.findByRole("heading", { name: "QA Linen Studio" });
  expect(
    view.getByText("Confidence: not recorded in this revision."),
  ).toBeTruthy();
  expect(view.queryByText(/Confidence: (high|medium|low)/)).toBeNull();
});

test("approve sends the exact stored revision hash and reports the database receipt", async () => {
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
  const view = open({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "QA Linen Studio" });

  await user.click(view.getByRole("button", { name: "Approve this revision" }));
  expect(await view.findByText("Brand DNA approved")).toBeTruthy();
  expect(
    view.getByText(new RegExp(`Revision ${stored.revision} \\(${HASH}\\)`)),
  ).toBeTruthy();
  expect(view.getByText(new RegExp(`Approval ID ${APPROVAL_ID}`))).toBeTruthy();
  const decisions = service.calls.filter((call) =>
    call.url.endsWith("/oauth/brand-dna/decision"),
  );
  expect(decisions).toHaveLength(1);
  expect(decisions[0]).toMatchObject({
    method: "POST",
    authorization: `Bearer ${TOKEN}`,
    credentials: "omit",
    redirect: "error",
    body: {
      brandId: BRAND_ID,
      expectedDraftHash: HASH,
      decision: "approved",
    },
  });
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
  const view = open({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "QA Linen Studio" });

  await user.click(view.getByRole("button", { name: "Reject this revision" }));
  expect(await view.findByText("Brand DNA draft rejected")).toBeTruthy();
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
  const view = open({ fetchImpl: service.fetchImpl });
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

test("a stale approval reloads the newer revision and the next click uses its hash", async () => {
  const first = snapshot({ name: "First Studio", hash: HASH, revision: 3 });
  const second = snapshot({
    name: "Second Studio",
    hash: HASH_TWO,
    revision: 4,
  });
  const service = fakeService({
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
  const view = open({ fetchImpl: service.fetchImpl });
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
  const view = open({ fetchImpl: service.fetchImpl });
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
  const view = open({ fetchImpl: service.fetchImpl });
  const user = userEvent.setup({ document });
  await view.findByRole("heading", { name: "QA Linen Studio" });

  await user.click(view.getByRole("button", { name: "Approve this revision" }));
  expect(await view.findByText("Brand DNA already approved")).toBeTruthy();
  expect(view.getByText(/no second decision was written/)).toBeTruthy();
  expect(view.queryByText("Decision not recorded")).toBeNull();
});

test("a foreign brand reads as not found; a viewer may read but not decide", async () => {
  const foreign = fakeService({
    snapshots: { ok: false, code: "NOT_FOUND" },
  });
  const view = open({ fetchImpl: foreign.fetchImpl });
  expect(
    await view.findByText("Could not load the Brand DNA draft"),
  ).toBeTruthy();
  expect(view.getByText(BRAND_DNA_MESSAGES.NOT_FOUND as string)).toBeTruthy();
  expect(
    view.queryByRole("button", { name: "Approve this revision" }),
  ).toBeNull();

  cleanup();
  const viewer = fakeService({
    snapshots: snapshot(),
    onDecision: () =>
      Response.json({ ok: false, code: "FORBIDDEN" }, { status: 403 }),
  });
  const viewerView = open({ fetchImpl: viewer.fetchImpl });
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
  const view = open({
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
  const invalid = open({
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
  const view = open({ fetchImpl: empty.fetchImpl });
  expect(
    await view.findByText("No Brand DNA draft is awaiting review"),
  ).toBeTruthy();
  expect(
    view.queryByRole("button", { name: "Approve this revision" }),
  ).toBeNull();
});
