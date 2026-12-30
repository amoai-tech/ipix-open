import "jsr:@supabase/functions-js@2.108.2/edge-runtime.d.ts";

import {
  createMcpHandler,
  McpServer,
} from "npm:@modelcontextprotocol/server@2.6.0";
import { pipeline } from "npm:@supabase/middleware@1.0.0";
import {
  withOAuthProtectedResource,
  withSupabase,
} from "npm:@supabase/server@1.10.0";

import { registerBookingTools } from "./booking.ts";
import { boundedFetch, unavailable, withDeadline } from "./deadline.ts";
import { registerDraftTool } from "./draft.ts";
import { receiveRecords, registerSaveTool } from "./openbot.ts";
import { acceptsMcpToken, sessionFailureStatus } from "./policy.ts";
import { registerBrandTool } from "./tool.ts";

// Deployment configuration only, never request headers. SUPABASE_URL is the public URL
// on hosted Supabase; a local stack sets MCP_AUTH_ISSUER because it sees an internal one.
const resource = Deno.env.get("MCP_RESOURCE_URL")?.trim() ?? "";
const issuer =
  Deno.env.get("MCP_AUTH_ISSUER")?.trim() ||
  `${Deno.env.get("SUPABASE_URL")}/auth/v1`;

// Saving on OpenBot's approval card: off unless all three are set. The id is the one OpenBot gave this app.
const openbot = {
  app: Deno.env.get("MCP_OPENBOT_APP_ID")?.trim() ?? "",
  recordsKey: Deno.env.get("MCP_OPENBOT_RECORDS_KEY")?.trim() ?? "",
  signingKey: Deno.env.get("MCP_OPENBOT_SIGNING_KEY")?.trim() ?? "",
};
const openbotOn = Object.values(openbot).every(Boolean);

const supabaseOptions = {
  global: {
    fetch: boundedFetch(8_000, Deno.env.get("SUPABASE_URL") ?? issuer),
  },
};

const receive = pipeline(
  [withSupabase({ auth: "none", cors: "disabled", supabaseOptions })],
  (request, ctx) =>
    receiveRecords(request, ctx.supabaseAdmin, openbot.recordsKey, openbot.app),
);

const serve = !resource
  ? unavailable
  : pipeline(
      [
        withOAuthProtectedResource({
          authorizationServer: issuer,
          resourceServer: resource,
        }),
        // OpenBot calls from its server, so browsers need no access.
        withSupabase({
          auth: "user",
          issuer,
          cors: "disabled",
          supabaseOptions,
        }),
      ],
      async (request, ctx) => {
        const { userClaims, jwtClaims, supabase } = ctx;
        // Tells the client where to sign in again.
        const unauthorized = () =>
          new Response("Unauthorized", {
            status: 401,
            headers: {
              "WWW-Authenticate": `Bearer error="invalid_token", resource_metadata="${ctx.oauthProtectedResource.resourceMetadataUrl}"`,
            },
          });
        if (
          !userClaims ||
          !jwtClaims ||
          !acceptsMcpToken(jwtClaims, resource)
        ) {
          return unauthorized();
        }
        // The signature alone stays valid for up to an hour after a ban or sign-out.
        const token = request.headers
          .get("authorization")
          ?.replace(/^bearer /i, "");
        const { error } = await supabase.auth.getUser(token);
        if (error) {
          return sessionFailureStatus(error.status) === 401
            ? unauthorized()
            : unavailable();
        }
        return createMcpHandler(() => {
          const server = new McpServer({
            name: "ipix-brand",
            version: "1.0.0",
          });
          registerBrandTool(server, supabase, userClaims.id);
          // Off unless set, so the tool is neither listed nor callable. Not the access check:
          // the tool checks the person's company and brand on every call.
          if (Deno.env.get("MCP_DRAFT_SHOOT_PLAN") === "true") {
            registerDraftTool(
              server,
              supabase,
              userClaims.id,
              Deno.env.get("MCP_SHOOT_FORM_URL")?.trim() || undefined,
            );
          }
          // Off unless the booking page's address is set.
          const bookingUrl = Deno.env.get("MCP_BOOKING_FORM_URL")?.trim();
          if (bookingUrl) registerBookingTools(server, supabase, bookingUrl);
          if (openbotOn) {
            registerSaveTool(
              server,
              supabase,
              userClaims.id,
              openbot.signingKey,
              openbot.app,
            );
          }
          return server;
        }).fetch(request);
      },
    );

Deno.serve(
  withDeadline(
    (request) =>
      openbotOn && new URL(request.url).pathname.endsWith("/openbot-records")
        ? receive(request)
        : serve(request),
    10_000,
  ),
);
