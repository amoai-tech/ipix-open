/**
 * The plan draft_shoot_plan answered with, as a form in the chat (IPI-1508).
 *
 * Drawn with OpenBot's own components through `render_ui`, the tool OpenBot offers every Bot. This
 * code writes both calls, not the model: planner answer to form, and a sent form to the next planner
 * request. So no field is dropped, renamed or made up on the way. The form only drafts. Sending,
 * approving and saving stay on the review page, which signs the person in itself.
 */
import {
  type Ask,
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
  toFieldValues,
} from "./plan-fields.ts";

type Component = Json & { id: string; component: string };
export type Call = { toolName: string; input: Json };
type Planned = Call & { name: string };
/** `untitled` names its shoot while it has no title. */
type Draft = Planned & { id: string; answer: Json; untitled: string };
/** The drafts of one shoot, oldest first. A chat can hold several shoots. */
type Shoot = Draft[];

/** A plan's fields as text. A list is one entry per line. */
type Values = Map<PlanFieldName, string>;

const FIELDS = new Map(
  Object.entries(PLAN_FIELDS) as [PlanFieldName, PlanField][],
);
const field = (name: PlanFieldName) => FIELDS.get(name) as PlanField;
const isLong = (name: PlanFieldName) => field(name).kind === "long";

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
  (value || "empty");
/** The same, worked out in the browser. */
const shownNow = (name: PlanFieldName) =>
  (field(name).choices ?? []).reduceRight(
    (otherwise, [value, text]) =>
      `(${name} == ${quoted(value)} ? ${quoted(text)} : ${otherwise})`,
    `'' + ${name}`,
  );

/** What stands before a changed field's new value. A long text is not said twice. */
const changeOf = (name: PlanFieldName, was?: string) =>
  isLong(name) ? `${label(name)} → ` : `${label(name)}: ${shown(name, was)} → `;

/** An emptied field, said without a value: any word there could be what the person typed. */
const removed = (name: PlanFieldName) => `${label(name)} removed`;
/** Said before the long texts themselves, so a line inside one is never taken for another field. */
const rewritten = (name: PlanFieldName) => `${label(name)} changed`;

const channelsIn = (values: Values) =>
  new Set(values.get("channels")?.split("\n"));
const fieldsOf = ({ input }: Draft): Values =>
  new Map(
    Object.entries(toFieldValues(input as never)) as [PlanFieldName, string][],
  );
const titleOf = (draft: Draft) =>
  `${String(draft.input.brand)}: ${fieldsOf(draft).get("shootName") ?? draft.untitled}`.replace(
    /\s+/g,
    " ",
  );
const newestOf = (shoot: Shoot) => shoot[shoot.length - 1];
/** Names the shoot and the draft, so a form changes only the draft it shows. */
const heading = (shoot: Shoot) =>
  `Update ${titleOf(newestOf(shoot))}, draft ${shoot.length}:`;
const surfaceOf = ({ id }: Draft) => `shoot-draft-${id}`;

/** What changed between two drafts, as a person reads it. */
function changes(before: Values, after: Values): string[] {
  const [had, has] = [channelsIn(before), channelsIn(after)];
  const fields = SHOWN.flatMap((name) => {
    const [was, is] = [before.get(name) ?? "", after.get(name) ?? ""];
    if (was === is) return [];
    if (!is) return [removed(name)];
    return isLong(name)
      ? [rewritten(name)]
      : [changeOf(name, was) + shown(name, is)];
  });
  const channels = CHANNELS.flatMap(([value, text]) =>
    had.has(value) === has.has(value)
      ? []
      : [`${text} ${has.has(value) ? "added" : "removed"}`],
  );
  return [...fields, ...channels];
}

const NEEDED = new Map([
  ["crewCount", "crew size"],
  ["studioType", "studio type"],
  ["shotCount", "shot list"],
  ["shootDays", "shoot days"],
]);

function costs(answer: Json): string {
  const budget = isObject(answer.plan) ? answer.plan.budgetResult : undefined;
  if (!isObject(budget)) return "Costs: quote required.";
  if (budget.status === "ok" && typeof budget.total === "number")
    return `Planner's estimate: ${String(budget.currency)} ${budget.total.toLocaleString("en-US")}. Not a quote.`;
  const missing = Array.isArray(budget.missingInputs)
    ? budget.missingInputs.map(
        (each) => NEEDED.get(String(each)) ?? String(each),
      )
    : [];
  return missing.length
    ? `Costs: quote required. The planner still needs: ${missing.join(", ")}.`
    : "Costs: quote required.";
}

const channelId = (value: string) => `channel_${value}`;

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
        children: CHANNELS.map(([value]) => channelId(value)),
      },
      ...CHANNELS.map(([value, text]) => ({
        id: channelId(value),
        component: "CheckBox",
        label: text,
        value: at(channelId(value)),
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

/** What the browser works out as the person types: whether the form differs, and the words to send. */
function watched(shoot: Shoot) {
  const values = fieldsOf(newestOf(shoot));
  const has = channelsIn(values);
  const fields = SHOWN.map((name) => {
    const was = values.get(name) ?? "";
    const same = `'' + ${name} == was_${name}`;
    const empty = `'' + ${name} == ''`;
    const text = `says_${name} + ${shownNow(name)}`;
    const change = isLong(name) ? quoted(`\n${rewritten(name)}`) : text;
    return {
      args: [
        [name, at(name)],
        [`was_${name}`, was],
        [`says_${name}`, `\n${changeOf(name, was)}`],
      ],
      differs: `!(${same})`,
      says: `(${same} ? '' : (${empty} ? ${quoted(`\n${removed(name)}`)} : ${change}))`,
      text: isLong(name) ? `(${same} || ${empty} ? '' : ${text})` : "''",
    };
  });
  const channels = CHANNELS.map(([value, text]) => {
    const name = channelId(value);
    const on = has.has(value);
    const differs = `(${on ? `!${name}` : name} ? true : false)`;
    const change = quoted(`\nChannels: ${on ? "remove" : "add"} ${text}`);
    return {
      args: [[name, at(name)]],
      differs,
      says: `(${differs} ? ${change} : '')`,
    };
  });
  const all = [...fields, ...channels];
  const said = [
    "heading",
    ...all.map(({ says }) => says),
    ...fields.map(({ text }) => text),
  ];
  const args: Json = {
    heading: heading(shoot),
    ...Object.fromEntries(all.flatMap((each) => each.args)),
  };
  const changed = all.map(({ differs }) => differs).join(" || ");
  return {
    changed: calc(changed, args),
    unchanged: calc(`!(${changed})`, args),
    message: calc(said.join(" + "), args),
  };
}

const note = (id: string, text: string): Component => ({
  id,
  component: "Text",
  size: "sm",
  color: "secondary",
  text,
});

/** The title, what changed, what costs still need, and the buttons. */
function top(shoot: Shoot): Component[] {
  const now = newestOf(shoot);
  const before = shoot.at(-2);
  const { changed, unchanged, message } = watched(shoot);
  const difference = before ? changes(fieldsOf(before), fieldsOf(now)) : [];
  const said = difference.length ? `Changed: ${difference.join(". ")}. ` : "";
  const { sendLink } = now.answer;
  // The link holds this draft, so it waits while the form holds something else.
  const send: Component[] =
    typeof sendLink === "string"
      ? [
          {
            id: "send",
            component: "Button",
            label: "Check and send for review",
            href: sendLink,
            disabled: changed,
          },
        ]
      : [];
  return [
    {
      id: "root",
      component: "Form",
      onSubmit: {
        event: { name: "update_shoot_draft", userMessage: message },
      },
      // The buttons come first: OpenBot folds a form this tall, and would hide them below.
      children: ["title", "status", "costs", "actions", "tabs"],
    },
    { id: "title", component: "Title", text: titleOf(now) },
    note(
      "status",
      `Draft ${shoot.length}. ${said}Nothing is sent, approved or saved.`,
    ),
    note("costs", costs(now.answer)),
    {
      id: "actions",
      component: "Row",
      wrap: "wrap",
      children: ["update", ...send.map(({ id }) => id)],
    },
    {
      id: "update",
      component: "Button",
      label: "Update draft",
      variant: "primary",
      submit: true,
      disabled: unchanged,
    },
    ...send,
  ];
}

/** The fields. They are the same for every draft: the values are in the surface's data. */
const FORM_FIELDS: Component[] = [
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
];

/** The operations that draw a shoot's newest draft below the conversation, and close the one before. */
function draw(shoot: Shoot, surfaces: string): Json[] {
  const surfaceId = surfaceOf(newestOf(shoot));
  const values = fieldsOf(newestOf(shoot));
  const has = channelsIn(values);
  const before = shoot.at(-2);
  // Its height stays: a form that shrank above the reader left them on an empty screen.
  const closed: Component[] = [
    note(
      "status",
      `Draft ${shoot.length - 1}, replaced by draft ${shoot.length} below.`,
    ),
    { id: "actions", component: "Row", children: [] },
  ];
  return [
    ...(before && surfaces.includes(`"${surfaceOf(before)}"`)
      ? [
          {
            version: "1.0",
            updateComponents: {
              surfaceId: surfaceOf(before),
              components: closed,
            },
          },
        ]
      : []),
    {
      version: "1.0",
      createSurface: {
        surfaceId,
        dataModel: Object.fromEntries([
          ...SHOWN.map((name) => [name, values.get(name) ?? ""]),
          ...CHANNELS.map(([value]) => [channelId(value), has.has(value)]),
        ]),
      },
    },
    {
      version: "1.0",
      updateComponents: {
        surfaceId,
        components: [...top(shoot), ...FORM_FIELDS],
      },
    },
  ];
}

/** Splits `lines` into the long texts `names`, in that order. False when a line could start either. */
function readTexts(lines: string[], names: PlanFieldName[], sent: Values) {
  const starts = names.map((name, index) => {
    const found = lines.flatMap((line, at) =>
      line.startsWith(changeOf(name)) ? [at] : [],
    );
    return index === 0 || found.length === 1 ? found[0] : undefined;
  });
  if (starts[0] !== 0) return false;
  for (const [index, name] of names.entries()) {
    const start = starts.at(index);
    if (start === undefined) return false;
    const text = lines.slice(start, starts.slice(index + 1).at(0)).join("\n");
    sent.set(name, text.slice(changeOf(name).length));
  }
  return true;
}

/** The planner request a sent form asks for, or nothing when it is not wholly understood. */
function requested(text: string, last: Draft): Json | undefined {
  const lines = text.split("\n").slice(1);
  if (!lines.length) return undefined;
  const was = fieldsOf(last);
  const sent: Values = new Map();
  const channels = channelsIn(was);
  const texts: PlanFieldName[] = [];
  for (const [index, line] of lines.entries()) {
    const long = SHOWN.find((each) => isLong(each) && line === rewritten(each));
    const gone = SHOWN.find((each) => line === removed(each));
    const name = SHOWN.find(
      (each) => !isLong(each) && line.startsWith(changeOf(each, was.get(each))),
    );
    const [, verb, named] = /^Channels: (add|remove) (.+)$/.exec(line) ?? [];
    const channel = CHANNELS.find(([, each]) => each === named)?.[0];
    if (long) texts.push(long);
    else if (gone) sent.set(gone, "");
    else if (name) {
      const value = line.slice(changeOf(name, was.get(name)).length);
      sent.set(
        name,
        field(name).choices?.find(([, each]) => each === value)?.[0] ?? value,
      );
    } else if (channel) {
      if (verb === "add") channels.add(channel);
      else channels.delete(channel);
      sent.set("channels", [...channels].filter(Boolean).join("\n"));
    } else if (texts.length && readTexts(lines.slice(index), texts, sent))
      break;
    else return undefined;
  }
  // A text said to have changed has to follow.
  if (texts.some((name) => !sent.has(name))) return undefined;
  const { request } = fromFieldValues(Object.fromEntries(sent));
  const cleared: string[] = [...sent.keys()].filter(
    (name) => !(name in request),
  );
  return Object.fromEntries(
    Object.entries({ ...last.input, ...request }).filter(
      ([name]) => !cleared.includes(name),
    ),
  );
}

/**
 * Adds a draft to its shoot: the one whose form asked for it, or one of the same brand and title.
 * Anything else is a shoot of its own, so an unrelated request never closes a form in use.
 */
function addDraft(
  draft: Planned & Pick<Draft, "id" | "answer">,
  shoots: Shoot[],
  heard: string,
) {
  const ofBrand = shoots.filter(
    (shoot) => newestOf(shoot).input.brand === draft.input.brand,
  );
  const untitled = `new photoshoot${ofBrand.length ? ` ${ofBrand.length + 1}` : ""}`;
  const added = { ...draft, untitled };
  const title = fieldsOf(added).get("shootName");
  const shoot =
    shoots.findLast((each) => heading(each) === heard) ??
    ofBrand.findLast(
      (each) => title && fieldsOf(newestOf(each)).get("shootName") === title,
    );
  if (shoot) shoot.push({ ...added, untitled: newestOf(shoot).untitled });
  else shoots.push([added]);
}

/** Every shoot drafted in the conversation, and the surfaces drawn in it. */
function readShoots(messages: Json[]) {
  const calls = new Map<unknown, Planned>();
  const shoots: Shoot[] = [];
  /** The first line of what the person said last. */
  let heard = "";
  let surfaces = "";
  for (const { role, content } of messages) {
    if (role === "user") heard = typed(textOf(content)).trim().split("\n")[0];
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
      if (!answer || !isObject(answer.plan)) continue;
      addDraft({ ...call, id: String(part.toolCallId), answer }, shoots, heard);
    }
  }
  return { shoots, surfaces, heard };
}

/** The call this step makes without asking the model, when it is one of the form's two. */
export function draftFormCall(options: Json): Call | undefined {
  const offered = new Set(list(options.tools).map(({ name }) => name));
  if (!offered.has("render_ui")) return undefined;
  // OpenBot's own notes to the model come as user messages, and are not the person's.
  const messages = list(options.prompt).filter(
    ({ role, content }) => role !== "user" || typed(textOf(content)).trim(),
  );
  const { shoots, surfaces, heard } = readShoots(messages);
  const last = messages.at(-1);

  if (last?.role === "tool") {
    const answered = new Set(
      list(last.content).map(({ toolCallId }) => toolCallId),
    );
    const operations = shoots
      .filter((shoot) => answered.has(newestOf(shoot).id))
      .flatMap((shoot) => draw(shoot, surfaces));
    return operations.length
      ? { toolName: "render_ui", input: { target: "chat", operations } }
      : undefined;
  }

  // A form of an earlier draft matches no shoot: it would undo what came after it. Two shoots that
  // came to share a title both match, and which one was meant is the model's to ask.
  const [shoot, ...others] = shoots.filter((each) => heading(each) === heard);
  if (last?.role !== "user" || !shoot || others.length) return undefined;
  const { toolName, name } = newestOf(shoot);
  const text = typed(textOf(last.content)).trim();
  const request = requested(text, newestOf(shoot));
  if (!request || !offered.has(toolName)) return undefined;
  return {
    toolName,
    input:
      toolName === "call_found_tool" ? { name, arguments: request } : request,
  };
}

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
