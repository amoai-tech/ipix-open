import { afterEach, expect, test } from "bun:test";
import { BRAND_DNA_DECISION_PATH, brandDnaHandler } from "./brand-dna";
import {
  approveBody,
  completeProfile,
  config,
  createFake,
  decisionRequest,
  incompleteProfile,
  lastCall,
  ORIGIN,
  type Receipt,
  rejectBody,
  rpcPaths,
  snapshotRequest,
  stateOf,
} from "./brand-dna.test-fixtures";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("approval binds the exact hash and returns the database receipt", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const first = fake.stage(fake.brandA, "run-a", completeProfile());

  const wrongHash = await handler(
    decisionRequest(approveBody(fake.brandA, "0".repeat(64)), fake.tokenA),
  );
  expect(wrongHash.status).toBe(409);
  expect(await wrongHash.json()).toEqual({ ok: false, code: "STALE_DRAFT" });
  expect(lastCall(fake.calls).body).toEqual({
    p_brand_id: fake.brandA,
    p_expected_draft_hash: "0".repeat(64),
  });
  expect(stateOf(fake, fake.brandA).approved).toBeNull();

  const approved = await handler(
    decisionRequest(approveBody(fake.brandA, first.hash), fake.tokenA),
  );
  expect(approved.status).toBe(200);
  const receipt = (await approved.json()) as Receipt;
  expect(receipt).toMatchObject({
    ok: true,
    code: "APPROVED",
    revision: 1,
    draftHash: first.hash,
  });
  expect(receipt.approvalId).toMatch(/^[0-9a-f-]{36}$/);
  expect(lastCall(fake.calls).body).toEqual({
    p_brand_id: fake.brandA,
    p_expected_draft_hash: first.hash,
  });
});

test("same-decision replay is idempotent and an opposite decision conflicts", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const first = fake.stage(fake.brandA, "run-a", completeProfile());
  const approved = await handler(
    decisionRequest(approveBody(fake.brandA, first.hash), fake.tokenA),
  );
  const receipt = (await approved.json()) as Receipt;

  // Pressing the same decision again (or retrying after a lost answer) is the same approval.
  const replay = await handler(
    decisionRequest(approveBody(fake.brandA, first.hash), fake.tokenA),
  );
  expect(replay.status).toBe(200);
  expect(await replay.json()).toEqual({ ...receipt, code: "ALREADY_APPROVED" });
  expect(stateOf(fake, fake.brandA).approvals.size).toBe(1);

  const opposite = await handler(
    decisionRequest(rejectBody(fake.brandA, first.hash), fake.tokenA),
  );
  expect(opposite.status).toBe(409);
  expect(await opposite.json()).toEqual({
    ok: false,
    code: "DECISION_FINALIZED",
  });
});

test("an older approved revision replays as itself while a newer draft is pending", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const first = fake.stage(fake.brandA, "run-a", completeProfile());
  const approved = await handler(
    decisionRequest(approveBody(fake.brandA, first.hash), fake.tokenA),
  );
  const receipt = (await approved.json()) as Receipt;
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
});

test("an older undecided revision is stale once a newer revision exists", async () => {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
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
  expect(stateOf(fake, fake.brandB).approved).toBeNull();
});

async function approvedThenIncomplete() {
  const fake = createFake();
  globalThis.fetch = fake.fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const approvedFirst = fake.stage(fake.brandA, "run-a", completeProfile());
  const approved = await handler(
    decisionRequest(approveBody(fake.brandA, approvedFirst.hash), fake.tokenA),
  );
  expect(approved.status).toBe(200);
  const before = structuredClone(stateOf(fake, fake.brandA).approved);
  const incomplete = fake.stage(fake.brandA, "run-b", incompleteProfile());
  return { fake, handler, incomplete, before };
}

test("incomplete draft cannot be approved and touches no approved Brand DNA", async () => {
  const { fake, handler, incomplete, before } = await approvedThenIncomplete();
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
  expect(stateOf(fake, fake.brandA).approved).toEqual(before);
  expect(stateOf(fake, fake.brandA).approvals.size).toBe(1);
  expect(rpcPaths(fake.calls)).toEqual([
    "/rest/v1/rpc/approve_brand_intelligence_draft",
    "/rest/v1/rpc/get_brand_draft_snapshot",
    "/rest/v1/rpc/approve_brand_intelligence_draft",
  ]);
});

test("rejecting an incomplete draft writes no approved profile or score", async () => {
  const { fake, handler, incomplete, before } = await approvedThenIncomplete();
  const reject = await handler(
    decisionRequest(rejectBody(fake.brandA, incomplete.hash), fake.tokenA),
  );
  expect(reject.status).toBe(200);
  const rejected = (await reject.json()) as Receipt;
  expect(rejected).toMatchObject({
    ok: true,
    code: "REJECTED",
    revision: 2,
    draftHash: incomplete.hash,
  });
  // Rejection recorded the human decision, changed no approved Brand DNA and wrote no score row.
  expect(stateOf(fake, fake.brandA).approved).toEqual(before);
  expect(stateOf(fake, fake.brandA).approvals.size).toBe(2);
  expect(lastCall(fake.calls).body).toEqual({
    p_brand_id: fake.brandA,
    p_expected_draft_hash: incomplete.hash,
  });
  expect(rpcPaths(fake.calls)).toEqual([
    "/rest/v1/rpc/approve_brand_intelligence_draft",
    "/rest/v1/rpc/reject_brand_intelligence_draft",
  ]);

  const rejectReplay = await handler(
    decisionRequest(rejectBody(fake.brandA, incomplete.hash), fake.tokenA),
  );
  expect(rejectReplay.status).toBe(200);
  expect(((await rejectReplay.json()) as { code: string }).code).toBe(
    "ALREADY_REJECTED",
  );
  expect(stateOf(fake, fake.brandA).approvals.size).toBe(2);
});

function invalidDecisionBodies(brandId: string, hash: string) {
  return [
    {
      brandId,
      expectedDraftHash: hash,
      decision: "approved",
      actorId: crypto.randomUUID(),
    },
    {
      brandId,
      expectedDraftHash: hash,
      decision: "approved",
      organizationId: crypto.randomUUID(),
    },
    {
      brandId,
      expectedDraftHash: hash,
      decision: "approved",
      workflowRunId: "run-a",
    },
    {
      brandId,
      expectedDraftHash: hash,
      decision: "approved",
      p_staged_by: crypto.randomUUID(),
    },
    {
      brandId,
      expectedDraftHash: hash,
      decision: "approved",
      p_expected_draft_hash: hash,
    },
    { brandId, expectedDraftHash: hash, decision: "approve" },
    { brandId, expectedDraftHash: hash.toUpperCase(), decision: "approved" },
    { brandId, decision: "approved" },
  ];
}

test("browser cannot supply an actor, organization, run or alias hash", async () => {
  const fake = createFake();
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.resolve(Response.json({ id: crypto.randomUUID() }));
  }) as unknown as typeof fetch;
  const handler = brandDnaHandler(config, [ORIGIN]);
  const hash = "a".repeat(64);

  for (const body of invalidDecisionBodies(fake.brandA, hash)) {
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
  expect(lastCall(fake.calls).path).toBe(
    "/rest/v1/rpc/get_brand_draft_snapshot",
  );

  fake.setRpcStatus(null);
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    return Promise.resolve(
      path === "/auth/v1/user"
        ? Response.json({ id: crypto.randomUUID() })
        : Response.json({ ok: false, code: "UNEXPECTED_CODE" }),
    );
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
