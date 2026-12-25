import type { McpServer } from "npm:@modelcontextprotocol/server@2.0.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";

const failed = (text: string) => ({
  isError: true,
  content: [{ type: "text" as const, text }],
});

export function registerBrandTool(
  server: McpServer,
  supabase: SupabaseClient,
  userId: string,
): void {
  server.registerTool(
    "show_brand_profile",
    {
      description:
        "Show the signed-in person's company brands: name, website, Instagram and whether each profile has been approved.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async () => {
      // One organization per person; the membership row is the company boundary and RLS repeats it.
      const member = await supabase
        .from("org_members")
        .select("org_id")
        .eq("user_id", userId)
        .limit(2)
        .abortSignal(AbortSignal.timeout(10_000));
      if (member.error) return failed("Unable to read authorized records.");
      if (member.data.length !== 1) {
        return failed("Current organization membership required.");
      }
      // Profile contents are left out until an approved format exists; drafts never leave.
      const { data, error, count } = await supabase
        .from("brands")
        .select(
          "name,brand_url,instagram_handle,intake_status,approved_profile_at,approved_profile_version",
          { count: "exact" },
        )
        .eq("org_id", member.data[0].org_id)
        .order("name")
        .limit(50)
        .abortSignal(AbortSignal.timeout(10_000));
      if (error) return failed("Unable to read authorized records.");
      const notes = [];
      if (!data.length) notes.push("Your company has no brands yet.");
      else if (!data.some((brand) => brand.approved_profile_at)) {
        notes.push(
          "No brand profile has been approved yet. Only these basics are available.",
        );
      }
      if (count && count > data.length) {
        notes.push(`Showing ${data.length} of ${count} brands.`);
      }
      const result = { brands: data, note: notes.join(" ") || undefined };
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
        structuredContent: result,
      };
    },
  );
}
