import type { McpServer } from "npm:@modelcontextprotocol/server@2.6.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";
import { z } from "zod";

import { failed, READ_FAILED } from "./tool.ts";

type Studio = {
  resourceId: string;
  name: string;
  timeZone: string;
  free: boolean;
};

const When = {
  date: z.iso.date().describe("YYYY-MM-DD, on the studio's own calendar"),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .describe("HH:MM, 24-hour, by the studio's own clock"),
  endTime: z
    .string()
    .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/)
    .describe("HH:MM on the same date, up to 24:00"),
};

const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
};

const answer = (result: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
  structuredContent: result,
});

// One form for a letter with its accent, however it was typed.
const spelling = (name: string) => name.normalize("NFC").toLowerCase();
const sameName = (name: string) => spelling(name).trim().replace(/\s+/g, " ");
const withoutAccents = (name: string) =>
  sameName(name).normalize("NFD").replace(/\p{M}/gu, "");

/** The studio a person means. One that is only close is offered as a choice, never picked for them. */
function studioNamed(studios: Studio[], said: string) {
  const same = studios.filter(({ name }) => sameName(name) === sameName(said));
  // Two names can differ only in their spaces; the exact spelling tells them apart.
  const exact = same.find(({ name }) => spelling(name) === spelling(said));
  const match = exact ?? (same.length === 1 ? same[0] : undefined);
  const words = withoutAccents(said).split(" ");
  const close = same.length
    ? same
    : studios.filter(({ name }) =>
        words.every((word) => withoutAccents(name).includes(word)),
      );
  return { match, close: close.map(({ name }) => name) };
}

/** The database decides what is free, for the signed-in person's own company. */
async function studiosAt(
  supabase: SupabaseClient,
  when: { date: string; startTime: string; endTime: string },
) {
  const { data, error } = await supabase.rpc("find_booking_spaces", {
    p_date: when.date,
    p_starts: when.startTime,
    p_ends: when.endTime,
  });
  if (error) return { refusal: failed(READ_FAILED) };
  if (data.code === "INVALID_INPUT") {
    return {
      refusal: failed(
        "Give a date within the next year, and an end time after the start time.",
      ),
    };
  }
  if (!data.ok) return { refusal: failed(READ_FAILED) };
  return { studios: data.spaces as Studio[] };
}

/** Reads and drafts only. A person sends and approves a booking on the page the link opens. */
export function registerBookingTools(
  server: McpServer,
  supabase: SupabaseClient,
  formUrl: string,
): void {
  server.registerTool(
    "find_studios",
    {
      description:
        "List the signed-in person's company studios and whether each is free on a date between two times. Ask for a date or time the person has not given; never guess one. free is the answer at this moment and holds nothing.",
      inputSchema: z.strictObject(When),
      annotations,
    },
    async (when) => {
      const found = await studiosAt(supabase, when);
      if (found.refusal) return found.refusal;
      return answer({
        ...when,
        studios: found.studios.map(({ name, timeZone, free }) => ({
          name,
          timeZone,
          free,
        })),
        note: found.studios.length
          ? undefined
          : "Your company has no studios yet.",
      });
    },
  );

  server.registerTool(
    "draft_studio_booking",
    {
      description:
        "Draft a booking for one of the company's studios. Pass only what the person said: leave out a price, currency or price date they did not give, never invent one. Nothing is sent, held or approved. When the answer has choices, ask the person which studio they mean and never pick for them. When it has sendLink, give it to the person unchanged as a link: there they check the booking, send it and approve it themselves.",
      inputSchema: z.strictObject({
        studio: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .describe(
            "Studio name as the person said it, or as find_studios returns it",
          ),
        ...When,
        price: z
          .number()
          .min(0)
          .max(1_000_000)
          .optional()
          .describe("The studio's quoted total, in whole currency units"),
        currency: z.enum(["USD", "EUR", "GBP", "CAD", "AUD"]).optional(),
        priceValidUntil: z.iso
          .date()
          .optional()
          .describe("Last day the studio's quote holds"),
      }),
      annotations,
    },
    async ({ studio, price, currency, priceValidUntil, ...when }) => {
      const found = await studiosAt(supabase, when);
      if (found.refusal) return found.refusal;
      const { match, close } = studioNamed(found.studios, studio);
      if (!match && close.length) {
        const more = close.length > 10;
        return answer({
          saved: false,
          choices: close.slice(0, 10),
          more: more || undefined,
          note: more
            ? "More studios fit than are listed. Ask the person which one they mean, or for more of its name."
            : "No studio has exactly that name. Ask the person which of these they mean.",
        });
      }
      // The same answer for a studio that does not exist and one of another company.
      if (!match) return failed("Your company has no studio with that name.");
      const values = {
        studio: match.resourceId,
        date: when.date,
        start: when.startTime,
        end: when.endTime,
        price: price?.toString(),
        currency,
        priceUntil: priceValidUntil,
      };
      return answer({
        studio: match.name,
        timeZone: match.timeZone,
        ...when,
        price,
        currency,
        priceValidUntil,
        saved: false,
        free: match.free,
        note: match.free
          ? undefined
          : "This studio is not free then. Offer another time or studio.",
        // After "#", so the booking stays out of server logs.
        sendLink: match.free
          ? `${formUrl}#${new URLSearchParams(
              Object.entries(values).filter(
                (entry): entry is [string, string] => entry[1] !== undefined,
              ),
            )}`
          : undefined,
      });
    },
  );
}
