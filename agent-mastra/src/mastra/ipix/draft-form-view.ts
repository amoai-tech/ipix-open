/** How a drafted shoot plan looks as a form in the chat, and the words it sends (IPI-1508). */
import { isObject, type Json } from "../verified-costs.ts";
import {
  PLAN_FIELDS,
  type PlanField,
  type PlanFieldName,
  toFieldValues,
} from "./plan-fields.ts";

type Component = Json & { id: string; component: string };
export type Call = { toolName: string; input: Json };
export type Planned = Call & { name: string };
/** `number` counts the shoots of the conversation, and never changes, whatever a shoot is renamed to. */
export type Draft = Planned & {
  id: string;
  answer: Json;
  number: number;
  /** The save call that stored it. */
  savedBy?: string;
};
/** The drafts of one shoot, oldest first. A chat can hold several shoots. */
export type Shoot = Draft[];

/** A plan's fields as text. A list is one entry per line. */
export type Values = Map<PlanFieldName, string>;

const FIELDS = new Map(
  Object.entries(PLAN_FIELDS) as [PlanFieldName, PlanField][],
);
export const field = (name: PlanFieldName) => FIELDS.get(name) as PlanField;
export const isLong = (name: PlanFieldName) => field(name).kind === "long";
const isNumber = (name: PlanFieldName) =>
  ["count", "money"].includes(field(name).kind);

/** Each tab's rows, one or two fields wide. */
const TABS: [title: string, rows: PlanFieldName[][]][] = [
  ["Brief", [["shootName", "location"], ["objective"], ["brief"]]],
  [
    "Images and videos",
    [
      ["productCount", "modelCount"],
      ["imageCount", "videoCount"],
      ["talent", "shootType"],
      ["channels"],
    ],
  ],
  [
    "Budget and dates",
    [
      ["budgetCeiling", "currency"],
      ["scheduleStartDate", "scheduleEndDate"],
      ["crewCount", "studioType"],
    ],
  ],
  // Without these a plan cannot be saved, so the person must be able to give them here (IPI-1611).
  [
    "Production",
    [
      ["mediaType", "lighting"],
      ["setBackground", "crew"],
      ["studio", "equipment"],
    ],
  ],
];
export const SHOWN = TABS.flatMap(([, rows]) => rows.flat()).filter(
  (name) => name !== "channels",
);
export const CHANNELS = PLAN_FIELDS.channels.choices as [string, string][];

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
  (value.replace(/\s+/g, " ") || "empty");
/** The same, worked out in the browser. */
const shownNow = (name: PlanFieldName) =>
  (field(name).choices ?? []).reduceRight(
    (otherwise, [value, text]) =>
      `(${name} == ${quoted(value)} ? ${quoted(text)} : ${otherwise})`,
    `'' + ${name}`,
  );

/** What stands before a changed field's new value. A long text is not said twice. */
export const changeOf = (name: PlanFieldName, was?: string) =>
  isLong(name) ? `${label(name)} → ` : `${label(name)}: ${shown(name, was)} → `;

/** An emptied field, said without a value: any word there could be what the person typed. */
export const removed = (name: PlanFieldName) => `${label(name)} removed`;
/** Said before the long texts themselves, so a line inside one is never taken for another field. */
export const rewritten = (name: PlanFieldName) => `${label(name)} changed`;

export const channelsIn = (values: Values) =>
  new Set(values.get("channels")?.split("\n"));
export const fieldsOf = ({ input }: Draft): Values =>
  new Map(
    Object.entries(toFieldValues(input as never)) as [PlanFieldName, string][],
  );
const titleOf = (draft: Draft) =>
  `${String(draft.input.brand)}: ${fieldsOf(draft).get("shootName") ?? "new photoshoot"}`.replace(
    /\s+/g,
    " ",
  );
export const newestOf = (shoot: Shoot) => shoot[shoot.length - 1];
const placeOf = (shoot: Shoot) => {
  const { number } = newestOf(shoot);
  return `${number > 1 ? `shoot ${number} ` : ""}draft ${shoot.length}`;
};
/**
 * Names the shoot and the draft, so a form changes only the draft it shows. The numbers stand last,
 * after the only comma that counts: no brand or title can pass for another shoot's.
 */
export const heading = (shoot: Shoot) =>
  `Update ${titleOf(newestOf(shoot))}, ${placeOf(shoot)}:`;
/** What the save button says for the person. It only asks: OpenBot's own card is where they approve. */
export const saving = (shoot: Shoot) =>
  `Save ${titleOf(newestOf(shoot))}, ${placeOf(shoot)}.`;
/** Whether a draft's form is in what was drawn: the cost rule can keep one off the screen. */
export const drawnIn = (surfaces: string, { id }: Draft) =>
  surfaces.includes(`"${surfaceOf(id)}"`);
const surfaceOf = (id: string) => `shoot-draft-${id}`;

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
  const over = isObject(answer.costs) ? answer.costs.overBudget : undefined;
  return [estimate(answer), over].filter(Boolean).join(" ");
}

function estimate(answer: Json): string {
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
      ...(isNumber(name) ? { variant: "number" } : {}),
    },
  ];
}

/** What the browser works out as the person types: whether the form differs, and the words to send. */
function watched(shoot: Shoot) {
  const values = fieldsOf(newestOf(shoot));
  const has = channelsIn(values);
  const fields = SHOWN.map((name) => {
    const was = values.get(name) ?? "";
    // OpenBot keeps a cleared number as 0, which no field here takes.
    const now = isNumber(name)
      ? `('' + ${name} == '0' ? '' : '' + ${name})`
      : `'' + ${name}`;
    const same = `${now} == was_${name}`;
    const empty = `${now} == ''`;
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

/** Only for a draft the planner says can be saved. It waits while the form holds something else. */
const saveButton = (shoot: Shoot, disabled: Json): Component[] =>
  isObject(newestOf(shoot).answer.save)
    ? [
        {
          id: "save",
          component: "Button",
          label: "Save this shoot",
          onClick: {
            event: { name: "save_shoot_draft", userMessage: saving(shoot) },
          },
          disabled,
        },
      ]
    : [];

/** The title, what changed, what costs still need, and the buttons. */
function top(shoot: Shoot): Component[] {
  const now = newestOf(shoot);
  const before = shoot.at(-2);
  const { changed, unchanged, message } = watched(shoot);
  const difference = before ? changes(fieldsOf(before), fieldsOf(now)) : [];
  const said = difference.length ? `Changed: ${difference.join(". ")}. ` : "";
  const save = saveButton(shoot, changed);
  const { neededToSave } = now.answer;
  const needs = Array.isArray(neededToSave)
    ? ` To save it, the plan still needs: ${neededToSave.join("; ")}.`
    : "";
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
      `${placeOf(shoot).replace(/^./, (first) => first.toUpperCase())}. ${said}Not saved.${needs}`,
    ),
    note("costs", costs(now.answer)),
    {
      id: "actions",
      component: "Row",
      wrap: "wrap",
      children: ["update", ...save.map(({ id }) => id)],
    },
    {
      id: "update",
      component: "Button",
      label: "Update draft",
      variant: "primary",
      submit: true,
      disabled: unchanged,
    },
    ...save,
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

/** Ends a form's use: what became of it, and no buttons. */
function closed(draft: Draft, text: string): Json {
  // Its height stays: a form that shrank above the reader left them on an empty screen.
  const components: Component[] = [
    note("status", text),
    { id: "actions", component: "Row", children: [] },
  ];
  return {
    version: "1.0",
    updateComponents: { surfaceId: surfaceOf(draft.id), components },
  };
}

/** The operation that shows a saved draft as saved, so it is not saved twice. */
export const drawSaved = (shoot: Shoot): Json =>
  closed(newestOf(shoot), `Draft ${shoot.length}, saved.`);

/** The operations that draw a shoot's newest draft below the conversation, and close the one before. */
export function draw(shoot: Shoot, surfaces: string): Json[] {
  const surfaceId = surfaceOf(newestOf(shoot).id);
  const values = fieldsOf(newestOf(shoot));
  const has = channelsIn(values);
  const before = shoot.at(-2);
  return [
    ...(before && !before.savedBy && drawnIn(surfaces, before)
      ? [
          closed(
            before,
            `Draft ${shoot.length - 1}, replaced by draft ${shoot.length} below.`,
          ),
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
