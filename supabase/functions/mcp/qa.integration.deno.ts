// Integration test against the existing disposable loopback iPix QA stack.
// Run with the local publishable key and fixture credentials, never hosted data.
import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { createRequestHandler } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
const password = Deno.env.get("IPIX_QA_FIXTURE_PASSWORD");
const resource = "http://127.0.0.1:8787/mcp";
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
Deno.test({
  name: "MCP denies first-party QA tokens and verifies both OAuth actors when required",
  ignore:
    Deno.env.get("IPIX_LOCAL_QA") !== "1" &&
    Deno.env.get("IPIX_QA_REQUIRE_OAUTH") !== "1",
  async fn() {
    assert(
      Deno.env.get("IPIX_LOCAL_QA") === "1" &&
        url === "http://127.0.0.1:56421" &&
        typeof key === "string" &&
        key.startsWith("sb_publishable_") &&
        password,
      "Refusing non-QA configuration",
    );
    const expectedClient = Deno.env.get("IPIX_QA_OAUTH_CLIENT_ID");
    const oauthPairs = ["A", "B"].map((label) => ({
      initial: Deno.env.get(`IPIX_QA_OAUTH_TOKEN_${label}`),
      refreshed: Deno.env.get(`IPIX_QA_OAUTH_REFRESHED_${label}`),
    }));
    const requireOAuth = Deno.env.get("IPIX_QA_REQUIRE_OAUTH") === "1";
    const hasOAuth =
      requireOAuth ||
      !!expectedClient ||
      oauthPairs.some(({ initial, refreshed }) => initial || refreshed);
    if (hasOAuth) {
      assert(
        expectedClient &&
          oauthPairs.every(({ initial, refreshed }) => initial && refreshed),
        "Both OAuth users and refreshed tokens required",
      );
    } else {
      console.log("Negative-only QA mode: signed OAuth certification NOT RUN");
    }
    Deno.env.set("MCP_RESOURCE_URL", resource);
    // Negative-only runs still need a valid configuration to test token denial.
    Deno.env.set(
      "MCP_ALLOWED_CLIENT_IDS",
      expectedClient || "qa-negative-only-client",
    );
    Deno.env.set("MCP_AUTH_ISSUER", `${url}/auth/v1`);
    const handler = createRequestHandler({ resourceServer: resource });
    let id = 0;
    async function call(
      method: string,
      params: Record<string, unknown> = {},
      token?: string,
    ) {
      const headers = new Headers({
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
      });
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const response = await handler(
        new Request(resource, {
          method: "POST",
          headers,
          body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
        }),
      );
      const content = await response.text();
      const text = content.startsWith("{")
        ? content
        : content
            .split("\n")
            .find((line) => line.startsWith("data: "))
            ?.slice(6);
      return {
        status: response.status,
        challenge: response.headers.get("WWW-Authenticate"),
        body: text ? JSON.parse(text) : null,
      };
    }
    const noAuth = await call("tools/list");
    assert(
      noAuth.status === 401 &&
        noAuth.challenge?.includes(
          `resource_metadata="${resource}/oauth-protected-resource"`,
        ),
      `No token: expected 401 with resource metadata, got ${noAuth.status}`,
    );
    const bad = await call("tools/list", {}, "invalid-token");
    assert(
      bad.status === 401 || bad.status === 403,
      `Invalid token accepted: ${bad.status}`,
    );
    const actors: {
      token: string;
      brand: string;
      id: string;
      approved: boolean;
    }[] = [];
    for (const email of [
      "ipi1084-owner-a@ipix.test",
      "ipi1084-orgb@ipix.test",
    ]) {
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      assert(!error && data.session, "QA fixture sign-in failed");
      const token = data.session.access_token;
      const list = await call("tools/list", {}, token);
      assert(
        list.status === 401 &&
          list.challenge?.includes('error="invalid_token"') &&
          list.challenge.includes(
            `resource_metadata="${resource}/oauth-protected-resource"`,
          ),
        "First-party token must be denied with a reauthorization challenge",
      );
      // Establish fixture truth separately via the user-scoped Data API.
      const { data: rows, error: readError } = await client
        .from("brands")
        .select("id,approved_profile_at")
        .limit(3);
      assert(!readError && rows?.length === 1, "Expected one QA fixture brand");
      actors.push({
        token,
        brand: rows[0].id,
        id: data.session.user.id,
        approved: rows[0].approved_profile_at !== null,
      });
    }
    assert(
      actors[0].brand !== actors[1].brand && actors[0].id !== actors[1].id,
      "Distinct QA users and brands required",
    );
    // Both QA users already exist. Check actual membership disclosure in both directions,
    // not only a predicate on the current user's row.
    for (const [actor, other] of [
      [actors[0], actors[1]],
      [actors[1], actors[0]],
    ]) {
      const scoped = createClient(url, key, {
        global: { headers: { Authorization: `Bearer ${actor.token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const own = await scoped.from("org_members").select("user_id");
      assert(
        !own.error &&
          own.data?.length === 1 &&
          own.data[0].user_id === actor.id,
        "Unexpected visible memberships",
      );
      const foreign = await scoped
        .from("org_members")
        .select("user_id")
        .eq("user_id", other.id);
      assert(
        !foreign.error && foreign.data?.length === 0,
        "Foreign membership exposed",
      );
    }
    if (hasOAuth) {
      assert(
        actors.some((actor) => actor.approved),
        "Approved QA brand required for the positive OAuth profile check",
      );
      for (const [index, pair] of oauthPairs.entries()) {
        for (const [phase, oauthToken] of Object.entries(pair)) {
          assert(oauthToken, "Missing required signed OAuth token");
          const actor = actors.at(index);
          const other = actors.at(1 - index);
          assert(actor && other, "Missing QA actor");
          const who = await call(
            "tools/call",
            { name: "whoami", arguments: {} },
            oauthToken,
          );
          assert(
            who.status === 200,
            "Resource-bound OAuth token required; issuer compatibility gate",
          );
          assert(
            who.body?.result?.structuredContent?.client_id === expectedClient &&
              who.body?.result?.structuredContent?.id === actor.id,
            "OAuth client or user identity mismatch",
          );
          const list = await call("tools/list", {}, oauthToken);
          const names = list.body?.result?.tools
            ?.map((t: { name: string }) => t.name)
            .sort();
          assert(
            list.status === 200 &&
              JSON.stringify(names) ===
                JSON.stringify([
                  "get_brand_profile",
                  "list_my_brands",
                  "whoami",
                ]),
            "Unexpected MCP tool list",
          );
          for (const name of ["list_campaigns", "list_shoots", "list_assets"]) {
            const reply = await call(
              "tools/call",
              {
                name,
                arguments: { limit: 3 },
              },
              oauthToken,
            );
            assert(
              reply.status === 200 &&
                (reply.body?.error || reply.body?.result?.isError),
              `Unsupported tool unexpectedly available: ${name}`,
            );
          }
          const own = await call(
            "tools/call",
            { name: "list_my_brands", arguments: { limit: 3 } },
            oauthToken,
          );
          assert(
            own.body?.result?.structuredContent?.brands?.length === 1 &&
              own.body.result.structuredContent.brands[0].id === actor.brand,
            "OAuth own brand not found",
          );
          const ownProfile = await call(
            "tools/call",
            { name: "get_brand_profile", arguments: { brand_id: actor.brand } },
            oauthToken,
          );
          if (actor.approved) {
            assert(
              ownProfile.body?.result?.structuredContent?.brand?.id ===
                actor.brand,
              "Own approved OAuth brand profile unavailable",
            );
          } else {
            assert(
              ownProfile.body?.result?.isError &&
                !ownProfile.body.result.structuredContent,
              "Unapproved OAuth brand profile leaked",
            );
          }
          const foreign = await call(
            "tools/call",
            { name: "get_brand_profile", arguments: { brand_id: other.brand } },
            oauthToken,
          );
          assert(
            foreign.body?.result?.isError &&
              !foreign.body.result.structuredContent,
            "OAuth foreign brand leaked",
          );
          console.log(
            `Actor ${
              index + 1
            }, ${phase}: verified MCP identity, roster and brand isolation PASS`,
          );
        }
      }
    }
    for (const actor of actors) {
      const denied = await call(
        "tools/call",
        {
          name: "get_brand_profile",
          arguments: { brand_id: actor.brand },
        },
        actor.token,
      );
      assert(
        denied.status === 401 &&
          denied.challenge?.includes('error="invalid_token"'),
        "First-party tool execution must be denied",
      );
    }
  },
});
