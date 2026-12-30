import { expect, test } from "bun:test";
import type { IntakeCall } from "./brand-intake";
import { createOrResumeBrand } from "./brand-intake";

const actor = crypto.randomUUID();
const org = crypto.randomUUID();
const input = {
  id: crypto.randomUUID(),
  name: "Maaji",
  website: "https://maaji.com.co/",
};
function fixture(role = "owner") {
  let row: Record<string, unknown> | undefined;
  let writes = 0;
  const call: IntakeCall = (operation) => {
    if (operation.kind === "auth")
      return Promise.resolve(Response.json({ id: actor }));
    if (operation.kind === "memberships")
      return Promise.resolve(
        Response.json(role === "viewer" ? [] : [{ org_id: org, role }]),
      );
    if (operation.kind === "create") {
      if (row) return Promise.resolve(new Response(null, { status: 409 }));
      row = operation.data;
      writes++;
      return Promise.resolve(new Response(null, { status: 201 }));
    }
    return Promise.resolve(Response.json(row ? [row] : []));
  };
  return { call, writes: () => writes };
}
test("same request creates once and resumes canonical row", async () => {
  const f = fixture();
  expect(await createOrResumeBrand(f.call, input)).toEqual({ id: input.id });
  expect(await createOrResumeBrand(f.call, input)).toEqual({ id: input.id });
  expect(f.writes()).toBe(1);
  await expect(
    createOrResumeBrand(f.call, {
      ...input,
      name: "Changed",
    }),
  ).rejects.toThrow("INTAKE_CONFLICT");
});
test("viewer cannot write", async () => {
  const f = fixture("viewer");
  await expect(createOrResumeBrand(f.call, input)).rejects.toThrow(
    "ORGANIZATION_SELECTION_REQUIRED",
  );
  expect(f.writes()).toBe(0);
});
test("unsafe hints and injected organization are rejected before transport", async () => {
  let calls = 0;
  const call: IntakeCall = () => {
    calls++;
    return Promise.reject(new Error("unexpected transport"));
  };
  for (const website of [
    "http://127.0.0.1",
    "http://host.local",
    "file:///etc/passwd",
    "https://user:pass@maaji.com.co",
  ]) {
    await expect(
      createOrResumeBrand(call, { ...input, website }),
    ).rejects.toThrow("INVALID_INPUT");
  }
  await expect(
    createOrResumeBrand(call, { ...input, org_id: org }),
  ).rejects.toThrow("INVALID_INPUT");
  expect(calls).toBe(0);
});

test("international and fully qualified public domains are accepted", async () => {
  for (const website of ["https://пример.рф/", "https://maaji.com.co./"]) {
    const f = fixture();
    expect(
      await createOrResumeBrand(f.call, {
        ...input,
        website,
      }),
    ).toEqual({ id: input.id });
  }
});

test("upstream errors preserve authentication and availability semantics", async () => {
  for (const [stage, status, expected] of [
    ["auth", 400, "UNAUTHENTICATED"],
    ["auth", 503, "UNAVAILABLE"],
    ["org_members", 401, "UNAUTHENTICATED"],
    ["org_members", 503, "UNAVAILABLE"],
    ["insert", 403, "FORBIDDEN"],
    ["insert", 400, "UNAVAILABLE"],
    ["insert", 500, "UNAVAILABLE"],
    ["read", 401, "UNAUTHENTICATED"],
    ["read", 503, "UNAVAILABLE"],
  ] as const) {
    const f = fixture();
    const call: IntakeCall = (operation) => {
      const current =
        operation.kind === "auth"
          ? "auth"
          : operation.kind === "memberships"
            ? "org_members"
            : operation.kind === "create"
              ? "insert"
              : "read";
      return current === stage
        ? Promise.resolve(new Response(null, { status }))
        : f.call(operation);
    };
    await expect(createOrResumeBrand(call, input)).rejects.toThrow(expected);
  }
});

test("explicit company selection requires current owner or editor membership", async () => {
  const other = crypto.randomUUID();
  const f = fixture();
  const call: IntakeCall = (operation) =>
    operation.kind === "memberships"
      ? Promise.resolve(
          Response.json([
            { org_id: org, role: "owner" },
            { org_id: other, role: "editor" },
          ]),
        )
      : f.call(operation);
  await expect(createOrResumeBrand(call, input)).rejects.toThrow(
    "ORGANIZATION_SELECTION_REQUIRED",
  );
  await expect(
    createOrResumeBrand(call, {
      ...input,
      organizationId: crypto.randomUUID(),
    }),
  ).rejects.toThrow("FORBIDDEN");
  expect(f.writes()).toBe(0);
  expect(
    await createOrResumeBrand(call, {
      ...input,
      organizationId: other.toUpperCase(),
    }),
  ).toEqual({ id: input.id });
  expect(
    await createOrResumeBrand(call, { ...input, organizationId: other }),
  ).toEqual({ id: input.id });
  await expect(
    createOrResumeBrand(call, { ...input, organizationId: org }),
  ).rejects.toThrow("INTAKE_CONFLICT");
  expect(f.writes()).toBe(1);
  await expect(
    createOrResumeBrand(fixture("viewer").call, {
      ...input,
      organizationId: other,
    }),
  ).rejects.toThrow("FORBIDDEN");
});

test("readback must match the requested brand even for the same owner", async () => {
  const f = fixture();
  const call: IntakeCall = (op) =>
    op.kind === "read"
      ? Promise.resolve(
          Response.json([
            {
              id: crypto.randomUUID(),
              user_id: actor,
              org_id: org,
              name: input.name,
              brand_url: input.website,
            },
          ]),
        )
      : f.call(op);
  await expect(createOrResumeBrand(call, input)).rejects.toThrow(
    "INTAKE_CONFLICT",
  );
});
