import type { McpServer } from "npm:@modelcontextprotocol/server@2.0.0";
import { z } from "npm:zod@4.4.3";
import { resolveMembership } from "./membership.ts";
import { errorResult, jsonResult } from "./result.ts";
import type { ToolContext } from "./types.ts";

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
};
const page = z
  .object({ limit: z.number().int().min(1).max(50).default(20) })
  .strict();
const profile = z.object({ brand_id: z.uuid() }).strict();
const brandFields =
  "id,name,brand_url,intake_status,approved_profile_at,approved_profile_version";
const readFailed = () => errorResult("Unable to read authorized records.");
const denied = () => errorResult("Current organization membership required.");

export function registerFashionTools(
  server: McpServer,
  context: ToolContext,
): void {
  const { supabase } = context;
  server.registerTool(
    "list_my_brands",
    {
      description:
        "List brands the signed-in user is authorized to read in their current organization.",
      inputSchema: page,
      annotations: readOnly,
    },
    async ({ limit }) => {
      const membership = await resolveMembership(context);
      if (!membership.ok)
        return membership.reason === "read_failed" ? readFailed() : denied();
      const { data, error } = await supabase
        .from("brands")
        .select(brandFields)
        .eq("org_id", membership.orgId)
        .order("id")
        .limit(limit);
      return error ? readFailed() : jsonResult({ brands: data });
    },
  );
  server.registerTool(
    "get_brand_profile",
    {
      description:
        "Read the authorized organization's approved brand profile summary and approval metadata. Draft AI profile fields and private fields are not projected.",
      inputSchema: profile,
      annotations: readOnly,
    },
    async ({ brand_id }) => {
      const membership = await resolveMembership(context);
      if (!membership.ok)
        return membership.reason === "read_failed" ? readFailed() : denied();
      const { data, error } = await supabase
        .from("brands")
        .select(brandFields)
        .eq("org_id", membership.orgId)
        .eq("id", brand_id)
        .not("approved_profile_at", "is", null)
        .maybeSingle();
      return error
        ? readFailed()
        : data
          ? jsonResult({ brand: data })
          : errorResult("Brand not available.");
    },
  );
  // Campaigns, legacy bookings and assets are not present in the Core business schema.
  // Their canonical readers belong to the later domain packages.
}
