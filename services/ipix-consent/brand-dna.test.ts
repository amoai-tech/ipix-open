import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  BRAND_DNA_DECISION_PATH,
  BRAND_DNA_PATH,
  brandDnaHandler,
} from "./brand-dna";

const ORIGIN = "https://openbot.example.test";
const UPSTREAM = "https://project.supabase.co";
const PUBLISHABLE = "sb_publishable_test";
const config = {
  url: UPSTREAM,
  key: PUBLISHABLE,
  allowedRedirectOrigins: [],
};

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Role = "owner" | "editor" | "viewer";
type Profile = Record<string, unknown>;
type ScoreRow = Record<string, unknown>;
type Draft = {
  revision: number;
  runId: string;
  hash: string;
  profile: Profile;
  scores: ScoreRow[];
};
type Approval = { id: string; decision: "approved" | "rejected" };
type BrandState = {
  org: string;
  drafts: Draft[];
  approvals: Map<string, Approval>;
  approved: {
    profile: Profile;
    scores: ScoreRow[];
    revision: number;
    hash: string;
  } | null;
};
type Call = {
  method: string;
  path: string;
  authorization: string | null;
  apikey: string | null;
  redirect: RequestRedirect | undefined;
  body: Record<string, unknown> | undefined;
};

function jwt(claims: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${Buffer.from('{"alg":"none"}').toString("base64url")}.${payload}.sig`;
}

function hashOf(profile: Profile, scores: ScoreRow[], runId: string) {
  return createHash("sha256")
    .update(JSON.stringify({ profile, scores, workflowRunId: runId }))
    .digest("hex");
}

function completeProfile(overrides: Profile = {}): Profile {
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
          sourceUrl: "https://fashion.example.invalid/about",
          quote: "Clothing",
        },
      ],
    },
    targetAudience: {
      value: "Customers seeking breathable wardrobe basics",
      evidence: [
        {
          sourceUrl: "https://fashion.example.invalid/about",
          quote: "Breathable wardrobe basics",
        },
      ],
    },
    visualIdentity: { mood: "warm minimal studio", colors: ["#E5D8C2"] },
    scores: {
      visual: 92,
      audience: 85,
      consistency: 88,
      commerce_readiness: 79,
    },
    ...overrides,
  };
}

function scoreRows(): ScoreRow[] {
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
    },
  }));
}

function incompleteProfile(): Profile {
  const { tagline: _omitted, ...profile } = completeProfile();
  return {
    ...profile,
    missingClaims: [
      {
        claim: "tagline",
        reason: "The website does not publish a tagline.",
      },
    ],
  };
}

/**
 * A local fake of the Supabase Auth + PostgREST RPC surface the consent service talks to. It models
 * the database contract from `supabase/schemas/10_brand_intelligence_functions.sql`, whose real
 * behaviour is exercised by `supabase/tests/identity_http.py` and `brand_intelligence_fixture.sql`.
 * It is not a second implementation: it answers the exact RPC shapes those functions return.
 */
function createFake() {
  const calls: Call[] = [];
  const actorA = crypto.randomUUID();
  const actorB = crypto.randomUUID();
  const viewer = crypto.randomUUID();
  const orgA = crypto.randomUUID();
  const orgB = crypto.randomUUID();
  const brandA = crypto.randomUUID();
  const brandB = crypto.randomUUID();
  const tokenA = jwt({ sub: actorA, role: "authenticated" });
  const tokenB = jwt({ sub: actorB, role: "authenticated" });
  const tokenViewer = jwt({ sub: viewer, role: "authenticated" });
  const appToken = jwt({
    sub: actorA,
    role: "authenticated",
    client_id: "openbot-app",
  });
  const members = new Map<string, { id: string; orgs: Map<string, Role> }>([
    [tokenA, { id: actorA, orgs: new Map([[orgA, "owner"]]) }],
    [tokenB, { id: actorB, orgs: new Map([[orgB, "owner"]]) }],
    [tokenViewer, { id: viewer, orgs: new Map([[orgA, "viewer"]]) }],
    // If the service ever failed to refuse an app token, the fake would let it through so the test
    // fails on the wrong answer instead of a 401 that hides the bug.
    [appToken, { id: actorA, orgs: new Map([[orgA, "owner"]]) }],
  ]);
  const brands = new Map<string, BrandState>([
    [brandA, { org: orgA, drafts: [], approvals: new Map(), approved: null }],
    [brandB, { org: orgB, drafts: [], approvals: new Map(), approved: null }],
  ]);
  let authStatus: number | null = null;
  let rpcStatus: number | null = null;

  const stage = (
    brandId: string,
    runId: string,
    profile: Profile,
    scores: ScoreRow[] = scoreRows(),
  ): Draft => {
    const state = brands.get(brandId);
    if (!state) throw new Error("Unknown fake brand");
    const revision = state.drafts.length + 1;
    const draft: Draft = {
      revision,
      runId,
      hash: hashOf(profile, scores, runId),
      profile: structuredClone(profile),
      scores: structuredClone(scores),
    };
    state.drafts.push(draft);
    return draft;
  };

  const latest = (state: BrandState): Draft | undefined =>
    state.drafts.reduce<Draft | undefined>(
      (newest, draft) =>
        !newest || draft.revision > newest.revision ? draft : newest,
      undefined,
    );

  const snapshot = (state: BrandState): Record<string, unknown> => {
    const draft = latest(state);
    if (!draft || state.approvals.has(draft.hash)) {
      return { ok: true, draft: null, hash: null, revision: null };
    }
    return {
      ok: true,
      draft: {
        ...structuredClone(draft.profile),
        _draft_scores: structuredClone(draft.scores),
        _workflow_run_id: draft.runId,
      },
      hash: draft.hash,
      revision: draft.revision,
    };
  };

  const decide = (
    state: BrandState,
    decision: "approved" | "rejected",
    expectedHash: string,
  ): Record<string, unknown> => {
    const draft = state.drafts.find((each) => each.hash === expectedHash);
    if (!draft) return { ok: false, code: "STALE_DRAFT" };
    const existing = state.approvals.get(draft.hash);
    if (existing) {
      return existing.decision === decision
        ? {
            ok: true,
            code:
              decision === "approved" ? "ALREADY_APPROVED" : "ALREADY_REJECTED",
            approvalId: existing.id,
            revision: draft.revision,
            draftHash: draft.hash,
          }
        : { ok: false, code: "DECISION_FINALIZED" };
    }
    if (state.drafts.some((each) => each.revision > draft.revision)) {
      return { ok: false, code: "STALE_DRAFT" };
    }
    const missing = draft.profile.missingClaims;
    if (
      decision === "approved" &&
      Array.isArray(missing) &&
      missing.length > 0
    ) {
      return { ok: false, code: "INCOMPLETE_DRAFT" };
    }
    const approval = { id: crypto.randomUUID(), decision };
    state.approvals.set(draft.hash, approval);
    if (decision === "approved") {
      state.approved = {
        profile: structuredClone(draft.profile),
        scores: structuredClone(draft.scores),
        revision: draft.revision,
        hash: draft.hash,
      };
    }
    return {
      ok: true,
      code: decision === "approved" ? "APPROVED" : "REJECTED",
      approvalId: approval.id,
      revision: draft.revision,
      draftHash: draft.hash,
    };
  };

  const fetchImpl = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const headers = new Headers(init?.headers);
    const token = /^Bearer (\S+)$/i.exec(
      headers.get("authorization") ?? "",
    )?.[1];
    const body =
      init?.body === undefined || init.method === "GET"
        ? undefined
        : (JSON.parse(String(init.body)) as Record<string, unknown>);
    calls.push({
      method: init?.method ?? "GET",
      path: url.pathname,
      authorization: headers.get("authorization"),
      apikey: headers.get("apikey"),
      redirect: init?.redirect,
      body,
    });
    if (url.origin !== UPSTREAM) throw new Error("Unexpected upstream origin");
    if (init?.redirect !== "error")
      throw new Error("Redirects must be refused");
    if (headers.get("apikey") !== PUBLISHABLE) {
      throw new Error("A service-role or non-publishable key was used");
    }

    if (url.pathname === "/auth/v1/user" && init?.method === "GET") {
      if (authStatus) return new Response(null, { status: authStatus });
      const member = token ? members.get(token) : undefined;
      return member
        ? Response.json({ id: member.id })
        : new Response(null, { status: 401 });
    }

    const name = url.pathname.startsWith("/rest/v1/rpc/")
      ? url.pathname.slice("/rest/v1/rpc/".length)
      : "";
    if (!name) throw new Error(`Unexpected upstream path ${url.pathname}`);
    if (rpcStatus) return new Response(null, { status: rpcStatus });
    const member = token ? members.get(token) : undefined;
    if (!member) return new Response(null, { status: 401 });
    if (!body) return new Response(null, { status: 400 });

    if (name === "get_brand_draft_snapshot") {
      if (Object.keys(body).join() !== "p_brand_id") {
        throw new Error("Snapshot RPC accepted unexpected arguments");
      }
      const state = brands.get(String(body.p_brand_id));
      const role = state ? member.orgs.get(state.org) : undefined;
      if (!state || !role)
        return Response.json({ ok: false, code: "NOT_FOUND" });
      return Response.json(snapshot(state));
    }

    if (
      name === "approve_brand_intelligence_draft" ||
      name === "reject_brand_intelligence_draft"
    ) {
      const decision =
        name === "approve_brand_intelligence_draft" ? "approved" : "rejected";
      if (
        Object.keys(body).sort().join() !== "p_brand_id,p_expected_draft_hash"
      ) {
        throw new Error("Decision RPC accepted unexpected arguments");
      }
      const state = brands.get(String(body.p_brand_id));
      // The real RPC checks the role before looking the brand up, so both answer FORBIDDEN.
      const role = state ? member.orgs.get(state.org) : undefined;
      if (!state || (role !== "owner" && role !== "editor")) {
        return Response.json({ ok: false, code: "FORBIDDEN" });
      }
      return Response.json(
        decide(state, decision, String(body.p_expected_draft_hash)),
      );
    }

    throw new Error(`Unexpected RPC ${name}`);
  };

  return {
    fetch: fetchImpl as unknown as typeof fetch,
    calls,
    brandA,
    brandB,
    tokenA,
    tokenB,
    tokenViewer,
    appToken,
    stage,
    brandState: (brandId: string) => brands.get(brandId),
    setAuthStatus: (status: number | null) => {
      authStatus = status;
    },
    setRpcStatus: (status: number | null) => {
      rpcStatus = status;
    },
  };
}

function snapshotRequest(
  brandId: string,
  token: string = "",
  origin: string = ORIGIN,
) {
  return new Request(`${ORIGIN}${BRAND_DNA_PATH}?brand=${brandId}`, {
    method: "GET",
    headers: {
      Origin: origin,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

function decisionRequest(
  body: unknown,
  token: string = "",
  origin: string = ORIGIN,
) {
  return new Request(`${ORIGIN}${BRAND_DNA_DECISION_PATH}`, {
    method: "POST",
    headers: {
      Origin: origin,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

const approveBody = (brandId: string, hash: string) => ({
  brandId,
  expectedDraftHash: hash,
  decision: "approved" as const,
});
const rejectBody = (brandId: string, hash: string) => ({
  brandId,
  expectedDraftHash: hash,
  decision: "rejected" as const,
});

test("review and decision are off until an exact allowed origin is configured", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, []);
  expect(
    (await handler(snapshotRequest(fake.brandA, fake.tokenA))).status,
  ).toBe(404);
  expect(
    (
      await handler(
        decisionRequest(approveBody(fake.brandA, "0".repeat(64)), fake.tokenA),
      )
    ).status,
  ).toBe(404);
  expect(fake.calls).toEqual([]);
});

test("origin and CORS checks: exact allowlist, preflight and no credentials", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);

  for (const origin of ["https://evil.example", ""]) {
    const refused = await handler(
      snapshotRequest(fake.brandA, fake.tokenA, origin),
    );
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ code: "FORBIDDEN_ORIGIN" });
    expect(refused.headers.get("access-control-allow-origin")).toBeNull();
  }

  const preflight = await handler(
    new Request(`${ORIGIN}${BRAND_DNA_PATH}?brand=${fake.brandA}`, {
      method: "OPTIONS",
      headers: { Origin: ORIGIN },
    }),
  );
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  expect(preflight.headers.get("access-control-allow-methods")).toBe("GET");
  expect(preflight.headers.get("access-control-allow-headers")).toBe(
    "authorization, content-type",
  );
  expect(preflight.headers.get("access-control-allow-credentials")).toBeNull();
  expect(preflight.headers.get("vary")).toBe("Origin");

  const decisionPreflight = await handler(
    new Request(`${ORIGIN}${BRAND_DNA_DECISION_PATH}`, {
      method: "OPTIONS",
      headers: { Origin: ORIGIN },
    }),
  );
  expect(decisionPreflight.status).toBe(204);
  expect(decisionPreflight.headers.get("access-control-allow-methods")).toBe(
    "POST",
  );

  const wrongMethod = await handler(
    new Request(`${ORIGIN}${BRAND_DNA_PATH}`, {
      method: "POST",
      headers: { Origin: ORIGIN },
    }),
  );
  expect(wrongMethod.status).toBe(405);
  expect(wrongMethod.headers.get("allow")).toBe("GET");

  const wrongDecisionMethod = await handler(
    new Request(`${ORIGIN}${BRAND_DNA_DECISION_PATH}`, {
      method: "GET",
      headers: { Origin: ORIGIN },
    }),
  );
  expect(wrongDecisionMethod.status).toBe(405);
  expect(wrongDecisionMethod.headers.get("allow")).toBe("POST");
  expect(fake.calls).toEqual([]);
});

test("app tokens, missing bearer and invalid tokens never read a draft or decide", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  fake.stage(fake.brandA, "run-a", completeProfile());

  for (const handlerCall of [
    () => handler(snapshotRequest(fake.brandA, fake.appToken)),
    () =>
      handler(
        decisionRequest(
          approveBody(
            fake.brandA,
            fake.brandState(fake.brandA)!.drafts[0]!.hash,
          ),
          fake.appToken,
        ),
      ),
  ]) {
    const response = await handlerCall();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "FORBIDDEN" });
  }
  expect(fake.calls).toEqual([]);

  const anonymous = await handler(snapshotRequest(fake.brandA));
  expect(anonymous.status).toBe(401);
  expect(await anonymous.json()).toEqual({ code: "UNAUTHENTICATED" });

  const invalid = await handler(
    snapshotRequest(fake.brandA, jwt({ sub: crypto.randomUUID() })),
  );
  expect(invalid.status).toBe(401);
  expect(await invalid.json()).toEqual({ code: "UNAUTHENTICATED" });
  // Only Supabase Auth was asked; no draft RPC ran.
  expect(fake.calls.map((call) => call.path)).toEqual(["/auth/v1/user"]);
  expect(fake.calls[0]?.authorization).toStartWith("Bearer ");
});

test("an owner reads the exact latest snapshot; another company reads not found", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const draft = fake.stage(fake.brandA, "run-a", completeProfile());

  const own = await handler(snapshotRequest(fake.brandA, fake.tokenA));
  expect(own.status).toBe(200);
  const body = (await own.json()) as {
    ok: boolean;
    draft: Record<string, unknown>;
    hash: string;
    revision: number;
  };
  expect(body.ok).toBe(true);
  expect(body.hash).toBe(draft.hash);
  expect(body.revision).toBe(1);
  expect(body.draft.name).toBe("QA Linen Studio");
  expect(body.draft.tagline).toBeTruthy();
  expect(body.draft._draft_scores).toEqual(draft.scores);
  expect(own.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  expect(own.headers.get("cache-control")).toBe("no-store");

  const foreign = await handler(snapshotRequest(fake.brandA, fake.tokenB));
  expect(foreign.status).toBe(404);
  expect(await foreign.json()).toEqual({ ok: false, code: "NOT_FOUND" });

  // A viewer is a current member: reading a draft for review is allowed; deciding is not.
  const readByViewer = await handler(
    snapshotRequest(fake.brandA, fake.tokenViewer),
  );
  expect(readByViewer.status).toBe(200);
  expect(((await readByViewer.json()) as { hash: string }).hash).toBe(
    draft.hash,
  );

  // Only fixed upstream paths were contacted, with the publishable key and the person's bearer.
  expect(fake.calls.map((call) => call.path)).toEqual([
    "/auth/v1/user",
    "/rest/v1/rpc/get_brand_draft_snapshot",
    "/auth/v1/user",
    "/rest/v1/rpc/get_brand_draft_snapshot",
    "/auth/v1/user",
    "/rest/v1/rpc/get_brand_draft_snapshot",
  ]);
  for (const call of fake.calls) {
    expect(call.apikey).toBe(PUBLISHABLE);
    expect(call.redirect).toBe("error");
  }
  expect(fake.calls[1]?.authorization).toBe(`Bearer ${fake.tokenA}`);
  expect(fake.calls[1]?.body).toEqual({ p_brand_id: fake.brandA });
});

test("invalid brand input is refused before any upstream call", async () => {
  const fake = createFake();
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return Response.json({ id: crypto.randomUUID() });
  }) as unknown as typeof fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);

  for (const brand of [
    "",
    "not-a-uuid",
    "00000000-0000-0000-0000-000000000000x",
  ]) {
    const response = await handler(
      new Request(`${ORIGIN}${BRAND_DNA_PATH}?brand=${brand}`, {
        method: "GET",
        headers: { Origin: ORIGIN, Authorization: `Bearer ${fake.tokenA}` },
      }),
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ code: "INVALID_INPUT" });
  }
  expect(calls).toEqual([]);
});

test("viewer and another company cannot decide; the decision writes nothing", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const draft = fake.stage(fake.brandA, "run-a", completeProfile());

  for (const token of [fake.tokenViewer, fake.tokenB]) {
    const response = await handler(
      decisionRequest(approveBody(fake.brandA, draft.hash), token),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ok: false, code: "FORBIDDEN" });
  }
  const state = fake.brandState(fake.brandA)!;
  expect(state.approvals.size).toBe(0);
  expect(state.approved).toBeNull();
  // Only the decision RPC was called; nothing wrote an approval or approved profile.
  expect(
    fake.calls
      .filter((call) => call.path.startsWith("/rest/v1/rpc/"))
      .map((call) => call.path),
  ).toEqual([
    "/rest/v1/rpc/approve_brand_intelligence_draft",
    "/rest/v1/rpc/approve_brand_intelligence_draft",
  ]);
});

test("approval binds the exact hash, replays once and refuses opposite or stale decisions", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const first = fake.stage(fake.brandA, "run-a", completeProfile());

  const wrongHash = await handler(
    decisionRequest(approveBody(fake.brandA, "0".repeat(64)), fake.tokenA),
  );
  expect(wrongHash.status).toBe(409);
  expect(await wrongHash.json()).toEqual({ ok: false, code: "STALE_DRAFT" });
  expect(fake.calls.at(-1)?.body).toEqual({
    p_brand_id: fake.brandA,
    p_expected_draft_hash: "0".repeat(64),
  });
  expect(fake.brandState(fake.brandA)!.approved).toBeNull();

  const approved = await handler(
    decisionRequest(approveBody(fake.brandA, first.hash), fake.tokenA),
  );
  expect(approved.status).toBe(200);
  const receipt = (await approved.json()) as {
    ok: boolean;
    code: string;
    approvalId: string;
    revision: number;
    draftHash: string;
  };
  expect(receipt).toMatchObject({
    ok: true,
    code: "APPROVED",
    revision: 1,
    draftHash: first.hash,
  });
  expect(receipt.approvalId).toMatch(/^[0-9a-f-]{36}$/);
  expect(fake.calls.at(-1)?.body).toEqual({
    p_brand_id: fake.brandA,
    p_expected_draft_hash: first.hash,
  });

  // Pressing the same decision again (or retrying after a lost answer) is the same approval.
  const replay = await handler(
    decisionRequest(approveBody(fake.brandA, first.hash), fake.tokenA),
  );
  expect(replay.status).toBe(200);
  expect(await replay.json()).toEqual({
    ...receipt,
    code: "ALREADY_APPROVED",
  });
  expect(fake.brandState(fake.brandA)!.approvals.size).toBe(1);

  const opposite = await handler(
    decisionRequest(rejectBody(fake.brandA, first.hash), fake.tokenA),
  );
  expect(opposite.status).toBe(409);
  expect(await opposite.json()).toEqual({
    ok: false,
    code: "DECISION_FINALIZED",
  });

  // A newer revision leaves the earlier approved revision replayable as itself, while an older
  // undecided revision is stale and cannot be approved once anything newer exists.
  const second = fake.stage(
    fake.brandA,
    "run-b",
    completeProfile({ name: "Second" }),
  );
  const replayOlder = await handler(
    decisionRequest(approveBody(fake.brandA, first.hash), fake.tokenA),
  );
  expect(replayOlder.status).toBe(200);
  expect(await replayOlder.json()).toEqual({
    ...receipt,
    code: "ALREADY_APPROVED",
  });
  const latest = await handler(snapshotRequest(fake.brandA, fake.tokenA));
  expect(((await latest.json()) as { hash: string }).hash).toBe(second.hash);

  const older = fake.stage(
    fake.brandB,
    "run-c",
    completeProfile({ name: "Older" }),
  );
  fake.stage(fake.brandB, "run-d", completeProfile({ name: "Newer" }));
  const stale = await handler(
    decisionRequest(approveBody(fake.brandB, older.hash), fake.tokenB),
  );
  expect(stale.status).toBe(409);
  expect(await stale.json()).toEqual({ ok: false, code: "STALE_DRAFT" });
  expect(fake.brandState(fake.brandB)!.approved).toBeNull();
});

test("incomplete draft cannot be approved; rejecting it writes no approved profile or score", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const approvedFirst = fake.stage(fake.brandA, "run-a", completeProfile());
  expect(
    (
      await handler(
        decisionRequest(
          approveBody(fake.brandA, approvedFirst.hash),
          fake.tokenA,
        ),
      )
    ).status,
  ).toBe(200);
  const before = structuredClone(fake.brandState(fake.brandA)!.approved);
  expect(before?.revision).toBe(1);

  const incomplete = fake.stage(fake.brandA, "run-b", incompleteProfile());
  const readback = await handler(snapshotRequest(fake.brandA, fake.tokenA));
  expect(((await readback.json()) as { hash: string }).hash).toBe(
    incomplete.hash,
  );

  const approve = await handler(
    decisionRequest(approveBody(fake.brandA, incomplete.hash), fake.tokenA),
  );
  expect(approve.status).toBe(409);
  expect(await approve.json()).toEqual({
    ok: false,
    code: "INCOMPLETE_DRAFT",
  });
  // The earlier approved Brand DNA is untouched and no approval exists for the incomplete draft.
  expect(fake.brandState(fake.brandA)!.approved).toEqual(before);
  expect(fake.brandState(fake.brandA)!.approvals.size).toBe(1);

  const reject = await handler(
    decisionRequest(rejectBody(fake.brandA, incomplete.hash), fake.tokenA),
  );
  expect(reject.status).toBe(200);
  const rejected = (await reject.json()) as {
    ok: boolean;
    code: string;
    approvalId: string;
    revision: number;
    draftHash: string;
  };
  expect(rejected).toMatchObject({
    ok: true,
    code: "REJECTED",
    revision: 2,
    draftHash: incomplete.hash,
  });
  // Rejection recorded the human decision, changed no approved Brand DNA and wrote no score row.
  expect(fake.brandState(fake.brandA)!.approved).toEqual(before);
  expect(fake.brandState(fake.brandA)!.approvals.size).toBe(2);
  expect(
    fake.calls
      .filter((call) => call.path.startsWith("/rest/v1/rpc/"))
      .map((call) => call.path),
  ).toEqual([
    "/rest/v1/rpc/approve_brand_intelligence_draft",
    "/rest/v1/rpc/get_brand_draft_snapshot",
    "/rest/v1/rpc/approve_brand_intelligence_draft",
    "/rest/v1/rpc/reject_brand_intelligence_draft",
  ]);
  expect(fake.calls.at(-1)?.body).toEqual({
    p_brand_id: fake.brandA,
    p_expected_draft_hash: incomplete.hash,
  });

  const rejectReplay = await handler(
    decisionRequest(rejectBody(fake.brandA, incomplete.hash), fake.tokenA),
  );
  expect(rejectReplay.status).toBe(200);
  expect(((await rejectReplay.json()) as { code: string }).code).toBe(
    "ALREADY_REJECTED",
  );
  expect(fake.brandState(fake.brandA)!.approvals.size).toBe(2);
});

test("browser cannot supply an actor, organization, run or alias hash", async () => {
  const fake = createFake();
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return Response.json({ id: crypto.randomUUID() });
  }) as unknown as typeof fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const hash = "a".repeat(64);
  const base = { brandId: fake.brandA, expectedDraftHash: hash };

  for (const body of [
    { ...base, decision: "approved", actorId: crypto.randomUUID() },
    { ...base, decision: "approved", organizationId: crypto.randomUUID() },
    { ...base, decision: "approved", workflowRunId: "run-a" },
    { ...base, decision: "approved", p_staged_by: crypto.randomUUID() },
    { ...base, decision: "approved", p_expected_draft_hash: hash },
    { ...base, decision: "approve" },
    { ...base, decision: "approved", expectedDraftHash: "A".repeat(64) },
    { brandId: fake.brandA, decision: "approved" },
  ]) {
    const response = await handler(decisionRequest(body, fake.tokenA));
    expect(response.status).toBe(422);
    expect(((await response.json()) as { code: string }).code).toBe(
      "INVALID_INPUT",
    );
  }
  const notJson = await handler(
    new Request(`${ORIGIN}${BRAND_DNA_DECISION_PATH}`, {
      method: "POST",
      headers: {
        Origin: ORIGIN,
        Authorization: `Bearer ${fake.tokenA}`,
        "Content-Type": "application/json",
      },
      body: "not json",
    }),
  );
  expect(notJson.status).toBe(422);
  expect(calls).toBe(0);
});

test("upstream failures answer unavailable without revealing details", async () => {
  const fake = createFake();
  const handler = brandDnaHandler(config, [ORIGIN]);
  fake.stage(fake.brandA, "run-a", completeProfile());
  globalThis.fetch = fake.fetch;

  fake.setAuthStatus(500);
  const authDown = await handler(snapshotRequest(fake.brandA, fake.tokenA));
  expect(authDown.status).toBe(503);
  expect(await authDown.json()).toEqual({ code: "UNAVAILABLE" });
  expect(fake.calls.map((call) => call.path)).toEqual(["/auth/v1/user"]);

  fake.setAuthStatus(null);
  fake.setRpcStatus(500);
  const rpcDown = await handler(snapshotRequest(fake.brandA, fake.tokenA));
  expect(rpcDown.status).toBe(503);
  expect(await rpcDown.json()).toEqual({ code: "UNAVAILABLE" });
  expect(fake.calls.at(-1)?.path).toBe("/rest/v1/rpc/get_brand_draft_snapshot");

  fake.setRpcStatus(null);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    return path === "/auth/v1/user"
      ? Response.json({ id: crypto.randomUUID() })
      : Response.json({ ok: false, code: "UNEXPECTED_CODE" });
  }) as unknown as typeof fetch;
  const unexpected = await handler(snapshotRequest(fake.brandA, fake.tokenA));
  expect(unexpected.status).toBe(503);
  expect(await unexpected.json()).toEqual({ code: "UNAVAILABLE" });
});

test("a redirected upstream never forwards the personal bearer to another server", async () => {
  let redirected = 0;
  const target = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch() {
      redirected++;
      return new Response("unexpected");
    },
  });
  const source = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch() {
      return Response.redirect(target.url.href, 307);
    },
  });
  try {
    const handler = brandDnaHandler({ ...config, url: source.url.origin }, [
      ORIGIN,
    ]);
    const response = await handler(
      snapshotRequest(crypto.randomUUID(), "personal-test-token"),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "UNAVAILABLE" });
    expect(redirected).toBe(0);
  } finally {
    source.stop(true);
    target.stop(true);
  }
});
