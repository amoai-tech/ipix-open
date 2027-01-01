import { afterEach, expect, test } from "bun:test";
import {
  BRAND_DNA_DECISION_PATH,
  BRAND_DNA_PATH,
  brandDnaHandler,
} from "./brand-dna";
import {
  approveBody,
  callAt,
  completeProfile,
  config,
  createFake,
  decisionRequest,
  ORIGIN,
  PUBLISHABLE,
  snapshotRequest,
  stateOf,
} from "./brand-dna.test-fixtures";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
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

test("origin and CORS checks allow only the exact origin and send no credentials", async () => {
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
  expect(fake.calls).toEqual([]);
});

test("wrong methods and unknown paths answer without contacting Supabase", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);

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

  const unknown = await handler(
    new Request(`${ORIGIN}/oauth/brand-dna/other`, {
      method: "GET",
      headers: { Origin: ORIGIN },
    }),
  );
  expect(unknown.status).toBe(404);
  expect(fake.calls).toEqual([]);
});

test("app tokens, missing bearer and invalid tokens never read a draft or decide", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const draft = fake.stage(fake.brandA, "run-a", completeProfile());

  for (const handlerCall of [
    () => handler(snapshotRequest(fake.brandA, fake.appToken)),
    () =>
      handler(
        decisionRequest(approveBody(fake.brandA, draft.hash), fake.appToken),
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
    snapshotRequest(fake.brandA, "not-a-valid-access-token"),
  );
  expect(invalid.status).toBe(401);
  expect(await invalid.json()).toEqual({ code: "UNAUTHENTICATED" });
  // Only Supabase Auth was asked; no draft RPC ran.
  expect(fake.calls.map((call) => call.path)).toEqual(["/auth/v1/user"]);
  expect(callAt(fake.calls, 0).authorization).toStartWith("Bearer ");
});

function expectOnlyFixedUpstreamPaths(fake: ReturnType<typeof createFake>) {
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
  expect(callAt(fake.calls, 1).authorization).toBe(`Bearer ${fake.tokenA}`);
  expect(callAt(fake.calls, 1).body).toEqual({ p_brand_id: fake.brandA });
}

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
  expectOnlyFixedUpstreamPaths(fake);
});

test("invalid brand input is refused before any upstream call", async () => {
  const fake = createFake();
  const calls: string[] = [];
  globalThis.fetch = ((input: RequestInfo | URL) => {
    calls.push(String(input));
    return Promise.resolve(Response.json({ id: crypto.randomUUID() }));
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
  const state = stateOf(fake, fake.brandA);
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
