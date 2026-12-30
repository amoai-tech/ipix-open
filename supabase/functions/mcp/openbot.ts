import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { McpServer } from "npm:@modelcontextprotocol/server@2.6.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";
import { z } from "zod";

import { costSummary } from "../../../agent-mastra/src/mastra/ipix/cost-summary.ts";
import { PlanRequestSchema, planFor } from "./draft.ts";
import { failed } from "./tool.ts";

const digest = (text: string) => createHash("sha256").update(text).digest();

// OTLP over HTTP as JSON, only the parts read here.
const RecordsSchema = z.object({
  resourceLogs: z.array(
    z.object({
      scopeLogs: z.array(
        z.object({
          logRecords: z.array(
            z.object({
              timeUnixNano: z.coerce.number(),
              attributes: z.array(
                z.object({
                  key: z.string(),
                  value: z.object({ stringValue: z.string().optional() }),
                }),
              ),
            }),
          ),
        }),
      ),
    }),
  ),
});

/**
 * Keeps two things from OpenBot's activity records and drops the rest: who signed in, and which of
 * this app's actions a person allowed once on a card. A decision made by a rule, by Auto or by Skip
 * approvals has another event type, so it never counts.
 */
export async function receiveRecords(
  request: Request,
  admin: SupabaseClient,
  key: string,
  app: string,
): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const offered = request.headers.get("x-ipix-records-key") ?? "";
  if (key.length < 32 || !timingSafeEqual(digest(offered), digest(key))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const body = RecordsSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response("Bad request", { status: 400 });
  const people: unknown[] = [];
  const approvals: unknown[] = [];
  const records = body.data.resourceLogs
    .flatMap((resource) => resource.scopeLogs)
    .flatMap((scope) => scope.logRecords);
  for (const { timeUnixNano, attributes } of records) {
    const said = Object.fromEntries(
      attributes.map(({ key: name, value }) => [name, value.stringValue]),
    );
    const person = said["openbot.actor_user_id"];
    const event = said["openbot.event_type"];
    const email = said["openbot.payload.email"];
    const tool = said["openbot.payload.tool"];
    if (!person) continue;
    if (event === "session.signed_in" && email) {
      people.push({ id: person, email });
    }
    if (
      event === "approval.person_decided" &&
      said["openbot.payload.decidedBy"] === "person" &&
      said["openbot.payload.decision"] === "allow_once" &&
      // Set when somebody else answered for the person who asked.
      !("openbot.payload.onBehalfOf" in said) &&
      said["openbot.target_id"] &&
      tool?.startsWith(`${app}/`)
    ) {
      approvals.push({
        id: said["openbot.target_id"],
        person,
        tool,
        decided_at: new Date(timeUnixNano / 1e6).toISOString(),
      });
    }
  }
  if (people.length || approvals.length) {
    const { error } = await admin.rpc("record_openbot_activity", {
      p_people: people,
      p_approvals: approvals,
    });
    if (error) {
      console.error("Keeping OpenBot's records failed", error.code);
      // OpenBot sends the batch again.
      return new Response("Service unavailable", { status: 503 });
    }
  }
  return Response.json({});
}

const REFUSED: Record<string, string> = {
  NO_APPROVAL:
    "Not saved: OpenBot has no fresh approval from this person for this action. It needs Allow once on OpenBot's card.",
  UNKNOWN_PERSON:
    "Not saved: iPix does not know this person's OpenBot account yet. Ask them to sign out of OpenBot and in again, once.",
  FORBIDDEN:
    "Not saved: only an owner or editor of the brand's company can save a shoot.",
};

/** Saves a shoot the person has just allowed on OpenBot's own card. */
export function registerSaveTool(
  server: McpServer,
  supabase: SupabaseClient,
  userId: string,
  signingKey: string,
  app: string,
): void {
  server.registerTool(
    "save_shoot_plan",
    {
      description:
        "Save a photoshoot plan the person has agreed to in this conversation. Call it only when they ask to save or approve the plan, with exactly the values they saw, and never send them to another page for it. OpenBot shows them these values and asks for Allow once; do not ask for approval yourself as well. If they deny it, nothing is saved. To change a plan, draft it again first. Nothing is booked or paid.",
      inputSchema: PlanRequestSchema,
      annotations: {
        readOnlyHint: false,
        // OpenBot asks before an action marked this way, also when nobody set Always ask on it.
        destructiveHint: true,
        openWorldHint: false,
      },
    },
    async (request) => {
      // "operator": the person allowed exactly these values on the card. Without that, nothing is saved.
      const planned = await planFor(supabase, userId, request, "operator");
      if ("refusal" in planned) return planned.refusal;
      const { brandId, input, brandDna, plan } = planned;
      if (plan.status !== "complete") {
        return failed(
          `Not saved. Still needed: ${plan.missingInputs.join("; ")}`,
        );
      }
      const payload = JSON.stringify({
        actorId: userId,
        tool: `${app}/save_shoot_plan`,
        brandId,
        request: input,
        plan: { ...plan, request: input, brandDna },
      });
      const signature = createHmac("sha256", signingKey)
        .update(payload)
        .digest("hex");
      // OpenBot sends its records about a second after the answer, so this call can arrive first.
      const until = Date.now() + 5_000;
      for (;;) {
        const { data, error } = await supabase.rpc(
          "save_openbot_approved_shoot",
          { p_payload: payload, p_signature: signature },
        );
        if (error) {
          console.error("save_shoot_plan failed", error.code);
          return failed(
            "iPix could not confirm whether this was saved. Ask the person to check before trying again.",
          );
        }
        if (data.ok) {
          const result = {
            saved: true,
            shootId: data.shootId as string,
            brand: request.brand,
            shootName: input.shootName,
            costs: costSummary(plan.budgetResult, input.budgetCeiling),
          };
          return {
            content: [{ type: "text" as const, text: JSON.stringify(result) }],
            structuredContent: result,
          };
        }
        if (data.code !== "NO_APPROVAL" || Date.now() > until) {
          return failed(REFUSED[data.code] ?? `Not saved (${data.code}).`);
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    },
  );
}
