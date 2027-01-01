// Shared local fixtures for the Brand DNA review/decision gateway tests. The fake upstream models
// the documented Auth + RPC contract; real database behavior is covered by supabase/tests/.
import { createHash } from "node:crypto";
import { BRAND_DNA_DECISION_PATH, BRAND_DNA_PATH } from "./brand-dna";

export const ORIGIN = "https://openbot.example.test";
export const UPSTREAM = "https://project.supabase.co";
export const PUBLISHABLE = "sb_publishable_test";
export const config = {
  url: UPSTREAM,
  key: PUBLISHABLE,
  allowedRedirectOrigins: [],
};

export type Role = "owner" | "editor" | "viewer";
export type Profile = Record<string, unknown>;
export type ScoreRow = Record<string, unknown>;
export type Draft = {
  revision: number;
  runId: string;
  hash: string;
  profile: Profile;
  scores: ScoreRow[];
};
type Approval = { id: string; decision: "approved" | "rejected" };
export type BrandState = {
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
export type Call = {
  method: string;
  path: string;
  authorization: string | null;
  apikey: string | null;
  redirect: RequestRedirect | undefined;
  body: Record<string, unknown> | undefined;
};
export type Receipt = {
  ok: boolean;
  code: string;
  approvalId: string;
  revision: number;
  draftHash: string;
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

export function completeProfile(overrides: Profile = {}): Profile {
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

export function scoreRows(): ScoreRow[] {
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

export function incompleteProfile(): Profile {
  const profile: Profile = structuredClone(completeProfile());
  delete profile.tagline;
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
export function createFake() {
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

  function authResponse(
    token: string | undefined,
    method: string,
  ): Response | null {
    if (method !== "GET") return null;
    if (authStatus) return new Response(null, { status: authStatus });
    const member = token ? members.get(token) : undefined;
    return member
      ? Response.json({ id: member.id })
      : new Response(null, { status: 401 });
  }

  function rpcResponse(
    name: string,
    token: string | undefined,
    body: Record<string, unknown> | undefined,
  ): Response {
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
  }

  function respond(input: RequestInfo | URL, init?: RequestInit): Response {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const headers = new Headers(init?.headers);
    const method = init?.method ?? "GET";
    const body =
      method === "GET"
        ? undefined
        : (JSON.parse(String(init?.body)) as Record<string, unknown>);
    const token = /^Bearer (\S+)$/i.exec(
      headers.get("authorization") ?? "",
    )?.[1];
    calls.push({
      method,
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
    if (url.pathname === "/auth/v1/user") return authResponse(token, method);
    const name = url.pathname.startsWith("/rest/v1/rpc/")
      ? url.pathname.slice("/rest/v1/rpc/".length)
      : "";
    if (!name) throw new Error(`Unexpected upstream path ${url.pathname}`);
    return rpcResponse(name, token, body);
  }

  return {
    fetch: ((input: RequestInfo | URL, init?: RequestInit) =>
      Promise.resolve(respond(input, init))) as unknown as typeof fetch,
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

export type Fake = ReturnType<typeof createFake>;

export function stateOf(fake: Fake, brandId: string): BrandState {
  const state = fake.brandState(brandId);
  if (!state) throw new Error("Unknown fake brand");
  return state;
}

export function draftAt(fake: Fake, brandId: string, index: number): Draft {
  const draft = stateOf(fake, brandId).drafts.at(index);
  if (!draft) throw new Error("Missing fake draft");
  return draft;
}

export function callAt(calls: readonly Call[], index: number): Call {
  const call = calls.at(index);
  if (!call) throw new Error("Missing recorded call");
  return call;
}

export function lastCall(calls: readonly Call[]): Call {
  const call = calls.at(-1);
  if (!call) throw new Error("No recorded calls");
  return call;
}

export function rpcPaths(calls: readonly Call[]): string[] {
  return calls
    .filter((call) => call.path.startsWith("/rest/v1/rpc/"))
    .map((call) => call.path);
}

export function snapshotRequest(
  brandId: string,
  token = "",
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

export function decisionRequest(
  body: unknown,
  token = "",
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

export const approveBody = (brandId: string, hash: string) => ({
  brandId,
  expectedDraftHash: hash,
  decision: "approved" as const,
});

export const rejectBody = (brandId: string, hash: string) => ({
  brandId,
  expectedDraftHash: hash,
  decision: "rejected" as const,
});
