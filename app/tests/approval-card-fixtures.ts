/** Fixtures shared by the approval-card change tests. */
export type Values = Record<string, unknown>;

/** A change to one shoot, as the inbox holds it: `item` is the shoot now, `args` what would be sent. */
export function request(
  id: string,
  call: string,
  item: Values,
  args: Values,
  toolRef = "shoot-desk/update_shoot",
) {
  const [serverId, ...tool] = toolRef.split("/");
  return {
    id,
    status: "pending",
    createdAt: "2026-12-31T09:00:00Z",
    action: {
      actorId: "me",
      botId: "assistant",
      toolRef,
      effect: "write",
      scope: serverId,
      threadId: "thread",
      runId: `run-${id}`,
      toolCallId: call,
      actionDigest: `digest-${id}`,
      args,
      target: {
        serverId,
        toolName: tool.join("/"),
        effect: "write",
        item,
      },
      policy: { behaviour: "ask", source: "safety", reason: "Asks first." },
    },
  };
}

export const now = {
  name: "Spring lookbook",
  budget: "$2,000",
  studio: "Studio A",
  shots: 12,
  insured: true,
  start: { dateTime: "2027-01-05T09:00", timeZone: "America/Toronto" },
};
export const next = {
  name: "Winter lookbook",
  budget: "$5,000",
  studio: "Studio A",
  shots: 0,
  insured: false,
  start: { dateTime: "2027-01-05T09:00", timeZone: "Europe/London" },
  notes: "Bring the coats",
};
export const said = [
  "Name (current): Spring lookbook",
  "Name (requested): Winter lookbook",
  "Budget (current): $2,000",
  "Budget (requested): $5,000",
  "Studio: Studio A",
  "Shots (current): 12",
  "Shots (requested): 0",
  "Insured (current): Yes",
  "Insured (requested): No",
  "Start (current): Date time: 2027-01-05T09:00\nTime zone: America/Toronto",
  "Start (requested): Date time: 2027-01-05T09:00\nTime zone: Europe/London",
  "Notes: Bring the coats",
].sort();

export const clearCurrent = {
  studio: "Studio A",
  location: "Medellin",
  tags: ["summer"],
  budget: "$500",
  notes: "Bring coats",
};
export const clearNext = {
  studio: "",
  location: null,
  tags: [],
  cc: null,
  bcc: "",
  recipients: [],
  optional: "  \t",
  notes: "  ",
};
export const clearRows = [
  "Studio (current): Studio A",
  "Studio (requested): (none)",
  "Location (current): Medellin",
  "Location (requested): (none)",
  "Tags (current): summer",
  "Tags (requested): (none)",
  "Budget: $500",
  "Notes (current): Bring coats",
  "Notes (requested): (none)",
].sort();
