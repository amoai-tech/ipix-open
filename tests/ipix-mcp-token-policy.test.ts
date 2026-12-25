import { expect, test } from "bun:test";
import { acceptsMcpToken } from "../supabase/functions/mcp/policy";

const resource = "https://example.supabase.co/functions/v1/mcp";
const claims = {
  aud: ["authenticated", resource],
  role: "authenticated",
  is_anonymous: false,
  client_id: "openbot",
};

test("only an app token addressed to this server is accepted", () => {
  expect(acceptsMcpToken(claims, resource)).toBe(true);
  for (const change of [
    { aud: "authenticated" },
    { aud: resource },
    { aud: ["authenticated", `${resource}/other`] },
    { client_id: undefined },
    { role: "anon" },
    { is_anonymous: true },
    { is_anonymous: undefined },
  ]) {
    expect(acceptsMcpToken({ ...claims, ...change }, resource)).toBe(false);
  }
  expect(acceptsMcpToken(claims, "")).toBe(false);
});
