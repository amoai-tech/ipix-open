// ci-reads: supabase/functions/mcp/deno.json, agent-mastra/package.json, services/ipix-consent/package.json
import { expect, test } from "bun:test";
import {
  acceptsMcpToken,
  sessionFailureStatus,
} from "../supabase/functions/mcp/policy";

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

test("an Auth outage is not reported as a revoked token", () => {
  for (const status of [400, 401, 403]) {
    expect(sessionFailureStatus(status)).toBe(401);
  }
  for (const status of [undefined, 0, 429, 500, 503]) {
    expect(sessionFailureStatus(status)).toBe(503);
  }
});

test("the drafting tool, the consent service and the Planner use one version of zod", async () => {
  const load = (path: string) =>
    Bun.file(`${import.meta.dir}/../${path}`).json();
  const mcp = await load("supabase/functions/mcp/deno.json");
  const planner = await load("agent-mastra/package.json");
  const consent = await load("services/ipix-consent/package.json");
  expect(mcp.imports.zod).toBe(`npm:zod@${planner.dependencies.zod}`);
  expect(consent.dependencies.zod).toBe(planner.dependencies.zod);
});
