import type { McpServer } from "npm:@modelcontextprotocol/server@2.0.0";

import { resolveMembership } from "./membership.ts";
import { errorResult, jsonResult } from "./result.ts";
import type { ToolContext } from "./types.ts";

// Answers from verified claims, demonstrating that every tool runs as the
// signed-in user. The MCP gate admits only approved OAuth clients, so a
// client_id should be present; keep the defensive fallback for direct tests.
export function registerWhoamiTool(
  server: McpServer,
  context: ToolContext,
): void {
  const { userClaims, jwtClaims } = context;
  const clientId =
    typeof jwtClaims?.client_id === "string" && jwtClaims.client_id
      ? jwtClaims.client_id
      : null;

  server.registerTool(
    "whoami",
    {
      description:
        "Return the signed-in organization member's identity and OAuth client id.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async () => {
      const membership = await resolveMembership(context);
      if (!membership.ok) {
        return membership.reason === "read_failed"
          ? errorResult("Unable to read authorized records.")
          : errorResult("Current organization membership required.");
      }
      return jsonResult({
        id: userClaims.id,
        role: userClaims.role ?? null,
        client_id: clientId,
        org_id: membership.orgId,
      });
    },
  );
}
