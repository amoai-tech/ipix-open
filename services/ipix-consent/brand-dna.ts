// Trusted first-party review and decision gateway for Brand DNA drafts (IPI-1587).
// It forwards the signed-in person's own Supabase access token to the existing database RPCs. The
// database owns the session, role, exact hash, latest revision, completeness and idempotency checks;
// this route holds no service credential and never accepts an actor, organization or run from the
// browser. Drafts stay in brand_intake_drafts until a human approves one; rejection writes no
// approved profile or score.
import { z } from "zod";
import type { ConsentConfig } from "./config";

export const BRAND_DNA_PATH = "/oauth/brand-dna";
export const BRAND_DNA_DECISION_PATH = "/oauth/brand-dna/decision";

const brandId = z.guid();
const draftHash = z.string().regex(/^[0-9a-f]{64}$/);
// Strict: anything else in the body, such as an actor, organization, run or hash alias, is refused
// before any upstream call.
const decisionBody = z.strictObject({
  brandId,
  expectedDraftHash: draftHash,
  decision: z.enum(["approved", "rejected"]),
});

const STATUS = new Map<string, number>([
  ["UNAUTHENTICATED", 401],
  ["FORBIDDEN", 403],
  ["NOT_FOUND", 404],
  ["INVALID_INPUT", 422],
  ["INVALID_DRAFT", 409],
  ["STALE_DRAFT", 409],
  ["INCOMPLETE_DRAFT", 409],
  ["DECISION_FINALIZED", 409],
]);

class Refused extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.code));
    this.status = status;
    this.body = body;
  }
}

/** A token issued to an app carries `client_id`; only a first-party session may read or decide. */
function fromApp(token: string): boolean {
  const encoded = token.split(".")[1];
  if (!encoded) return false;
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(
        encoded.replaceAll("-", "+").replaceAll("_", "/"),
        "base64url",
      ).toString("utf8"),
    );
    return (
      claims !== null &&
      typeof claims === "object" &&
      !Array.isArray(claims) &&
      (claims as Record<string, unknown>).client_id != null
    );
  } catch {
    // Not a readable access token; Supabase Auth decides whether it is valid.
    return false;
  }
}

export function brandDnaHandler(config: ConsentConfig, origins: string[]) {
  const allowed = new Set(origins);

  async function authUser(token: string, signal: AbortSignal) {
    // The address is the service's own setting and the path is written here, never a caller's.
    // nosemgrep: rules_lgpl_javascript_ssrf_rule-node-ssrf
    const response = await fetch(`${config.url}/auth/v1/user`, {
      method: "GET",
      headers: { apikey: config.key, Authorization: `Bearer ${token}` },
      redirect: "error",
      signal,
    });
    if ([400, 401, 403].includes(response.status)) {
      throw new Refused(401, { code: "UNAUTHENTICATED" });
    }
    if (!response.ok)
      throw new Error(`Supabase Auth answered ${response.status}`);
    const user: unknown = await response.json().catch(() => null);
    if (
      !user ||
      typeof user !== "object" ||
      typeof (user as { id?: unknown }).id !== "string"
    ) {
      throw new Refused(401, { code: "UNAUTHENTICATED" });
    }
  }

  async function rpc(
    name: string,
    token: string,
    signal: AbortSignal,
    body: Record<string, unknown>,
  ) {
    // Fixed service-setting origin and fixed RPC names, never a caller's.
    // nosemgrep: rules_lgpl_javascript_ssrf_rule-node-ssrf
    const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal,
    });
    if (response.status === 401) {
      throw new Refused(401, { code: "UNAUTHENTICATED" });
    }
    if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
    const answer: unknown = await response.json().catch(() => null);
    if (!answer || typeof answer !== "object" || Array.isArray(answer)) {
      throw new Error("Unexpected RPC answer");
    }
    const result = answer as Record<string, unknown>;
    if (result.ok === true) return result;
    if (result.ok === false) {
      const code = typeof result.code === "string" ? result.code : "";
      const status = STATUS.get(code);
      if (!status) throw new Error(`Unexpected RPC code ${code}`);
      throw new Refused(status, result);
    }
    throw new Error("Unexpected RPC answer");
  }

  async function handleDecision(
    request: Request,
    token: string,
    signal: AbortSignal,
    headers: Headers,
  ) {
    const parsed = decisionBody.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return Response.json(
        {
          code: "INVALID_INPUT",
          problems: parsed.error.issues.map((issue) =>
            [issue.path.join("."), issue.message].filter(Boolean).join(": "),
          ),
        },
        { status: 422, headers },
      );
    }
    await authUser(token, signal);
    const rpcName =
      parsed.data.decision === "approved"
        ? "approve_brand_intelligence_draft"
        : "reject_brand_intelligence_draft";
    // Only the brand, exact hash and decision cross the boundary. The actor is auth.uid() in the
    // database, never a body field.
    const answer = await rpc(rpcName, token, signal, {
      p_brand_id: parsed.data.brandId,
      p_expected_draft_hash: parsed.data.expectedDraftHash,
    });
    return Response.json(answer, { headers });
  }

  async function handleSnapshot(
    request: Request,
    token: string,
    signal: AbortSignal,
    headers: Headers,
  ) {
    const brand = new URL(request.url).searchParams.get("brand");
    const parsed = brandId.safeParse(brand);
    if (!parsed.success) {
      return Response.json({ code: "INVALID_INPUT" }, { status: 422, headers });
    }
    await authUser(token, signal);
    // The database derives the actor from auth.uid() and returns the latest undecided revision.
    const answer = await rpc("get_brand_draft_snapshot", token, signal, {
      p_brand_id: parsed.data,
    });
    return Response.json(answer, { headers });
  }

  function methodRefusal(
    request: Request,
    decisionRoute: boolean,
    headers: Headers,
  ) {
    if (request.method === "OPTIONS") {
      headers.set(
        "Access-Control-Allow-Methods",
        decisionRoute ? "POST" : "GET",
      );
      headers.set(
        "Access-Control-Allow-Headers",
        "authorization, content-type",
      );
      return new Response(null, { status: 204, headers });
    }
    const method = decisionRoute ? "POST" : "GET";
    if (request.method !== method) {
      headers.set("Allow", method);
      return Response.json(
        { code: "METHOD_NOT_ALLOWED" },
        { status: 405, headers },
      );
    }
    return null;
  }

  return async (request: Request): Promise<Response> => {
    // Off until an exact allowed origin is configured.
    if (!allowed.size) return new Response("Not found", { status: 404 });
    const origin = request.headers.get("origin") ?? "";
    const headers = new Headers({
      "Cache-Control": "no-store",
      Vary: "Origin",
    });
    const refuse = (status: number, body: Record<string, unknown>) =>
      Response.json(body, { status, headers });
    if (!allowed.has(origin)) return refuse(403, { code: "FORBIDDEN_ORIGIN" });
    headers.set("Access-Control-Allow-Origin", origin);

    const { pathname } = new URL(request.url);
    const decisionRoute = pathname === BRAND_DNA_DECISION_PATH;
    if (!decisionRoute && pathname !== BRAND_DNA_PATH) {
      return new Response("Not found", { status: 404 });
    }
    const early = methodRefusal(request, decisionRoute, headers);
    if (early) return early;

    const token = /^Bearer (\S+)$/i.exec(
      request.headers.get("authorization") ?? "",
    )?.[1];
    if (!token) return refuse(401, { code: "UNAUTHENTICATED" });
    // App tokens carry client_id and may never read drafts or decide through this gateway.
    if (fromApp(token)) return refuse(403, { code: "FORBIDDEN" });

    const signal = AbortSignal.timeout(8_000);
    try {
      return await (decisionRoute
        ? handleDecision(request, token, signal, headers)
        : handleSnapshot(request, token, signal, headers));
    } catch (error) {
      if (error instanceof Refused) {
        return refuse(error.status, error.body);
      }
      // Never log exception messages, response bodies, URLs, tokens or draft content.
      console.error("Brand DNA review upstream failure", {
        kind: signal.aborted ? "timeout" : "upstream",
      });
      return refuse(503, { code: "UNAVAILABLE" });
    }
  };
}
