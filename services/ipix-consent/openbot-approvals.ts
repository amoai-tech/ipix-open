// Tells the mcp function which action a person's Allow once is being used for right now (IPI-1611).
import { createHash, timingSafeEqual } from "node:crypto";
import { SQL } from "bun";
import { z } from "zod";
import type { OpenBotApprovals } from "./config";

export const OPENBOT_APPROVALS_PATH = "/internal/openbot-approvals";

const BodySchema = z.strictObject({
  userId: z.guid(),
  googleId: z.string().min(1).max(255).nullable(),
  tool: z.string().regex(/^[a-z0-9_-]{1,80}\/[a-z0-9_]{1,80}$/),
});

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Reads one function in OpenBot's own database (openbot-approvals.sql). It can change nothing there. */
export function openbotApprovalsHandler(settings: OpenBotApprovals | null) {
  const answer = (status: number, body: unknown) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const sql =
    settings && new SQL(settings.databaseUrl, { max: 2, connectionTimeout: 4 });
  return async (request: Request): Promise<Response> => {
    if (!settings || !sql) return answer(404, { code: "NOT_FOUND" });
    if (request.method !== "POST") return answer(405, { code: "METHOD" });
    const offered = request.headers.get("x-ipix-approvals-key") ?? "";
    if (!timingSafeEqual(digest(offered), digest(settings.key))) {
      return answer(401, { code: "UNAUTHORIZED" });
    }
    const body = BodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return answer(400, { code: "INVALID_INPUT" });
    const { userId, googleId, tool } = body.data;
    try {
      const rows =
        await sql`select id, args, used_at from ipix.approvals_in_use(${userId}, ${googleId}, ${tool})`;
      return answer(200, {
        approvals: rows.map(
          (row: { id: string; args: unknown; used_at: Date }) => ({
            id: row.id,
            args: row.args,
            usedAt: row.used_at.toISOString(),
          }),
        ),
      });
    } catch (error) {
      // Never the message: it can name the address or the role.
      console.error(
        "Reading OpenBot's approvals failed",
        (error as { code?: string })?.code,
      );
      return answer(503, { code: "UNAVAILABLE" });
    }
  };
}
