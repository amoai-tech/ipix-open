import { z } from "npm:zod@4.4.3";
import type { ToolContext } from "./types.ts";

export type MembershipResult =
  | { ok: true; orgId: string }
  | { ok: false; reason: "denied" | "read_failed" };

// The canonical schema allows one current organization per user. The membership
// row is the tenant boundary; RLS scopes every brand row to that organization.
export async function resolveMembership({
  supabase,
  userClaims,
}: ToolContext): Promise<MembershipResult> {
  if (userClaims.role !== "authenticated" || !userClaims.id)
    return { ok: false, reason: "denied" };
  const { data, error } = await supabase
    .from("org_members")
    .select("org_id")
    .eq("user_id", userClaims.id)
    .limit(2);
  if (error) {
    console.error("MCP membership lookup failed");
    return { ok: false, reason: "read_failed" };
  }
  if (data?.length !== 1) return { ok: false, reason: "denied" };
  return z.uuid().safeParse(data[0].org_id).success
    ? { ok: true, orgId: data[0].org_id as string }
    : { ok: false, reason: "denied" };
}
