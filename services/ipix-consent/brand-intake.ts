// Basic personal-session intake. URLs are declared hints, never fetched here.
import { isIP } from "node:net";
import { z } from "zod";
import type { Call } from "./person";

const inputSchema = z.strictObject({
  id: z.guid(),
  name: z.string().trim().min(1).max(200),
  website: z.string().trim().max(2048),
});

function publicHint(value: string): string {
  if (!URL.canParse(value)) throw new Error("INVALID_INPUT");
  const url = new URL(value);
  const host = url.hostname;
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

/** Caller supplies a personal-session transport, never a service credential.
 * A stable request UUID is also the existing brand primary key.
 * Multiple eligible organizations require an explicit future selection contract.
 */
export async function createOrResumeBrand(
  call: Call,
  base: string,
  raw: unknown,
) {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) throw new Error("INVALID_INPUT");
  const input = parsed.data;
  const website = publicHint(input.website);
  const user = await call(`${base}/auth/v1/user`);
  if (!user.ok) throw new Error("UNAUTHENTICATED");
  const actor: string = z.object({ id: z.guid() }).parse(await user.json()).id;
  const memberships = await call(
    `${base}/rest/v1/org_members?select=org_id,role&user_id=eq.${actor}&role=in.(owner,editor)`,
  );
  if (!memberships.ok) throw new Error("FORBIDDEN");
  const rows = z
    .array(z.object({ org_id: z.guid(), role: z.enum(["owner", "editor"]) }))
    .parse(await memberships.json());
  if (rows.length !== 1) throw new Error("ORGANIZATION_SELECTION_REQUIRED");
  const org: string = rows[0].org_id;
  const path = `${base}/rest/v1/brands`;
  const read = async () => {
    const response = await call(
      `${path}?id=eq.${input.id}&select=id,user_id,org_id,name,brand_url`,
    );
    if (!response.ok) throw new Error("FORBIDDEN");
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
      row.user_id !== actor ||
      row.org_id !== org ||
      row.name !== input.name ||
      row.brand_url !== website
    )
      throw new Error("INTAKE_CONFLICT");
    return { id: row.id };
  };
  const created = await call(path, {
    id: input.id,
    user_id: actor,
    org_id: org,
    name: input.name,
    brand_url: website,
  });
  if (!created.ok && created.status !== 409) throw new Error("FORBIDDEN");
  return read();
}
