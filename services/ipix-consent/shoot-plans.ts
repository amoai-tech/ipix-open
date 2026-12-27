// Sends a shoot plan for review as the signed-in person (IPI-1495). It never approves or saves.
import { createHmac } from "node:crypto";
import { z } from "zod";
import {
  brandDnaFrom,
  brandDnaSummary,
} from "../../agent-mastra/src/mastra/ipix/brand-dna.ts";
import {
  ComposeShootPlanInputSchema,
  composeShootPlan,
} from "../../agent-mastra/src/mastra/ipix/compose-shoot-plan.ts";
import { trustedReferencesFrom } from "../../agent-mastra/src/mastra/ipix/shot-list-from-references.ts";
import type { ConsentConfig, ShootActions } from "./config";

export const SHOOT_PLANS_PATH = "/oauth/shoot-plans";

const BodySchema = z.strictObject({
  brandId: z.guid(),
  // The same key with the same request returns the same proposal, so a lost reply is safe to retry.
  idempotencyKey: z.guid(),
  // What the person confirmed, never a finished plan: the plan and its totals are worked out here.
  // Left out, as in the drafting tool: product identities, which nothing here can check, and brand
  // DNA, which is read from the approved profile.
  request: z
    .strictObject(ComposeShootPlanInputSchema.shape)
    .omit({ productRefs: true, brandDnaSummary: true })
    .pipe(ComposeShootPlanInputSchema),
});

const STATUS: Record<string, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  IDEMPOTENCY_CONFLICT: 409,
  RATE_LIMITED: 429,
  INVALID_INPUT: 422,
};

class Refused extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.code));
    this.status = status;
    this.body = body;
  }
}

export function shootPlanHandler(
  config: ConsentConfig,
  actions: ShootActions | null,
) {
  async function supabase(
    path: string,
    token: string,
    signal: AbortSignal,
    body?: unknown,
  ) {
    // The address is the service's own setting and every path is written below, never a caller's.
    // nosemgrep: rules_lgpl_javascript_ssrf_rule-node-ssrf
    const response = await fetch(`${config.url}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      signal,
    });
    if (response.ok) return response.json();
    // Auth answers 400 or 403 for a token it does not accept; from the database those are our fault.
    const signedOut = path.startsWith("/auth/") ? [400, 401, 403] : [401];
    if (signedOut.includes(response.status)) {
      throw new Refused(401, { code: "UNAUTHENTICATED" });
    }
    throw new Error(`Supabase answered ${response.status} on ${path}`);
  }

  async function submit(request: Request, signingKey: string) {
    const token = /^Bearer (\S+)$/i.exec(
      request.headers.get("authorization") ?? "",
    )?.[1];
    if (!token) throw new Refused(401, { code: "UNAUTHENTICATED" });
    // One deadline for the whole request, inside the server's own 10-second idle limit.
    const signal = AbortSignal.timeout(8_000);
    const { id: actorId } = await supabase("/auth/v1/user", token, signal);

    const body = BodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) {
      throw new Refused(422, {
        code: "INVALID_INPUT",
        problems: body.error.issues.map((issue) =>
          [issue.path.join("."), issue.message].filter(Boolean).join(": "),
        ),
      });
    }
    const approved = await supabase(
      "/rest/v1/rpc/get_approved_brand_intelligence",
      token,
      signal,
      { p_brand_id: body.data.brandId },
    );
    // A brand of another company reads as one that does not exist.
    if (approved.code === "NOT_FOUND") {
      throw new Refused(403, { code: "FORBIDDEN" });
    }
    if (approved.code === "UNAUTHENTICATED") {
      throw new Refused(401, { code: "UNAUTHENTICATED" });
    }
    const brandDna = brandDnaFrom(approved);
    const plan = await composeShootPlan(
      { ...body.data.request, brandDnaSummary: brandDnaSummary(brandDna) },
      {
        // shortcut: no channel specifications yet, add their reader with IPI-1494.
        loadChannelSpecs: () => Promise.resolve(new Map()),
        loadTrustedShotReferences: async () => {
          const references = trustedReferencesFrom(
            await supabase(
              "/rest/v1/rpc/list_shoot_references",
              token,
              signal,
              {},
            ),
          );
          // The library is only empty to someone who is in no company or whose session ended.
          if (!references.length) throw new Refused(403, { code: "FORBIDDEN" });
          return references;
        },
      },
      "operator",
      signal,
    );
    if (plan.status !== "complete") {
      throw new Refused(422, {
        code: "INCOMPLETE_PLAN",
        problems: plan.missingInputs,
      });
    }
    // The database checks the signature, the session, the company role and that this is not an app's token.
    const payload = JSON.stringify({
      actorId,
      ...body.data,
      // Kept with the plan and under its fingerprint: what it was worked out from.
      plan: { ...plan, request: body.data.request, brandDna },
    });
    const result = await supabase(
      "/rest/v1/rpc/submit_shoot_plan_proposal",
      token,
      signal,
      {
        p_payload: payload,
        p_signature: createHmac("sha256", signingKey)
          .update(payload)
          .digest("hex"),
      },
    );
    if (result.ok !== true) {
      const status = STATUS[result.code];
      if (!status) throw new Error(`Unexpected proposal result ${result.code}`);
      throw new Refused(status, { code: result.code });
    }
    const { approvalId, revision, planHash } = result;
    return { approvalId, revision, planHash };
  }

  return async (request: Request): Promise<Response> => {
    // Off until an address is allowed.
    if (!actions) {
      return new Response("Not found", { status: 404 });
    }
    const origin = request.headers.get("origin") ?? "";
    const headers: Record<string, string> = {
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    if (!actions.allowedOrigins.includes(origin)) {
      return Response.json(
        { code: "FORBIDDEN_ORIGIN" },
        { status: 403, headers },
      );
    }
    headers["Access-Control-Allow-Origin"] = origin;
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Methods"] = "POST";
      headers["Access-Control-Allow-Headers"] = "authorization, content-type";
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") {
      headers.Allow = "POST";
      return Response.json(
        { code: "METHOD_NOT_ALLOWED" },
        { status: 405, headers },
      );
    }
    try {
      return Response.json(await submit(request, actions.signingKey), {
        headers,
      });
    } catch (error) {
      if (error instanceof Refused) {
        return Response.json(error.body, { status: error.status, headers });
      }
      console.error("Shoot plan submission failed", error);
      return Response.json({ code: "UNAVAILABLE" }, { status: 503, headers });
    }
  };
}
