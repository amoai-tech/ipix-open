import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { BrandDnaReviewScreen } from "@/components/brands/brand-dna-review";
import {
  type BrandDnaTransport,
  BrandDnaTransportContext,
} from "@/lib/brand-dna/review";
import { WatchedQueryClient } from "./watched-query-client";

export const BRAND_ID = "11111111-1111-4111-8111-111111111111";
export const HASH = "a".repeat(64);
export const HASH_TWO = "b".repeat(64);
export const APPROVAL_ID = "22222222-2222-4222-8222-222222222222";
export const TOKEN = "first-party-person-token";
export const SERVICE_ORIGIN = "https://consent.example.test";

export type RecordedCall = {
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

const ERROR_STATUS = new Map<string, number>([
  ["UNAUTHENTICATED", 401],
  ["FORBIDDEN", 403],
  ["NOT_FOUND", 404],
  ["INVALID_INPUT", 422],
  ["STALE_DRAFT", 409],
  ["INCOMPLETE_DRAFT", 409],
  ["DECISION_FINALIZED", 409],
]);

export function profile(overrides: Record<string, unknown> = {}) {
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

export function scoreRows(overrides: Record<string, unknown> = {}) {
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

export function snapshot({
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

export function incompleteSnapshot() {
  const profileWithoutTagline: Record<string, unknown> = { ...profile() };
  delete profileWithoutTagline.tagline;
  return snapshot({
    draft: {
      ...profileWithoutTagline,
      missingClaims: [
        {
          claim: "tagline",
          reason: "The website does not publish a tagline.",
        },
      ],
    },
  });
}

function parseRequest(input: RequestInfo | URL, init?: RequestInit) {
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
  return { url, headers, body };
}

export function fakeService(options: FakeServiceOptions) {
  const calls: RecordedCall[] = [];
  let reads = 0;

  function readAnswer() {
    const value =
      typeof options.snapshots === "function"
        ? options.snapshots(reads++)
        : Array.isArray(options.snapshots)
          ? options.snapshots[Math.min(reads++, options.snapshots.length - 1)]
          : options.snapshots;
    if (
      value &&
      typeof value === "object" &&
      (value as Record<string, unknown>).ok === false
    ) {
      const code = String((value as Record<string, unknown>).code ?? "");
      return Response.json(value, {
        status: ERROR_STATUS.get(code) ?? 500,
      });
    }
    return Response.json(value);
  }

  function respond(input: RequestInfo | URL, init?: RequestInit): Response {
    const { url, headers, body } = parseRequest(input, init);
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
      return readAnswer();
    }
    if (
      url.pathname === "/oauth/brand-dna/decision" &&
      init?.method === "POST" &&
      body &&
      options.onDecision
    ) {
      return options.onDecision(body);
    }
    return new Response(null, { status: 404 });
  }

  return {
    calls,
    fetchImpl: ((input: RequestInfo | URL, init?: RequestInit) =>
      Promise.resolve(respond(input, init))) as unknown as typeof fetch,
  };
}

export const transport: BrandDnaTransport = {
  serviceOrigin: SERVICE_ORIGIN,
  getToken: () => TOKEN,
};

const clients: QueryClient[] = [];

export function clearReviewClients() {
  for (const client of clients.splice(0)) client.clear();
}

export function openReview({
  brandId = BRAND_ID,
  session = transport,
  fetchImpl = () => Promise.reject(new Error("unexpected request")),
  client: existingClient,
}: {
  brandId?: string;
  session?: BrandDnaTransport | null;
  fetchImpl?: (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => Promise<Response>;
  /** Reuse a client to test what the screen reads after unmounting and opening it again. */
  client?: QueryClient;
} = {}) {
  globalThis.fetch = fetchImpl as typeof fetch;
  const client =
    existingClient ??
    new WatchedQueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  if (!existingClient) clients.push(client);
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
  return Object.assign(view, { client });
}
