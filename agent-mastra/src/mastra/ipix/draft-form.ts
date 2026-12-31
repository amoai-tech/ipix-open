/**
 * The plan draft_shoot_plan answered with, as a form in the chat (IPI-1508).
 *
 * Drawn with OpenBot's own components through `render_ui`, the tool OpenBot offers every Bot. This
 * code writes the calls, not the model: planner answer to form, a sent form to the next planner
 * request, and "Save this shoot" to save_shoot_plan with the planner's own values (IPI-1611). So no
 * field is dropped, renamed or made up on the way. The button only asks: OpenBot's approval card is
 * where the person approves, and iPix saves nothing without it.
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
  type Call,
  CHANNELS,
  changeOf,
  channelsIn,
  type Draft,
  draw,
  drawnIn,
  drawSaved,
  field,
  fieldsOf,
  heading,
  isLong,
  newestOf,
  type Planned,
  removed,
  rewritten,
  SHOWN,
  type Shoot,
  saving,
  type Values,
} from "./draft-form-view.ts";
import { fromFieldValues, type PlanFieldName } from "./plan-fields.ts";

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

/** Drops a shoot's newest draft where only an earlier one reached the screen: that form is the one in use. */
function dropUnseen(shoot: Shoot, surfaces: string) {
  while (
    !drawnIn(surfaces, newestOf(shoot)) &&
    shoot.some((draft) => drawnIn(surfaces, draft))
  )
    shoot.pop();
}

/**
 * Adds a draft to its shoot: the one whose form asked for it, or one of the same brand and title.
 * Anything else is a shoot of its own, so an unrelated request never closes a form in use.
 */
function addDraft(
  draft: Planned & Pick<Draft, "id" | "answer">,
  shoots: Shoot[],
  heard: string,
  surfaces: string,
) {
  const ofBrand = shoots.filter(
    (shoot) => newestOf(shoot).input.brand === draft.input.brand,
  );
  const added = { ...draft, number: shoots.length + 1 };
  const title = fieldsOf(added).get("shootName");
  const shoot =
    shoots.findLast((each) => heading(each) === heard) ??
    ofBrand.findLast(
      (each) => title && fieldsOf(newestOf(each)).get("shootName") === title,
    );
  if (!shoot) return void shoots.push([added]);
  dropUnseen(shoot, surfaces);
  shoot.push({ ...added, number: newestOf(shoot).number });
}

/** The tool that saves what a draft's tool drafted. */
const saverOf = (name: string) =>
  name.replace(/draft_shoot_plan$/, "save_shoot_plan");

/** Marks the draft a finished save stored. */
function markSaved(shoots: Shoot[], id: string, input: Json, answer?: Json) {
  if (answer?.saved !== true) return;
  const draft = shoots.flat().findLast(({ answer: { save } }) => {
    if (!isObject(save)) return false;
    return Object.entries(save).every(([key, value]) => input[key] === value);
  });
  if (draft) draft.savedBy = id;
}

/** Every shoot drafted in the conversation, and the surfaces drawn in it. */
function readShoots(messages: Json[]) {
  const calls = new Map<unknown, Planned>();
  const saves = new Map<unknown, Json>();
  const shoots: Shoot[] = [];
  /** The first line of what the person said last. */
  let heard = "";
  let surfaces = "";
  for (const { role, content } of messages) {
    if (role === "user") {
      heard = typed(textOf(content)).trim().split("\n")[0];
      for (const shoot of shoots) dropUnseen(shoot, surfaces);
    }
    for (const part of list(content)) {
      if (part.type === "tool-call") {
        const { name, input } = called(part.toolName, part.input);
        if (name === "render_ui") surfaces += JSON.stringify(input);
        if (name.endsWith("save_shoot_plan") && isObject(input))
          saves.set(part.toolCallId, input);
        if (PLANNER.test(name) && isObject(input))
          calls.set(part.toolCallId, {
            toolName: String(part.toolName),
            name,
            input,
          });
      }
      const saved = saves.get(part.toolCallId);
      if (part.type === "tool-result" && saved)
        markSaved(
          shoots,
          String(part.toolCallId),
          saved,
          plannerAnswer(part.output),
        );
      const call = calls.get(part.toolCallId);
      if (part.type !== "tool-result" || !call) continue;
      const answer = plannerAnswer(part.output);
      // A refusal or a failure is the model's to explain, and leaves the last draft standing.
      if (!answer || !isObject(answer.plan)) continue;
      addDraft(
        { ...call, id: String(part.toolCallId), answer },
        shoots,
        heard,
        surfaces,
      );
    }
  }
  return { shoots, surfaces, heard };
}

const offeredIn = (options: Json) =>
  new Set(list(options.tools).map(({ name }) => name));
/** OpenBot's own notes to the model come as user messages, and are not the person's. */
const messagesIn = (options: Json) =>
  list(options.prompt).filter(
    ({ role, content }) => role !== "user" || typed(textOf(content)).trim(),
  );

/** What a form of an earlier draft is answered with: the model could redraft it over what came after. */
export function replacedFormReply(options: Json): string | undefined {
  const messages = messagesIn(options);
  if (!offeredIn(options).has("render_ui") || messages.at(-1)?.role !== "user")
    return undefined;
  const { shoots, heard } = readShoots(messages);
  if (shoots.some((shoot) => heading(shoot) === heard)) return undefined;
  const asked = shoots.find((shoot) => saving(shoot) === heard);
  if (asked)
    return newestOf(asked).savedBy
      ? "This plan is already saved, so nothing was saved again."
      : undefined;
  for (const shoot of shoots)
    for (let draft = 1; draft < shoot.length; draft++)
      if (
        [heading, saving].some((says) => says(shoot.slice(0, draft)) === heard)
      )
        return `Draft ${draft} was replaced by draft ${shoot.length}, so nothing was changed. Please make the change in the form of draft ${shoot.length}.`;
  return undefined;
}

/** The call this step makes without asking the model, when it is one of the form's. */
export function draftFormCall(options: Json): Call | undefined {
  const offered = offeredIn(options);
  if (!offered.has("render_ui")) return undefined;
  const messages = messagesIn(options);
  const { shoots, surfaces, heard } = readShoots(messages);
  const last = messages.at(-1);

  if (last?.role === "tool") {
    const answered = new Set(
      list(last.content).map(({ toolCallId }) => toolCallId),
    );
    const operations = shoots
      .filter((shoot) => answered.has(newestOf(shoot).id))
      .flatMap((shoot) => draw(shoot, surfaces));
    for (const shoot of shoots) {
      const newest = newestOf(shoot);
      if (answered.has(newest.savedBy) && drawnIn(surfaces, newest))
        operations.push(drawSaved(shoot));
    }
    return operations.length
      ? { toolName: "render_ui", input: { target: "chat", operations } }
      : undefined;
  }

  if (last?.role !== "user") return undefined;
  const text = typed(textOf(last.content)).trim();
  const call = (toolName: string, name: string, input: Json) =>
    offered.has(toolName)
      ? {
          toolName,
          input:
            toolName === "call_found_tool" ? { name, arguments: input } : input,
        }
      : undefined;
  const toSave = shoots.find((each) => saving(each) === text);
  if (toSave) {
    const { toolName, name, answer, savedBy } = newestOf(toSave);
    return isObject(answer.save) && !savedBy
      ? call(saverOf(toolName), saverOf(name), answer.save)
      : undefined;
  }
  const shoot = shoots.find((each) => heading(each) === heard);
  if (!shoot) return undefined;
  const draft = newestOf(shoot);
  const request = requested(text, draft);
  return request && call(draft.toolName, draft.name, request);
}

function callParts({ toolName, input }: Call): Json[] {
  const id = `shoot-${crypto.randomUUID()}`;
  const delta = JSON.stringify(input);
  return [
    { type: "tool-input-start", id, toolName },
    { type: "tool-input-delta", id, delta },
    { type: "tool-input-end", id },
    { type: "tool-call", toolCallId: id, toolName, input: delta },
  ];
}

function textParts(delta: string): Json[] {
  const id = `shoot-${crypto.randomUUID()}`;
  return [
    { type: "text-start", id },
    { type: "text-delta", id, delta },
    { type: "text-end", id },
  ];
}

/** `model`, with the draft form's calls made for it. */
export function withDraftForm<M>(model: M): M {
  const inner = model as unknown as Json & { doGenerate: Ask; doStream: Ask };
  return {
    specificationVersion: inner.specificationVersion,
    provider: inner.provider,
    modelId: inner.modelId,
    supportedUrls: inner.supportedUrls,
    doGenerate: (options: Json) => inner.doGenerate(options),
    doStream: async (options: Json) => {
      const reply = replacedFormReply(options);
      const call = draftFormCall(options);
      if (!reply && !call) return inner.doStream(options);
      const none = { total: 0 };
      const parts: Json[] = [
        { type: "stream-start", warnings: [] },
        ...(call ? callParts(call) : textParts(reply ?? "")),
        {
          type: "finish",
          finishReason: {
            unified: call ? "tool-calls" : "stop",
            raw: undefined,
          },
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
