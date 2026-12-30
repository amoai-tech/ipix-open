import { createOrResumeBrand, type IntakeCall } from "./brand-intake";
import type { ConsentConfig } from "./config";

export const BRAND_INTAKE_PATH = "/oauth/brand-intake";
const statusByCode = new Map([
  ["INVALID_INPUT", 422],
  ["UNAUTHENTICATED", 401],
  ["FORBIDDEN", 403],
  ["ORGANIZATION_SELECTION_REQUIRED", 403],
  ["INTAKE_CONFLICT", 409],
]);

export function brandIntakeHandler(config: ConsentConfig, origins: string[]) {
  const authEndpoint = new URL("/auth/v1/user", config.url);
  const membershipsEndpoint = new URL("/rest/v1/org_members", config.url);
  const brandsEndpoint = new URL("/rest/v1/brands", config.url);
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
    const call: IntakeCall = (operation) => {
      const options: RequestInit = {
        method: "GET",
        headers: {
          apikey: config.key,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        redirect: "error",
        signal,
      };
      // Each operation selects a fixed server-configured endpoint; inputs are query data only.
      switch (operation.kind) {
        case "auth":
          return fetch(authEndpoint, options);
        case "memberships": {
          const destination = new URL(membershipsEndpoint);
          destination.searchParams.set("select", "org_id,role");
          destination.searchParams.set("user_id", `eq.${operation.actor}`);
          destination.searchParams.set("role", "in.(owner,editor)");
          return fetch(destination, options);
        }
        case "read": {
          const destination = new URL(brandsEndpoint);
          destination.searchParams.set("id", `eq.${operation.id}`);
          destination.searchParams.set(
            "select",
            "id,user_id,org_id,name,brand_url",
          );
          return fetch(destination, options);
        }
        case "create":
          return fetch(brandsEndpoint, {
            ...options,
            method: "POST",
            body: JSON.stringify(operation.data),
          });
        default:
          throw new Error("FORBIDDEN");
      }
    };
    try {
      const body = await request.json().catch(() => null);
      return Response.json(await createOrResumeBrand(call, body), {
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
