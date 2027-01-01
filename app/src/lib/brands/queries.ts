import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { agentListQueryOptions } from "@/lib/agents/queries";
import { client } from "@/lib/client";
import { agentPluginsQueryOptions } from "@/lib/plugins/queries";

// The tool leaves an empty field out, so a missing one is read as not set.
const brand = z.object({
  // Sent by show_brand_profile once the function includes it; older deployments omit it, so a
  // brand without an id simply cannot open its Brand DNA review yet.
  id: z.guid().optional(),
  name: z.string().min(1),
  intake_status: z.string(),
  brand_url: z.string().nullable().default(null),
  instagram_handle: z.string().nullable().default(null),
  approved_profile_at: z.string().nullable().default(null),
  approved_profile_version: z.number().nullable().default(null),
  // In the design but not returned by show_brand_profile yet: each shows only when it is there.
  cover_url: z.string().nullish(),
  dna: z.number().nullish(),
  pillars: z
    .array(z.object({ name: z.string(), score: z.number() }))
    .optional(),
});
// What /api/plugins/call answers: the tool's text, and whether the tool failed.
const reply = z.object({ text: z.string(), isError: z.boolean() });
const answer = z.object({
  brands: z.array(brand),
  note: z.string().optional(),
});

export type Brand = z.infer<typeof brand>;

// The app's ID, the same one config/ipix/skills.yaml names. No other app can have it.
const BRANDS_ACTION = "ipix-brands/show_brand_profile";
const UNREADABLE = "iPix brands sent data this screen can't read.";

export const brandKeys = {
  all: ["brands"] as const,
};

function read(text: string) {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(UNREADABLE);
  }
  const parsed = answer.safeParse(data);
  if (!parsed.success) throw new Error(UNREADABLE);
  return parsed.data;
}

/**
 * The person's brands, read through their own "iPix brands" connection, and the Bot they were read
 * with. `botId` is null when none of the person's Bots has the app.
 *
 * The call is `/api/plugins/call`: the server checks the person, the Bot and the Bot's grant. It is
 * not in api/openapi.yaml yet (api/client-boundary.allow.ts).
 */
export function brandListQueryOptions() {
  return queryOptions({
    queryKey: brandKeys.all,
    queryFn: async ({ client: cache, signal }) => {
      const bots = await cache.fetchQuery(agentListQueryOptions());
      const reads = await Promise.allSettled(
        bots.map(async (bot) => ({
          id: bot.id,
          ...(await cache.fetchQuery(agentPluginsQueryOptions(bot.id))),
        })),
      );
      // By ID, not by the list's order: the server's rules and audit record are per Bot.
      const botId =
        reads
          .flatMap((read) => (read.status === "fulfilled" ? [read.value] : []))
          .filter((bot) =>
            bot.tools.some((t) => t.ref === BRANDS_ACTION && t.read),
          )
          .map((bot) => bot.id)
          .sort((a, b) => a.localeCompare(b))[0] ?? null;
      // One Bot that can't be read doesn't matter while another has the app.
      const failed = reads.find((read) => read.status === "rejected");
      if (!botId && failed) throw failed.reason;
      if (!botId) return { botId, brands: [] as Brand[], note: undefined };
      const response = await client("/api/plugins/call", {
        method: "POST",
        body: { ref: BRANDS_ACTION, agentId: botId, args: {} },
        fallback: "Couldn't load your brands.",
        signal,
      });
      const replied = reply.safeParse(await response.json().catch(() => null));
      if (!replied.success) throw new Error(UNREADABLE);
      const { text, isError } = replied.data;
      // A failed tool answers with a sentence saying why.
      if (isError) throw new Error(text);
      return { botId, ...read(text) };
    },
    retry: false,
  });
}
