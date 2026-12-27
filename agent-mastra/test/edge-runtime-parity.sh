#!/usr/bin/env bash
# Runs the planning rules in the Supabase Edge Runtime, behind an MCP server, and checks that they
# give the same plans as in Bun. Made-up data, no sign-in, local only. Needs Docker and Bun.
# Usage: bash agent-mastra/test/edge-runtime-parity.sh [checkout to compare with; default this one]
set -euo pipefail
new=$(cd "$(dirname "$0")/../.." && pwd) rules=agent-mastra/src/mastra/ipix
old=$(realpath "${1:-$new}")
# The versions the brand connector and the Planner use, so this follows their upgrades.
sdk=$(sed -n 's/.*"npm:\(@modelcontextprotocol\/server@[^"]*\)".*/\1/p' "$new/supabase/functions/mcp/tool.ts")
zod=$(bun -p 'require(process.argv[1]).dependencies.zod' "$new/agent-mastra/package.json")
[ -n "$sdk" ] && [ -n "$zod" ]
work=$(mktemp -d); name="planner-trial-$$"; port=${PORT:-19128}
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
mkdir -p "$work/fn/main" "$work/fn/plan"
bun build "$new/$rules/compose-shoot-plan.ts" --target=browser --format=esm --minify --outfile="$work/fn/plan/rules.js" >/dev/null
echo "rules bundle: $(gzip -c "$work/fn/plan/rules.js" | wc -c) bytes compressed; $sdk; zod $zod"
if grep -q "@mastra" "$work/fn/plan/rules.js"; then echo "The rules import Mastra again" >&2; exit 1; fi

cat >"$work/fn/main/index.ts" <<'TS'
Deno.serve(async (req) => {
  const worker = await EdgeRuntime.userWorkers.create({
    servicePath: "/fn/plan", memoryLimitMb: 256, workerTimeoutMs: 400_000,
    cpuTimeSoftLimitMs: 2_000, cpuTimeHardLimitMs: 2_000,
    noModuleCache: false, envVars: [], forceCreate: false,
  });
  return worker.fetch(req);
});
TS
cat >"$work/refs.ts" <<'TS'
export const refs = (n: number, fits: string[], bad = false) =>
  Array.from({ length: n }, (_, i) => ({
    id: bad && i === n - 1 ? "nope" : `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    angle: `Angle ${i % 7}`, description: `Shot ${i}`, channelFit: [fits[i % fits.length]],
  }));
TS
cp "$work/refs.ts" "$work/fn/plan/refs.ts"
cat >"$work/fn/plan/index.ts" <<'TS'
import { createMcpHandler, McpServer } from "npm:SDK_VERSION";
import { z } from "npm:zod@ZOD_VERSION";
import { composeShootPlan } from "./rules.js";
import { refs } from "./refs.ts";
Deno.serve((req) =>
  createMcpHandler(() => {
    const server = new McpServer({ name: "trial", version: "1.0.0" });
    server.registerTool("plan", {
      description: "Trial",
      inputSchema: z.object({ request: z.any(), count: z.number(), fits: z.array(z.string()), bad: z.boolean(), origin: z.string() }),
    }, async ({ request, count, fits, bad, origin }) => {
      try {
        const plan = await composeShootPlan(request, {
          loadChannelSpecs: () => Promise.resolve(new Map()),
          loadTrustedShotReferences: () => Promise.resolve(refs(count, fits, bad)),
        }, origin);
        return { content: [{ type: "text", text: `ok ${JSON.stringify(plan)}` }] };
      } catch (error) {
        return { isError: true, content: [{ type: "text", text: `refused ${error.message}` }] };
      }
    });
    return server;
  }).fetch(req));
TS
sed -i.bak "s|SDK_VERSION|$sdk|; s|ZOD_VERSION|$zod|" "$work/fn/plan/index.ts"

cat >"$work/compare.ts" <<'TS'
import { refs } from "./refs.ts";
const [old, next, url] = process.argv.slice(2);
const { composeShootPlan } = await import(`${old}/compose-shoot-plan.ts`);
const { ChannelSchema, ShootTypeSchema } = await import(`${next}/planning.ts`);
const channels: string[] = ChannelSchema.options, types: string[] = ShootTypeSchema.options;
const fits = ["shopify_pdp", ...channels];
type Case = { request: any; count: number; bad: boolean; origin: string };
const before = async (c: Case) => {
  try {
    return `ok ${JSON.stringify(await composeShootPlan(c.request, {
      loadChannelSpecs: async () => new Map(),
      loadTrustedShotReferences: async () => refs(c.count, fits, c.bad),
    }, c.origin))}`;
  } catch (error: any) { return `refused ${error.message}`; }
};
const times: number[] = [];
const after = async (c: Case) => {
  const start = performance.now();
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "plan", arguments: { ...c, fits } } }),
  });
  const text = await res.text();
  times.push(performance.now() - start);
  const data = text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data: {"))?.slice(6);
  const body = JSON.parse(data ?? "{}");
  if (!body.result) throw new Error(`MCP call failed: ${res.status} ${text.slice(0, 300)}`);
  return body.result.content[0].text as string;
};
const extras = [{}, { shootDays: 2, crewCount: 4, studioType: "location", currency: "USD", productNames: ["A", "B"], styleKeywords: ["motion"] },
  { shootDays: 1, crewCount: 2, studioType: "rental", currency: "USD", budgetCeiling: 500, objective: "Launch" },
  { currency: "EUR", crewCount: 2, shootDays: 1 }, { budgetCeiling: 10 }, { shootDays: -1 }];
const cases: Case[] = [];
for (const list of [...channels.map((c) => [c]), channels.slice(0, 3), channels])
  for (const shootType of [undefined, ...types])
    for (const extra of extras)
      for (const origin of ["operator", "model"])
        cases.push({ request: { channels: list, shootType, ...extra }, count: fits.length, bad: false, origin });
const base = { channels: [channels[0]], shootType: types[0], crewCount: 2, studioType: "rental", shootDays: 1, currency: "USD" };
for (const count of [0, 1, 199, 200]) cases.push({ request: base, count, bad: false, origin: "operator" });
cases.push({ request: base, count: 3, bad: true, origin: "operator" });
// Itemized expenses: under, at and over a 5,000 ceiling, and mixed with rates.
for (const [amountMinor, rates] of [[480_000], [500_000], [550_000], [480_000, { crewDayRate: 100 }]] as const)
  for (const origin of ["operator", "model"])
    cases.push({ request: { ...base, budgetCeiling: 5000, expenses: [{ label: "Photographer", amountMinor }], rates }, count: 3, bad: false, origin });
let plans = 0, refused = 0, shots = new Set<string>(); const differ: string[] = [];
for (const c of cases) {
  const a = await before(c), b = await after(c);
  if (a !== b) { differ.push(`${JSON.stringify(c)}\n  compared ${a.slice(0, 200)}\n  runtime  ${b.slice(0, 200)}`); continue; }
  if (!a.startsWith("ok")) { refused++; continue; }
  plans++;
  if (JSON.parse(a.slice(3)).shotListResult?.shots?.length && c.request.channels.length === 1) shots.add(c.request.channels[0]);
}
const noShots = channels.filter((c) => !shots.has(c));
console.log({ inputs: cases.length, identicalPlans: plans, refusedByBothSameMessage: refused, differ: differ.length });
console.log(`channels with shots: ${channels.length - noShots.length} of ${channels.length}`, noShots);
differ.slice(0, 5).forEach((d) => console.log(d));
const most = await after({ request: base, count: 500, bad: false, origin: "operator" });
const over = await after({ request: base, count: 501, bad: false, origin: "operator" });
const limit = most.startsWith("ok") && over.startsWith("refused Too many trusted references");
console.log("500 references accepted, 501 refused:", limit);
times.sort((a, b) => a - b);
console.log(`round trip ms: median ${times[times.length >> 1].toFixed(1)}, slowest ${times.at(-1)!.toFixed(1)}`);
process.exit(differ.length || noShots.length || !limit ? 1 : 0);
TS
docker run -d --name "$name" -p "127.0.0.1:$port:9000" -v "$work/fn:/fn:ro" \
  public.ecr.aws/supabase/edge-runtime:v1.83.0 start --main-service /fn/main -p 9000 >/dev/null
for _ in $(seq 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/" || true); [ "$code" != 000 ] && [ "$code" != 500 ] && break
  # Jittered, as every wait here is (tests/retry-jitter-guard.test.ts).
  sleep "$((1 + RANDOM % 2))"
done
bun "$work/compare.ts" "$old/$rules" "$new/$rules" "http://127.0.0.1:$port/" || { docker logs --tail 30 "$name"; exit 1; }
