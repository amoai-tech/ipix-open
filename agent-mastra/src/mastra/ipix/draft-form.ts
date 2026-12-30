/**
 * The plan draft_shoot_plan answered with, as a form in the chat (IPI-1508).
 *
 * Drawn with OpenBot's own components through `render_ui`, the tool OpenBot offers every Bot. This
 * code writes both calls, not the model: planner answer to form, and a sent form to the next planner
 * request. So no field is dropped, renamed or made up on the way. The form only drafts. Sending,
 * approving and saving stay on the review page, which signs the person in itself.
 */
import {
  called,
  isObject,
  type Json,
  list,
  PLANNER,
  plannerAnswer,
  textOf,
  typed,
} from "../verified-costs.ts";
import {
  fromFieldValues,
  PLAN_FIELDS,
  type PlanField,
  type PlanFieldName,
  type PlanFieldValues,
  toFieldValues,
} from "./plan-fields.ts";

type Component = Json & { id: string; component: string };
export type Call = { toolName: string; input: Json };
type Planned = Call & { name: string };
type Draft = Planned & { id: string; answer: Json };

/** Each tab's rows, one or two fields wide. */
const TABS: [title: string, rows: PlanFieldName[][]][] = [
  ["Brief", [["shootName", "location"], ["objective"], ["brief"]]],
  [
    "Images and videos",
    [["imageCount", "videoCount"], ["talent", "shootType"], ["channels"]],
  ],
  [
    "Budget and dates",
    [
      ["budgetCeiling", "currency"],
      ["scheduleStartDate", "scheduleEndDate"],
      ["crewCount", "studioType"],
    ],
  ],
];
const SHOWN = TABS.flatMap(([, rows]) => rows.flat()).filter(
  (name) => name !== "channels",
);
const CHANNELS = PLAN_FIELDS.channels.choices as [string, string][];
const EMPTY = "empty";

const field = (name: PlanFieldName): PlanField => PLAN_FIELDS[name];
/** "Crew size, to estimate costs" is a hint on the review page and a mouthful here. */
const label = (name: PlanFieldName) => field(name).label.split(",")[0];
const at = (name: string) => ({ "@path": `/${name}` });
const calc = (expression: string, args: Json) => ({
  "@call": "calc",
  args: { expression, ...args },
});
const quoted = (text: string) => `'${text}'`;

/** A value as the person reads it. */
const shown = (name: PlanFieldName, value = "") =>
  field(name).choices?.find(([each]) => each === value)?.[1] ??
  (value || EMPTY);
/** The same, worked out in the browser. */
const shownNow = (name: PlanFieldName) =>
  (field(name).choices ?? []).reduceRight(
    (otherwise, [value, text]) =>
      `(${name} == ${quoted(value)} ? ${quoted(text)} : ${otherwise})`,
    `('' + ${name} == '' ? ${quoted(EMPTY)} : '' + ${name})`,
  );

/** What stands before a changed field's new value. A long text is not said twice. */
const changeOf = (name: PlanFieldName, was?: string) =>
  field(name).kind === "long"
    ? `${label(name)} → `
    : `${label(name)}: ${shown(name, was)} → `;

const channelsIn = (values: PlanFieldValues) =>
  new Set(values.channels?.split("\n"));
const heading = (draft: number) => `Update draft ${draft}:`;
const fieldsOf = ({ input }: Draft) => toFieldValues(input as never);
const surfaceOf = ({ id }: Draft) => `shoot-draft-${id}`;

/** What changed between two drafts, as a person reads it. */
function changes(before: PlanFieldValues, after: PlanFieldValues): string[] {
  const [had, has] = [channelsIn(before), channelsIn(after)];
  return [
    ...SHOWN.flatMap((name) =>
      (before[name] ?? "") === (after[name] ?? "")
        ? []
        : field(name).kind === "long"
          ? [`${label(name)} changed`]
          : [changeOf(name, before[name]) + shown(name, after[name])],
    ),
    ...CHANNELS.flatMap(([value, text]) =>
      had.has(value) === has.has(value)
        ? []
        : [`${text} ${has.has(value) ? "added" : "removed"}`],
    ),
  ];
}

const NEEDED: Record<string, string> = {
  crewCount: "crew size",
  studioType: "studio type",
  shotCount: "shot list",
  shootDays: "shoot days",
};

function costs(answer: Json): string {
  const budget = isObject(answer.plan) ? answer.plan.budgetResult : undefined;
  if (!isObject(budget)) return "Costs: quote required.";
  if (budget.status === "ok" && typeof budget.total === "number")
    return `Planner's estimate: ${budget.currency} ${budget.total.toLocaleString("en-US")}. Not a quote.`;
  const missing = Array.isArray(budget.missingInputs)
    ? budget.missingInputs.map((each) => NEEDED[String(each)] ?? String(each))
    : [];
  return missing.length
    ? `Costs: quote required. The planner still needs: ${missing.join(", ")}.`
    : "Costs: quote required.";
}

function control(name: PlanFieldName): Component[] {
  if (name === "channels")
    return [
      {
        id: "channels",
        component: "Column",
        gap: 2,
        children: ["channelsLabel", "channelsGrid"],
      },
      {
        id: "channelsLabel",
        component: "Text",
        size: "sm",
        color: "secondary",
        text: label(name),
      },
      {
        id: "channelsGrid",
        component: "Grid",
        columns: 2,
        gap: 2,
        children: CHANNELS.map(([value]) => `channel_${value}`),
      },
      ...CHANNELS.map(([value, text]) => ({
        id: `channel_${value}`,
        component: "CheckBox",
        label: text,
        value: at(`channel_${value}`),
      })),
    ];
  const { kind, choices } = field(name);
  const base = { id: name, label: label(name), value: at(name) };
  if (choices)
    return [
      {
        ...base,
        component: "Select",
        placeholder: "Not chosen",
        clearable: true,
        options: choices.map(([value, text]) => ({ value, label: text })),
      },
    ];
  if (kind === "long") return [{ ...base, component: "TextArea", rows: 2 }];
  if (kind === "date")
    return [{ ...base, component: "DateTimeInput", enableDate: true }];
  return [
    {
      ...base,
      component: "TextField",
      ...(kind === "count" || kind === "money" ? { variant: "number" } : {}),
    },
  ];
}

/** The operations that draw `drafts`' newest, below the conversation, and close the one before it. */
function draw(drafts: Draft[], drawn: (surface: string) => boolean): Json[] {
  const now = drafts[drafts.length - 1];
  const before = drafts[drafts.length - 2];
  const surfaceId = surfaceOf(now);
  const values = fieldsOf(now);
  const has = channelsIn(values);
  const channel = (value: string) => `channel_${value}`;

  // Which fields differ from the draft, worked out in the browser as the person types.
  const args: Json = {};
  const differs: string[] = [];
  const says: string[] = [];
  for (const name of SHOWN) {
    args[name] = at(name);
    args[`was_${name}`] = values[name] ?? "";
    args[`says_${name}`] = `\n${changeOf(name, values[name])}`;
    const same = `'' + ${name} == was_${name}`;
    differs.push(`!(${same})`);
    says.push(`(${same} ? '' : says_${name} + ${shownNow(name)})`);
  }
  for (const [value, text] of CHANNELS) {
    const name = channel(value);
    args[name] = at(name);
    const changed = has.has(value) ? `!${name}` : name;
    differs.push(`(${changed} ? true : false)`);
    says.push(
      `(${changed} ? ${quoted(`\nChannels: ${has.has(value) ? "remove" : "add"} ${text}`)} : '')`,
    );
  }
  const changed = differs.join(" || ");
  const difference = before ? changes(fieldsOf(before), values) : [];
  const link =
    typeof now.answer.sendLink === "string" ? now.answer.sendLink : undefined;

  const components: Component[] = [
    {
      id: "root",
      component: "Form",
      onSubmit: {
        event: {
          name: "update_shoot_draft",
          userMessage: calc(
            `${quoted(heading(drafts.length))} + ${says.join(" + ")}`,
            args,
          ),
        },
      },
      // The buttons come first: OpenBot folds a form this tall, and would hide them below.
      children: ["title", "status", "costs", "actions", "tabs"],
    },
    {
      id: "title",
      component: "Title",
      text: `${now.input.brand}: ${values.shootName ?? "new photoshoot"}`,
    },
    {
      id: "status",
      component: "Text",
      size: "sm",
      color: "secondary",
      text: `Draft ${drafts.length}. ${difference.length ? `Changed: ${difference.join(". ")}. ` : ""}Nothing is sent, approved or saved.`,
    },
    {
      id: "tabs",
      component: "Tabs",
      tabs: TABS.map(([title], index) => ({ title, child: `tab${index}` })),
    },
    ...TABS.flatMap(([, rows], tab): Component[] => [
      {
        id: `tab${tab}`,
        component: "Column",
        children: rows.map((_, row) => `tab${tab}row${row}`),
      },
      ...rows.flatMap((names, row): Component[] => [
        {
          id: `tab${tab}row${row}`,
          component: "Grid",
          columns: names.length,
          children: names,
        },
        ...names.flatMap(control),
      ]),
    ]),
    {
      id: "costs",
      component: "Text",
      size: "sm",
      color: "secondary",
      text: costs(now.answer),
    },
    {
      id: "actions",
      component: "Row",
      wrap: "wrap",
      children: link ? ["update", "send"] : ["update"],
    },
    {
      id: "update",
      component: "Button",
      label: "Update draft",
      variant: "primary",
      submit: true,
      disabled: calc(`!(${changed})`, args),
    },
    // The link holds this draft, so it waits while the form holds something else.
    ...(link
      ? [
          {
            id: "send",
            component: "Button",
            label: "Check and send for review",
            href: link,
            disabled: calc(changed, args),
          },
        ]
      : []),
  ];

  const closed: Json[] =
    before && drawn(surfaceOf(before))
      ? [
          {
            version: "1.0",
            updateComponents: {
              surfaceId: surfaceOf(before),
              // Its height stays: a form that shrank above the reader left them on an empty screen.
              components: [
                {
                  id: "status",
                  component: "Text",
                  size: "sm",
                  text: `Draft ${drafts.length - 1}, replaced by draft ${drafts.length} below.`,
                },
                { id: "actions", component: "Row", children: [] },
              ],
            },
          },
        ]
      : [];
  return [
    ...closed,
    {
      version: "1.0",
      createSurface: {
        surfaceId,
        dataModel: {
          ...Object.fromEntries(
            SHOWN.map((name) => [name, values[name] ?? ""]),
          ),
          ...Object.fromEntries(
            CHANNELS.map(([value]) => [channel(value), has.has(value)]),
          ),
        },
      },
    },
    { version: "1.0", updateComponents: { surfaceId, components } },
  ];
}

/** The planner request a sent form asks for, or nothing when it is not wholly understood. */
function requested(text: string, drafts: Draft[]): Json | undefined {
  const [first, ...lines] = text.split("\n");
  const last = drafts[drafts.length - 1];
  // A form of an earlier draft would undo what came after it.
  if (first !== heading(drafts.length) || !lines.length) return undefined;
  const was = fieldsOf(last);
  const sent: PlanFieldValues = {};
  const channels = channelsIn(was);
  let long: PlanFieldName | undefined;
  for (const line of lines) {
    const [, verb, named] = /^Channels: (add|remove) (.+)$/.exec(line) ?? [];
    const channel = CHANNELS.find(([, each]) => each === named)?.[0];
    const name = SHOWN.find((each) =>
      line.startsWith(changeOf(each, was[each])),
    );
    if (channel) {
      long = undefined;
      if (verb === "add") channels.add(channel);
      else channels.delete(channel);
      sent.channels = [...channels].filter(Boolean).join("\n");
    } else if (name) {
      const value = line.slice(changeOf(name, was[name]).length);
      sent[name] =
        value === EMPTY
          ? ""
          : (field(name).choices?.find(([, each]) => each === value)?.[0] ??
            value);
      long = field(name).kind === "long" ? name : undefined;
    } else if (long) sent[long] += `\n${line}`;
    else return undefined;
  }
  const { request } = fromFieldValues(sent);
  const cleared = Object.keys(sent).filter((name) => !(name in request));
  return Object.fromEntries(
    Object.entries({ ...last.input, ...request }).filter(
      ([name]) => !cleared.includes(name),
    ),
  );
}

/** The call this step makes without asking the model, when it is one of the form's two. */
export function draftFormCall(options: Json): Call | undefined {
  const offered = new Set(list(options.tools).map(({ name }) => name));
  if (!offered.has("render_ui")) return undefined;
  // OpenBot's own notes to the model come as user messages, and are not the person's.
  const messages = list(options.prompt).filter(
    ({ role, content }) => role !== "user" || typed(textOf(content)).trim(),
  );
  const calls = new Map<unknown, Planned>();
  const drafts: Draft[] = [];
  let surfaces = "";
  for (const { content } of messages)
    for (const part of list(content)) {
      if (part.type === "tool-call") {
        const { name, input } = called(part.toolName, part.input);
        if (name === "render_ui") surfaces += JSON.stringify(input);
        if (PLANNER.test(name) && isObject(input))
          calls.set(part.toolCallId, {
            toolName: String(part.toolName),
            name,
            input,
          });
      }
      const call = calls.get(part.toolCallId);
      if (part.type !== "tool-result" || !call) continue;
      const answer = plannerAnswer(part.output);
      // A refusal or a failure is the model's to explain, and leaves the last draft standing.
      if (answer && isObject(answer.plan))
        drafts.push({ ...call, id: String(part.toolCallId), answer });
    }
  const newest = drafts[drafts.length - 1];
  const last = messages[messages.length - 1];
  if (!newest || !last) return undefined;

  if (last.role === "tool")
    return list(last.content).some(({ toolCallId }) => toolCallId === newest.id)
      ? {
          toolName: "render_ui",
          input: {
            target: "chat",
            operations: draw(drafts, (id) => surfaces.includes(`"${id}"`)),
          },
        }
      : undefined;

  if (last.role !== "user" || !offered.has(newest.toolName)) return undefined;
  const request = requested(typed(textOf(last.content)).trim(), drafts);
  if (!request) return undefined;
  return {
    toolName: newest.toolName,
    input:
      newest.toolName === "call_found_tool"
        ? { name: newest.name, arguments: request }
        : request,
  };
}

type Ask = (options: Json) => PromiseLike<Json>;

/** `model`, with the draft form's two calls made for it. */
export function withDraftForm<M>(model: M): M {
  const inner = model as unknown as Json & { doGenerate: Ask; doStream: Ask };
  return {
    specificationVersion: inner.specificationVersion,
    provider: inner.provider,
    modelId: inner.modelId,
    supportedUrls: inner.supportedUrls,
    doGenerate: (options: Json) => inner.doGenerate(options),
    doStream: async (options: Json) => {
      const call = draftFormCall(options);
      if (!call) return inner.doStream(options);
      const id = `shoot-${crypto.randomUUID()}`;
      const { toolName } = call;
      const input = JSON.stringify(call.input);
      const none = { total: 0 };
      const parts: Json[] = [
        { type: "stream-start", warnings: [] },
        { type: "tool-input-start", id, toolName },
        { type: "tool-input-delta", id, delta: input },
        { type: "tool-input-end", id },
        { type: "tool-call", toolCallId: id, toolName, input },
        {
          type: "finish",
          finishReason: { unified: "tool-calls", raw: undefined },
          usage: { inputTokens: none, outputTokens: none },
        },
      ];
      return {
        stream: new ReadableStream<Json>({
          start(out) {
            for (const part of parts) out.enqueue(part);
            out.close();
          },
        }),
      };
    },
  } as unknown as M;
}
