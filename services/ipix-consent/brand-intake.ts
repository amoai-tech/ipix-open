// Basic personal-session intake. URLs are declared hints, never fetched here.
import { isIP } from "node:net";
import { z } from "zod";
export type IntakeRequest =
  | { kind: "auth" }
  | { kind: "memberships"; actor: string }
  | { kind: "read"; id: string }
  | { kind: "create"; data: Record<string, unknown> };
// eslint-disable-next-line no-unused-vars -- a parameter name in a type
export type IntakeCall = (request: IntakeRequest) => Promise<Response>;

const inputSchema = z.strictObject({
  id: z.guid(),
  organizationId: z.guid().optional(),
  name: z.string().trim().min(1).max(200),
  website: z.string().trim().max(2048),
});

function publicHint(value: string): string {
  if (!URL.canParse(value)) throw new Error("INVALID_INPUT");
  const url = new URL(value);
  const host = url.hostname.replace(/\.$/, "");
  url.hostname = host;
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    isIP(host) !== 0 ||
    !host.includes(".") ||
    !host
      .split(".")
      .every(
        (label) =>
          label.length > 0 &&
          label.length <= 63 &&
          /^[a-z0-9-]+$/i.test(label) &&
          !label.startsWith("-") &&
          !label.endsWith("-"),
      ) ||
    /\.(?:local|localhost|internal|test|invalid|example|onion)$/i.test(host)
  )
    throw new Error("INVALID_INPUT");
  return url.href;
}

function checkResponse(response: Response, auth = false): void {
  if (response.ok) return;
  if (response.status === 401 || (auth && [400, 403].includes(response.status)))
    throw new Error("UNAUTHENTICATED");
  if (!auth && response.status === 403) throw new Error("FORBIDDEN");
  throw new Error("UNAVAILABLE");
}

/** Caller supplies a personal-session transport, never a service credential.
 * A stable request UUID is also the existing brand primary key.
 * An explicit organization selection must match a current eligible membership.
 */
export async function createOrResumeBrand(call: IntakeCall, raw: unknown) {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) throw new Error("INVALID_INPUT");
  const input = parsed.data;
  const requestId: string = input.id;
  const website = publicHint(input.website);
  const user = await call({ kind: "auth" });
  checkResponse(user, true);
  const actor: string = z.object({ id: z.guid() }).parse(await user.json()).id;
  const memberships = await call({ kind: "memberships", actor });
  checkResponse(memberships);
  const rows = z
    .array(z.object({ org_id: z.guid(), role: z.enum(["owner", "editor"]) }))
    .parse(await memberships.json());
  const selected = input.organizationId
    ? rows.find(
        (row) =>
          row.org_id.toLowerCase() === input.organizationId?.toLowerCase(),
      )
    : rows.length === 1
      ? rows[0]
      : undefined;
  if (!selected)
    throw new Error(
      input.organizationId || rows.length === 0
        ? "FORBIDDEN"
        : "ORGANIZATION_SELECTION_REQUIRED",
    );
  const org: string = selected.org_id;
  const read = async () => {
    const response = await call({ kind: "read", id: requestId });
    checkResponse(response);
    const result = z
      .array(
        z.object({
          id: z.guid(),
          user_id: z.guid(),
          org_id: z.guid(),
          name: z.string(),
          brand_url: z.string().nullable(),
        }),
      )
      .parse(await response.json());
    if (result.length !== 1) throw new Error("INTAKE_CONFLICT");
    const row = result[0];
    if (
      row.id.toLowerCase() !== requestId.toLowerCase() ||
      row.user_id !== actor ||
      row.org_id !== org ||
      row.name !== input.name ||
      row.brand_url !== website
    )
      throw new Error("INTAKE_CONFLICT");
    return { id: row.id };
  };
  const created = await call({
    kind: "create",
    data: {
      id: requestId,
      user_id: actor,
      org_id: org,
      name: input.name,
      brand_url: website,
    },
  });
  if (created.status !== 409) checkResponse(created);
  return read();
}
