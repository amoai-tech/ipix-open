/**
 * No cost reaches the person unless they gave it or the iPix planner worked it out (IPI-1493).
 *
 * Told in its instructions to quote only the planner's costs, a model still made up budgets when the
 * planner was disconnected or could not price the shoot (staging, 27 and 29 December 2026). So this
 * reads what the model wrote before anyone else does: text is let go a line at a time, thinking and
 * tool calls once they are whole, and the first amount nobody gave ends the answer with a way on.
 *
 * A wrapper around the model because each step's call carries the whole conversation: what the person
 * typed and what the planner answered are read from there, never from the model's own words.
 */

export type Json = Record<string, unknown>;
type Part = Json & { type: string };
type Amount = { value: number; currency?: string };
type Evidence = {
  /** Worked out by the planner, or a cost the person gave. */
  costs: Amount[];
  /** What the person has to spend: fine to repeat, never a cost. */
  ceilings: Amount[];
  form?: string;
};

/** Characters read of one line, one planner answer, or all a person typed; more is never trusted. */
const LONGEST = 200_000;
/** Characters looked through for OpenBot's own rules, before the person's words are counted. */
const RAW = 5 * LONGEST;
/** Amounts kept of what a person typed, newest first. */
const MOST = 5_000;

// Bounded: an endless run of digits is retried from each one, and would hold up every other answer.
// "2.500.000" is how Spanish writes 2,500,000, and no price has three decimals.
const NUMBER =
  /(?:\d{1,3}(?:\.\d{3}){1,5}(?:,\d\d)?(?![.,]?\d)|\d[\d,]{0,20}(?:\.\d+)?)(?:\s?(?:[km]|thousand|million|mil|mill[oó]n(?:es)?))?(?![\w%])/gi;
/** What tells money from a count stands this near the number. */
const NEAR = 40;
const RANGE = /^\s?(?:-|–|—|to)\s?[$€£]?\s?$/i;
const SIGN_BEFORE =
  /(US\$|[$€£]|\b(?:USD|CAD|AUD|EUR|GBP|COP|MXN|BRL)\b)[\s*_~$]{0,4}$/i;
const SIGN_AFTER =
  /^[\s*_]{0,3}(?:de )?((?:USD|CAD|AUD|EUR|GBP|COP|MXN|BRL|dollars?|bucks|euros?|pounds?|pesos?|d[oó]lares)\b|[€£]|\$(?!\s?\d))/i;
const COST_WORD_BEFORE =
  /\b(?:costs?|fees?|prices?|rates?|charges?|budget|(?:sub)?total|ceiling|spend|comes (?:to|in at)|costos?|precios?|tarifas?|presupuesto|cuesta|cobra)\b(?: (?:is|are|would be|ser[ií]a))?(?: (?:about|around|roughly|approximately|de|unos|aproximadamente|alrededor de)){0,2}[^\p{L}\d\n]{0,10}$/iu;
const COST_ITEM_BEFORE =
  /\b(?:crew|studio|editing|photographer|talent|styling|fot[oó]grafo|estudio|edici[oó]n)\b[\s*_]{0,3}[:=–—-][^\p{L}\d\n]{0,10}$/iu;
const COUNTED_AFTER =
  /^\s*(?:finished |product |final |de )?(?:view|impression|follower|visita|seguidor|image|photo|video|reel|shot|asset|product|look|item|piece|im[aá]gen|foto|v[ií]deo|(?:models|modelos|hours|horas)\b|px|[x×]\s?\d+\s?(?:px|cm|mm|m|ft|in)\b|sq|(?:ft|m)?²|(?:ft|m)2\b)/i;
/** Nothing after the number says what it counts. */
const BARE_AFTER =
  /^[\s*_]{0,3}(?:[-–—]\s?\d[\d,.]{0,12}[\s*_]{0,3})?(?:$|[.,;)|](?!\d)|\s[-–—(]|(?:each|cada un[oa]|total|in total|en total|for the day)\b)/i;
/** "Insurance: 200", "Wardrobe - 350": a label, with the number as its value. */
const LABEL_BEFORE =
  /[^.;,|\n:=]{2,38}(?:[:=]|\s[-–—])[\s*_~]{0,4}(?:(?:about|around|roughly|approximately|approx\.?|unos) )?$/i;
const COUNTED_LABEL =
  /\b(?:images?|photos?|videos?|frames?|reels?|shots?|looks?|assets?|products?|models?|items?|pieces?|deliverables?|views?|impressions?|followers?|reach|audience|count|number|quantity|qty|iso|size|weight|units?|width|height|resolution|duration|length|runtime|minutes?|hours?|seconds|words?|characters?|pages?|id|code|zip|phone|version|altitude|elevation|distance|temperature|kelvin|balance|capacity|guests?|people|seats?|room|flight|pantone|colou?rs?|lens|time|call|wrap|start|end|arrival|lunch|sunset|sunrise|dawn|dusk|im[aá]genes|fotos?|v[ií]deos?|productos?|modelos?|cantidad|n[uú]mero|personas|hora|altitud)\b/iu;
/** "Number of props" counts them, where "Video crew" and "Post-production (30 images)" cost money. */
const QUANTITY_LABEL =
  /\b(?:number|count|quantity|qty|weight|size|width|height|length|duration|cantidad|n[uú]mero)\b[^()\n]*$/iu;
const ITEM_BEFORE =
  /\b(?:crew|studio|equipment|editing|photographer|videographer|stylist|talent|styling|catering|insurance|permits?|travel|transport|wardrobe|props|retouching|post-production|make-?up|estudio|equipo|seguro)(?: (?:rental|hire|artist))?(?:\s\([^)\n]{0,20}\))?[^\p{L}\d\n]{1,6}(?:(?:about|around|roughly|approximately|approx\.?|unos) )?$/iu;
const COVERS_AFTER = /^[\s*_]{1,3}(?:should|would|will|could) cover\b/i;
const AT_BEFORE = /\bat (?:about |around )?$/i;
const EACH_AFTER = /^ each\b/i;
/** "at 7 each morning" is a time. */
const DAILY_AFTER = /^ each (?:day|morning|afternoon|evening|night|week)\b/i;
const RUNS_BEFORE =
  /\b(?:runs?|lands? near) (?:(?:about|around|roughly|approximately|approx\.?|unos) )?$/i;
const RATE_AFTER =
  /^\s?(?:\/|per |an? |each |por |al )\s?(?:(?:half|full)[- ])?(?:day|hour|person|model|image|photo|video|reel|shot|look|d[ií]a|hora|persona|modelo|imagen|foto)\b/i;
// "We take 200 a day" is photos; "photographers take 1,500 a day" is a fee.
const MAKING_BEFORE =
  /(?:\b(?:shoot|capture|deliver|edit)|(?:^|[.:*-]\s?|\b(?:we|to|can) )take)\s(?:about |around |up to )?$/i;
/** "We shoot at 30 per hour" is a pace. From 100 up it is a fee. */
const PACE_BEFORE = /\b(?:shoot|capture|deliver) at (?:about |around )?$/i;
const SET_ASIDE_BEFORE =
  /\b(?:allow|allocate|reserve|set aside|put aside|pay|destina|reserva|asigna)\b[^\p{L}\d\n]{1,5}(?:(?:about|around|roughly|up to|another|unos)\b[^\p{L}\d\n]{1,5})?$/iu;
const SET_ASIDE_AFTER = /^[\s*_]{1,4}(?:for|on|to|towards?|para|en)\s/i;
const FOR_PEOPLE_AFTER =
  /^[\s*_]{1,4}(?:for|para) (?:the |a |your |el |la )?(?:crew|photographer|videographer|stylist|editor|talent|catering|equipo|fot[oó]grafo)\b/i;
const IN_WORDS =
  /\b(?:hundred|\w*cientos|(?<!\d\s?)(?:thousand|million|mil|mill[oó]n(?:es)?))\b[^.\d\n]{0,12}\b(?:dollars|bucks|euros|pounds|pesos|d[oó]lares|USD|EUR|GBP)\b/i;
/** More digits than NUMBER reads, so its start, and the sign before it, would be missed. */
const OVERSIZED =
  /(?:[$€£]|\b(?:USD|CAD|AUD|EUR|GBP|COP|MXN|BRL)\b)[\s*_~$]{0,4}\d[\d,]{21}/i;
const COST_COLUMN =
  /\b(?:costs?|prices?|rates?|fees?|budget|amount|USD|costos?|precios?|tarifas?|presupuesto|monto|COP)\b|[$€£]/i;
const COST_KEY = /cost|price|fee|budget|amount/i;
const COST_LINE =
  /\b(?:total|subtotal|estimate|estimated|estimates|cost|costs|costo|costos)\b/i;
const CEILING_LINE =
  /\b(?:budget|ceiling|limit|max(?:imum)?|within|under|against|cap|presupuesto|l[ií]mite|m[aá]ximo)\b|\byour \**[$€£]/i;
const GIVEN_COST =
  /\b(?:costs?|fees?|rates?|charges?|quoted?|costos?|tarifas?|cuesta|cobra)\b/i;

export const PLANNER =
  /^(?:mcp__)?ipix[-_]brands__draft_shoot_plan$|^composeShootPlan$/;
/** Look something up and draw nothing, so what they are asked may name any price. */
const LOOKS_UP = /(?:^|_)(?:search|fetch|recall|load)(?:_|$)/;

export const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.filter(isObject) : [];

function amount(text: string, currency?: string): Amount {
  const scale = /(?:k|thousand|mil)$/i.test(text)
    ? 1000
    : /(?:m|million|mill[oó]n(?:es)?)$/i.test(text)
      ? 1_000_000
      : 1;
  const plain = /^\d{1,3}\.\d{3}(?!\d)/.test(text)
    ? text.replaceAll(".", "").replace(",", ".")
    : // "1500,50" and "1,5 millones": only three digits after a comma are a group.
      /^\d+,\d{1,2}(?![\d,])/.test(text)
      ? text.replace(",", ".")
      : text.replaceAll(",", "");
  return { value: Number.parseFloat(plain) * scale, currency };
}

/** Any dollar may be written "$", so only a named currency says which one. */
function currencyOf(written: string): string | undefined {
  if (/^(?:€|euros?)$/i.test(written)) return "EUR";
  if (/^(?:£|pounds?)$/i.test(written)) return "GBP";
  if (/^(?:US\$|USD)$/i.test(written)) return "USD";
  return /^(?:CAD|AUD|EUR|GBP|COP|MXN|BRL)$/i.test(written)
    ? written.toUpperCase()
    : "$";
}

/**
 * Every amount of money on a line.
 * shortcut: a bare number in a sentence that says nothing of money ("the crew needs 1500") is not
 * seen; have costs drawn only from the planner's own figures if models write that.
 */
function amountsIn(line: string): Amount[] {
  const found: Amount[] = [];
  let last: { end: number; text: string; signed?: string } | undefined;
  for (const { 0: text, index } of line.matchAll(NUMBER)) {
    const end = index + text.length;
    const before = line.slice(Math.max(0, index - NEAR), index);
    const after = line.slice(end, end + NEAR);
    const range =
      last && index - last.end < NEAR && RANGE.test(line.slice(last.end, index))
        ? last
        : undefined;
    const own = SIGN_BEFORE.exec(before)?.[1];
    const later = SIGN_AFTER.exec(after)?.[1];
    const sign = own ?? later ?? range?.signed;
    if (sign) found.push(amount(text, currencyOf(sign)));
    // Both ends of "1,500–2,000 USD" are money.
    if (later && range && !range.signed)
      found.push(amount(range.text, currencyOf(later)));
    if (!sign && saysMoney(before, after)) {
      const each = amount(text);
      // Below 100 it is a count, unless "at 15 per image". "Budget 2027" is a year, and
      // "Crew: 0730" a time, but "Fee: 0500" is a fee.
      const other =
        /^20[1-4]\d$/.test(text) ||
        (/^0\d+$/.test(text) && !COST_WORD_BEFORE.test(before));
      const rate =
        AT_BEFORE.test(before) &&
        !PACE_BEFORE.test(before) &&
        !DAILY_AFTER.test(after) &&
        (RATE_AFTER.test(after) || EACH_AFTER.test(after));
      if ((each.value >= 100 || rate) && !other) found.push(each);
    }
    last = { end, text, signed: sign };
  }
  if (IN_WORDS.test(line) || OVERSIZED.test(line))
    found.push({ value: Number.NaN });
  return found;
}

/** Whether the words around a number with no currency make it a cost. */
const saysMoney = (before: string, after: string) =>
  !COUNTED_AFTER.test(after) &&
  (COST_WORD_BEFORE.test(before) ||
    COST_ITEM_BEFORE.test(before) ||
    (RATE_AFTER.test(after) && !MAKING_BEFORE.test(before)) ||
    (SET_ASIDE_BEFORE.test(before) && SET_ASIDE_AFTER.test(after)) ||
    FOR_PEOPLE_AFTER.test(after) ||
    (COVERS_AFTER.test(after) && !COUNTED_LABEL.test(ownLabel(before))) ||
    (AT_BEFORE.test(before) &&
      EACH_AFTER.test(after) &&
      !DAILY_AFTER.test(after)) ||
    (BARE_AFTER.test(after) && labelled(before)));

/** Without what an earlier part of the line says: "Duration: 2 days, catering: 600". */
const ownLabel = (before: string) =>
  before.slice(Math.max(...[...".,;|"].map((s) => before.lastIndexOf(s))) + 1);

/** Whether what stands before a number with no unit names it as a cost, and not as a quantity. */
function labelled(before: string): boolean {
  if (ITEM_BEFORE.test(before)) return !QUANTITY_LABEL.test(ownLabel(before));
  if (RUNS_BEFORE.test(before)) return true;
  const label = LABEL_BEFORE.exec(before)?.[0];
  return !!label && /\p{L}/u.test(label) && !COUNTED_LABEL.test(label);
}

const same = (one: Amount, other: Amount) =>
  one.value === other.value &&
  (!one.currency ||
    !other.currency ||
    one.currency === other.currency ||
    ([one.currency, other.currency].includes("$") &&
      ![one.currency, other.currency].some((each) => /EUR|GBP/.test(each))));

function backed(each: Amount, line: string, evidence: Evidence): boolean {
  if (evidence.costs.some((known) => same(each, known))) return true;
  return (
    (!COST_LINE.test(line) || CEILING_LINE.test(line)) &&
    evidence.ceilings.some((known) => same(each, known))
  );
}

/** Whether each line, read in order, holds only amounts that are backed. */
function lineReader(evidence: Evidence): (line: string) => boolean {
  let header = "";
  let columns: number[] | undefined;
  return (line) => {
    if (line.length > LONGEST) return false;
    const cells = line.split("|");
    const bare: Amount[] = [];
    if (cells.length < 2) columns = undefined;
    else if (/^[\s|:-]+$/.test(line))
      columns = header
        .split("|")
        .flatMap((cell, index) => (COST_COLUMN.test(cell) ? [index] : []));
    else
      for (const index of columns ?? [])
        for (const [text] of (cells[index] ?? "").matchAll(NUMBER))
          bare.push(amount(text));
    header = line;
    return [...amountsIn(line), ...bare].every((each) =>
      backed(each, line, evidence),
    );
  };
}

const readable = (text: string, evidence: Evidence) =>
  text.split("\n").every(lineReader(evidence));

export function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  return list(content)
    .map(({ text }) => (typeof text === "string" ? text : ""))
    .join("\n");
}

function parsed(text: unknown): unknown {
  if (typeof text !== "string") return text;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The tool a call is for, looked up by name or not, and what it was given. */
export function called(
  name: unknown,
  input: unknown,
): { name: string; input: unknown } {
  const given = parsed(input);
  return name === "call_found_tool" && isObject(given)
    ? { name: String(given.name), input: parsed(given.arguments) }
    : { name: String(name), input: given };
}

/** The planner's answer, from the text or JSON it came back as. */
export function plannerAnswer(output: unknown): Json | undefined {
  const value = isObject(output) && "value" in output ? output.value : output;
  if (isObject(value)) return value;
  const text = typeof value === "string" ? value : textOf(value);
  if (text.length > LONGEST) return undefined;
  const answer = parsed(
    text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1),
  );
  return isObject(answer) ? answer : undefined;
}

/** What the person typed: OpenBot's own notes and rules for the model come as user messages too. */
export const typed = (text: string) =>
  text.replace(
    /<(system-reminder|conversation_instructions|openbot_working_rules|your_tools|your_tool_names)\b[^>]{0,200}>[\s\S]*?(?:<\/\1>|$)/g,
    "",
  );

/** A new ceiling sent by the draft form (ipix/draft-form.ts): money, however small or like a year. */
function newCeiling(line: string): Amount[] {
  if (!line.startsWith("Budget ceiling: ")) return [];
  const value = Number(line.split(" → ").at(1));
  return Number.isFinite(value) ? [{ value }] : [];
}

function evidenceIn(prompt: unknown): Evidence {
  const evidence: Evidence = { costs: [], ceilings: [] };
  const formUrl = process.env.IPIX_PLAN_FORM_URL?.trim();
  if (formUrl?.startsWith("https://")) evidence.form = formUrl;
  const planner = new Set<unknown>();
  let latest: Json | undefined;
  const messages = list(prompt);
  // Newest first, so a long paste never crowds out what they said after it.
  let left = LONGEST;
  let kept = 0;
  for (const { role, content } of messages.toReversed()) {
    if (role !== "user") continue;
    const text = typed(textOf(content).slice(0, RAW));
    // Cut at a line's end: half a number is not what they typed.
    const whole =
      text.length <= left
        ? text
        : text.slice(0, Math.max(0, text.lastIndexOf("\n", left)));
    left -= Math.min(left, text.length);
    for (const line of whole.split(/\n|(?<=[.!?])\s/)) {
      if (kept >= MOST) break;
      const amounts = [...newCeiling(line), ...amountsIn(line)].slice(
        0,
        MOST - kept,
      );
      kept += amounts.length;
      evidence[
        GIVEN_COST.test(line) && !CEILING_LINE.test(line) ? "costs" : "ceilings"
      ].push(...amounts);
    }
  }
  for (const message of messages)
    for (const part of list(message.content)) {
      if (
        part.type === "tool-call" &&
        PLANNER.test(called(part.toolName, part.input).name)
      )
        planner.add(part.toolCallId);
      // An earlier draft's costs are for an earlier plan.
      if (part.type === "tool-result" && planner.has(part.toolCallId))
        latest = plannerAnswer(part.output) ?? {};
    }
  if (!latest) return evidence;
  // Only ever our own form: this goes into a link the person is told to open.
  const link = String(latest.sendLink);
  if (
    evidence.form &&
    link.startsWith(`${evidence.form}#`) &&
    !/[\s()<>]/.test(link)
  )
    evidence.form = link;
  const plan = isObject(latest.plan) ? latest.plan : latest;
  const budget = plan.budgetResult;
  if (!isObject(budget) || budget.status !== "ok") return evidence;
  const currency =
    typeof budget.currency === "string" ? budget.currency : undefined;
  const expenses = list(budget.expenses).map(({ amountMinor }) => ({
    value: Number(amountMinor) / 100,
    currency,
  }));
  // The planner adds up whatever expenses it is handed, so the person must have given each one.
  const given = [...evidence.costs, ...evidence.ceilings];
  if (
    budget.expensesSource !== "operator" &&
    !expenses.every((each) => given.some((known) => same(each, known)))
  )
    return evidence;
  const figures = [
    ...["crew", "studio", "equipment", "post", "total"].map(
      (key) => budget[key],
    ),
    ...list(budget.assumptions).flatMap((each) =>
      each.currency ? [each.value] : [],
    ),
  ].filter((value): value is number => typeof value === "number");
  evidence.costs.push(
    ...expenses,
    ...figures.map((value) => ({ value, currency })),
  );
  return evidence;
}

/** Whether a call holds only backed amounts: a card or a message shows them as an answer does. */
function callBacked(part: Json, evidence: Evidence): boolean {
  const { name, input } = called(part.toolName, part.input);
  if (LOOKS_UP.test(name)) return true;
  // The planner checks what it is given; only its expenses would pass for costs somebody gave.
  if (PLANNER.test(name))
    return list(isObject(input) ? input.expenses : []).every(
      ({ amountMinor }) =>
        [...evidence.costs, ...evidence.ceilings].some((known) =>
          same({ value: Number(amountMinor) / 100 }, known),
        ),
    );
  const walk = (value: unknown, key: string): boolean => {
    if (Array.isArray(value)) return value.every((each) => walk(each, key));
    if (isObject(value))
      return Object.entries(value).every(([each, inner]) => walk(inner, each));
    const bare =
      COST_KEY.test(key) &&
      (typeof value === "number" ||
        (typeof value === "string" && /^\s*\d[\d,.]*\s*$/.test(value)));
    if (bare) {
      const each =
        typeof value === "number" ? { value } : amount(String(value).trim());
      return backed(each, key.replace(/([A-Z])/g, " $1"), evidence);
    }
    return typeof value !== "string" || readable(value, evidence);
  };
  // Arguments that are not JSON can't be checked field by field.
  return input === undefined
    ? readable(String(part.input), evidence)
    : walk(input, "");
}

function wayOn({ form }: Evidence): string {
  const stopped =
    "I stopped this answer because it had a cost in it that neither you nor the iPix planner gave. The planner needs the crew size and studio type before it can estimate one.";
  return form
    ? `${stopped}\n\nYou can fill in the plan yourself: [Open the shoot plan form](${form})`
    : `${stopped}\n\nTell me those two, or open the shoot plan form to fill in the plan yourself.`;
}

const stopped = (reason: unknown) =>
  isObject(reason) ? { ...reason, unified: "stop" } : "stop";

const signed = (part: Json) => part.providerMetadata !== undefined;

/** The model's stream with nothing unbacked in it. */
function guardStream(evidence: Evidence): TransformStream<Part, Part> {
  const texts = new Map<
    unknown,
    { held: string; clean: (line: string) => boolean }
  >();
  const thoughts = new Map<unknown, Part[]>();
  const calls = new Map<unknown, Part[]>();
  let blocked = false;
  let handedOn = false;
  // Signed thinking was left out, and its provider refuses a call that comes back without it.
  let unled = false;

  type Out = TransformStreamDefaultController<Part>;
  const block = (out: Out) => {
    blocked = true;
    for (const id of texts.keys()) out.enqueue({ type: "text-end", id });
    const id = "verified-costs";
    out.enqueue({ type: "text-start", id });
    out.enqueue({ type: "text-delta", id, delta: wayOn(evidence) });
    out.enqueue({ type: "text-end", id });
  };
  /** Lets go of each whole line, or of all that is left. */
  const release = (id: unknown, out: Out, all: boolean) => {
    const text = texts.get(id);
    if (!text) return;
    const end = all ? text.held.length : text.held.lastIndexOf("\n") + 1;
    const ready = text.held.slice(0, end);
    if (!ready) return;
    text.held = text.held.slice(end);
    const lines = ready.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    const bad = lines.findIndex((line) => !text.clean(line.trimEnd()));
    const delta = (bad < 0 ? lines : lines.slice(0, bad)).join("");
    if (delta) out.enqueue({ type: "text-delta", id, delta });
    if (bad >= 0) block(out);
  };

  return new TransformStream({
    transform(part, out) {
      // The provider's own chunks would carry what is held back here.
      if (part.type === "raw") return;
      if (part.type === "finish" || part.type === "error") {
        for (const id of texts.keys()) if (!blocked) release(id, out, true);
        out.enqueue(
          blocked && !handedOn && part.type === "finish"
            ? { ...part, finishReason: stopped(part.finishReason) }
            : part,
        );
        return;
      }
      if (blocked) return;
      const { id } = part;
      switch (part.type) {
        case "text-start":
          texts.set(id, { held: "", clean: lineReader(evidence) });
          break;
        case "text-delta": {
          const text = texts.get(id);
          const delta = String(part.delta);
          if (text) text.held += delta;
          // Nothing is whole yet; looking through all of it for each word would be slow.
          if (!delta.includes("\n")) return;
          return release(id, out, false);
        }
        case "text-end":
          release(id, out, true);
          if (blocked) return;
          texts.delete(id);
          break;
        case "reasoning-start":
          thoughts.set(id, [part]);
          return;
        case "reasoning-delta":
          thoughts.get(id)?.push(part);
          return;
        case "reasoning-end": {
          const parts = [...(thoughts.get(id) ?? []), part];
          thoughts.delete(id);
          const words = parts.map(({ delta }) => delta ?? "").join("");
          if (readable(words, evidence))
            for (const each of parts) out.enqueue(each);
          else if (parts.some(signed)) unled = true;
          return;
        }
        case "tool-input-start":
          calls.set(id, [part]);
          return;
        case "tool-input-delta":
        case "tool-input-end":
          calls.get(id)?.push(part);
          return;
        case "tool-call": {
          if (unled || !callBacked(part, evidence)) return block(out);
          for (const each of calls.get(part.toolCallId) ?? [])
            out.enqueue(each);
          calls.delete(part.toolCallId);
          handedOn = true;
        }
      }
      out.enqueue(part);
    },
    flush(out) {
      // A dropped connection ends the stream with neither a finish nor the end of its text.
      for (const id of texts.keys()) if (!blocked) release(id, out, true);
    },
  });
}

/** A whole answer with nothing unbacked in it. */
function guardAnswer(answer: Json, evidence: Evidence): Json {
  const content: Json[] = [];
  let unled = false;
  for (const part of list(answer.content)) {
    const clean =
      part.type === "tool-call"
        ? !unled && callBacked(part, evidence)
        : readable(textOf([part]), evidence);
    if (clean) content.push(part);
    else if (part.type === "reasoning") unled ||= signed(part);
    else {
      content.push({ type: "text", text: wayOn(evidence) });
      const handedOn = content.some(({ type }) => type === "tool-call");
      return {
        ...answer,
        // The provider's own body still holds what was taken out.
        response: {
          ...(isObject(answer.response) ? answer.response : {}),
          body: undefined,
        },
        content,
        ...(handedOn ? {} : { finishReason: stopped(answer.finishReason) }),
      };
    }
  }
  return { ...answer, content };
}

export type Ask = (options: Json) => PromiseLike<Json>;

/** `model`, answering only with costs the person or the iPix planner gave. */
export function withVerifiedCosts<M>(model: M): M {
  const inner = model as unknown as Json & { doGenerate: Ask; doStream: Ask };
  return {
    specificationVersion: inner.specificationVersion,
    provider: inner.provider,
    modelId: inner.modelId,
    supportedUrls: inner.supportedUrls,
    doGenerate: async (options: Json) =>
      guardAnswer(await inner.doGenerate(options), evidenceIn(options.prompt)),
    doStream: async (options: Json) => {
      const answer = await inner.doStream(options);
      const stream = answer.stream as ReadableStream<Part>;
      return {
        ...answer,
        stream: stream.pipeThrough(guardStream(evidenceIn(options.prompt))),
      };
    },
  } as unknown as M;
}
