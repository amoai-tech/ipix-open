import type { McpServer } from "npm:@modelcontextprotocol/server@2.6.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";

export const READ_FAILED = "Unable to read authorized records.";

export const failed = (text: string) => ({
  isError: true,
  content: [{ type: "text" as const, text }],
});

/** One organization per person; the membership row is the company boundary and RLS repeats it. */
export async function companyOf(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("org_members")
    .select("org_id")
    .eq("user_id", userId)
    .limit(2);
  if (error) return { refusal: failed(READ_FAILED) };
  if (data.length !== 1) {
    return { refusal: failed("Current organization membership required.") };
  }
  return { id: data[0].org_id as string };
}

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
      const company = await companyOf(supabase, userId);
      if (company.refusal) return company.refusal;
      // Basics only: approved Brand DNA goes out with draft_shoot_plan, and research drafts never leave.
      const { data, error, count } = await supabase
        .from("brands")
        .select(
          "id,name,brand_url,instagram_handle,intake_status,approved_profile_at,approved_profile_version",
          { count: "exact" },
        )
        .eq("org_id", company.id)
        .order("name")
        .limit(50);
      if (error) return failed(READ_FAILED);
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
