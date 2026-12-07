import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import type { Database } from "../../../../supabase/database.types";
import { requireOAuthEnvironment } from "./environment";

// Keep this session separate from OpenBot Better Auth. QA only until the identity
// and workspace-isolation gates pass. Never accept a secret/service-role key.
let client: SupabaseClient<Database> | undefined;
export function createClient() {
  const { url, key } = requireOAuthEnvironment();
  client ??= createSupabaseClient<Database>(url, key, {
    auth: { storageKey: "ipix-qa-oauth-session", flowType: "pkce" },
  });
  return client;
}
