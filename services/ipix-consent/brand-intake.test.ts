import { expect, test } from "bun:test";
import { createOrResumeBrand } from "./brand-intake";
import type { Call } from "./person";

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
  const call: Call = (url, data) => {
    if (url.endsWith("/auth/v1/user"))
      return Promise.resolve(Response.json({ id: actor }));
    if (url.includes("/org_members?"))
      return Promise.resolve(
        Response.json(role === "viewer" ? [] : [{ org_id: org, role }]),
      );
    if (data) {
      if (row) return Promise.resolve(new Response(null, { status: 409 }));
      row = data;
      writes++;
      return Promise.resolve(new Response(null, { status: 201 }));
    }
    return Promise.resolve(Response.json(row ? [row] : []));
  };
  return { call, writes: () => writes };
}
test("same request creates once and resumes canonical row", async () => {
  const f = fixture();
  expect(
    await createOrResumeBrand(f.call, "https://example.com", input),
  ).toEqual({ id: input.id });
  expect(
    await createOrResumeBrand(f.call, "https://example.com", input),
  ).toEqual({ id: input.id });
  expect(f.writes()).toBe(1);
  await expect(
    createOrResumeBrand(f.call, "https://example.com", {
      ...input,
      name: "Changed",
    }),
  ).rejects.toThrow("INTAKE_CONFLICT");
});
test("viewer cannot write", async () => {
  const f = fixture("viewer");
  await expect(
    createOrResumeBrand(f.call, "https://example.com", input),
  ).rejects.toThrow("ORGANIZATION_SELECTION_REQUIRED");
  expect(f.writes()).toBe(0);
});
test("unsafe hints and injected organization are rejected before transport", async () => {
  const call: Call = () => Promise.reject(new Error("unexpected transport"));
  for (const website of [
    "http://127.0.0.1",
    "http://host.local",
    "file:///etc/passwd",
    "https://user:pass@maaji.com.co",
  ]) {
    await expect(
      createOrResumeBrand(call, "https://example.com", { ...input, website }),
    ).rejects.toThrow("INVALID_INPUT");
  }
  await expect(
    createOrResumeBrand(call, "https://example.com", { ...input, org_id: org }),
  ).rejects.toThrow();
});

test("international and fully qualified public domains are accepted", async () => {
  for (const website of ["https://пример.рф/", "https://maaji.com.co./"]) {
    const f = fixture();
    expect(
      await createOrResumeBrand(f.call, "https://example.com", {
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
    const call: Call = (url, data) => {
      const current = url.includes("/auth/")
        ? "auth"
        : url.includes("/org_members?")
          ? "org_members"
          : data
            ? "insert"
            : "read";
      return current === stage
        ? Promise.resolve(new Response(null, { status }))
        : f.call(url, data);
    };
    await expect(
      createOrResumeBrand(call, "https://example.com", input),
    ).rejects.toThrow(expected);
  }
});
