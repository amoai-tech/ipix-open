import type { SupabaseContext } from "npm:@supabase/server@1";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";

// Tools receive the user-scoped client and verified identity built by
// withSupabase({ auth: "user" }) in handler.ts. This type documents that
// boundary; it does not itself construct or prove the scoping.
export type ToolContext = {
  supabase: SupabaseClient;
  userClaims: NonNullable<SupabaseContext["userClaims"]>;
  jwtClaims: NonNullable<SupabaseContext["jwtClaims"]>;
};
