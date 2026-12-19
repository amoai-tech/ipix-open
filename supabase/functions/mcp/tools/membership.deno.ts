import { resolveMembership } from "./membership.ts";
import type { ToolContext } from "./types.ts";

const orgId = "10840000-0000-4000-8000-0000000000aa";

function context(result: { data: unknown; error: unknown }): ToolContext {
  const supabase = {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: () => Promise.resolve(result),
        }),
      }),
    }),
  };
  return {
    supabase,
    userClaims: {
      id: "10840000-0000-4000-8000-000000000001",
      role: "authenticated",
    },
    jwtClaims: {},
  } as unknown as ToolContext;
}

Deno.test("membership resolver accepts exactly one valid organization", async () => {
  const result = await resolveMembership(
    context({ data: [{ org_id: orgId }], error: null }),
  );
  if (!result.ok || result.orgId !== orgId)
    throw new Error("Expected membership");
});

Deno.test("membership resolver denies zero or multiple organizations", async () => {
  for (const data of [[], [{ org_id: orgId }, { org_id: orgId }]]) {
    const result = await resolveMembership(context({ data, error: null }));
    if (result.ok || result.reason !== "denied")
      throw new Error("Expected denied membership");
  }
});

Deno.test("membership resolver reports read failures distinctly", async () => {
  const result = await resolveMembership(
    context({ data: null, error: { message: "temporary" } }),
  );
  if (result.ok || result.reason !== "read_failed")
    throw new Error("Expected read failure");
});

Deno.test("membership resolver rejects a non-UUID organization", async () => {
  const result = await resolveMembership(
    context({ data: [{ org_id: "not-a-uuid" }], error: null }),
  );
  if (result.ok || result.reason !== "denied")
    throw new Error("Expected denied invalid membership");
});
