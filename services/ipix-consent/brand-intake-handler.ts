import { createOrResumeBrand } from "./brand-intake";
import type { ConsentConfig } from "./config";
import type { Call } from "./person";

export const BRAND_INTAKE_PATH = "/oauth/brand-intake";
const statusByCode = new Map([
  ["INVALID_INPUT", 422],
  ["UNAUTHENTICATED", 401],
  ["FORBIDDEN", 403],
  ["ORGANIZATION_SELECTION_REQUIRED", 403],
  ["INTAKE_CONFLICT", 409],
]);

export function brandIntakeHandler(config: ConsentConfig, origins: string[]) {
  return async (request: Request): Promise<Response> => {
    if (!origins.length) return new Response("Not found", { status: 404 });
    const origin = request.headers.get("origin") ?? "";
    const headers = new Headers({
      "Cache-Control": "no-store",
      Vary: "Origin",
    });
    const refuse = (code: string, status: number) =>
      Response.json({ code }, { status, headers });
    if (!origins.includes(origin)) return refuse("FORBIDDEN_ORIGIN", 403);
    headers.set("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "POST");
      headers.set(
        "Access-Control-Allow-Headers",
        "authorization, content-type",
      );
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") {
      headers.set("Allow", "POST");
      return refuse("METHOD_NOT_ALLOWED", 405);
    }
    const token = /^Bearer (\S+)$/i.exec(
      request.headers.get("authorization") ?? "",
    )?.[1];
    if (!token) return refuse("UNAUTHENTICATED", 401);
    // One deadline for all upstream calls; only fixed service paths are constructed by the helper.
    const signal = AbortSignal.timeout(8000);
    const call: Call = (url, data) => {
      const target = new URL(url);
      if (
        target.origin !== config.url ||
        !["/auth/v1/user", "/rest/v1/org_members", "/rest/v1/brands"].includes(
          target.pathname,
        )
      )
        throw new Error("FORBIDDEN");
      const destination = new URL(config.url);
      switch (target.pathname) {
        case "/auth/v1/user":
          destination.pathname = "/auth/v1/user";
          break;
        case "/rest/v1/org_members":
          destination.pathname = "/rest/v1/org_members";
          break;
        case "/rest/v1/brands":
          destination.pathname = "/rest/v1/brands";
          break;
        default:
          throw new Error("FORBIDDEN");
      }
      destination.search = target.search;
      return fetch(destination, {
        method: data ? "POST" : "GET",
        headers: {
          apikey: config.key,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: data ? JSON.stringify(data) : undefined,
        redirect: "error",
        signal,
      });
    };
    try {
      const body = await request.json().catch(() => null);
      return Response.json(await createOrResumeBrand(call, config.url, body), {
        headers,
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const status = statusByCode.get(code);
      if (status) return refuse(code, status);
      // Never log exception messages, response bodies, URLs or credentials.
      console.error("Brand intake upstream failure", {
        kind:
          error instanceof Error && error.name === "ZodError"
            ? "contract"
            : signal.aborted
              ? "timeout"
              : "upstream",
      });
      return refuse("UNAVAILABLE", 503);
    }
  };
}
