import {
  actionSummary,
  approvalDetails,
  approvalItemOf,
  writesText,
} from "@openbot/shared/tool-name";
import { ShareText } from "@/components/approvals/share-details";

/**
 * The command a computer's action would run, on the Bot's own computer or in a folder on the
 * person's: null for any other action.
 */
export function commandOf(action: {
  toolRef: string;
  args?: unknown;
}): string | null {
  if (!/^(computer_|host[/_])/.test(action.toolRef)) return null;
  const command =
    action.args && typeof action.args === "object"
      ? (action.args as { command?: unknown }).command
      : undefined;
  return typeof command === "string" && command.trim() ? command : null;
}

/**
 * The command itself, whole, on the card that asks about it: what will happen, as Claude Code's
 * permission prompt shows the command above "Do you want to proceed?" (code.claude.com/docs/en/
 * permissions, read 16 Dec 2026). FOUND IN DOGFOODING (16 Dec 2026): a "Run a command" card showed
 * only a reason written for a model, and the command it asked about was nowhere on it.
 */
export function CommandPreview({ command }: { command: string }) {
  return (
    <figure aria-label="Command">
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-foreground text-xs">
        <code>{command}</code>
      </pre>
    </figure>
  );
}

/**
 * What an app's action would do, on its approval card: where it goes, what it is called, and the
 * words it writes, as the person will read them where they land.
 *
 * FOUND IN THE PARITY RUNS (PX-33, PX-44): a "Send message on Slack" card showed no channel and no
 * text, so the person approved a post they could not see. Every app's action now says where and what,
 * read from the names of its arguments (`actionSummary`), so an app nobody has seen before reads the
 * same way. Nothing is shown as JSON.
 *
 * AND WHAT AN ID NAMES (found on staging, 12 Dec 2026): a "Send draft on Gmail" card showed only the
 * draft's id, and the person opened Gmail to see who it went to. Where the action names something by
 * its id, the server describes it as the app does (`item`, from `approvalItemOf`): who it goes to, its
 * subject or name, when it is, and a preview. Those come first, read by the same names; the
 * arguments, the id among them, follow.
 */
export function ActionDetails({
  args,
  item,
  replacesItemText = false,
}: {
  args: unknown;
  item?: Record<string, unknown>;
  replacesItemText?: boolean;
}) {
  const described = actionSummary(item, args);
  const called = actionSummary(args, item);
  const fields = changedRows(
    [...described.where, ...described.title, ...described.rest],
    [...called.where, ...called.title, ...called.rest],
  );
  const message = called.message ?? described.message;
  const texts = replacedTexts(args, item, replacesItemText);
  const lines = texts ? [...fields, ...texts] : fields;
  if (lines.length === 0 && !message) return null;
  return (
    <div className="space-y-2" data-slot="action-details">
      {lines.length > 0 ? (
        <div className="rounded-md border border-border bg-muted/40 px-2.5 py-2">
          <DetailRows lines={lines} />
        </div>
      ) : null}
      {message && !texts ? (
        <ShareText
          label={called.message ? undefined : "Preview"}
          text={message}
        />
      ) : null}
    </div>
  );
}

type Row = { label: string; value: string };

/** The texts a value carries, each by the argument it is under. */
const textsOf = (value: unknown): Record<string, unknown> =>
  Object.fromEntries(
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.entries(value).filter(([key]) => writesText(key))
      : [],
  );

/**
 * The texts an action would replace and what would replace them, exactly as they are (IPI-1556): drawn
 * as words, a new link behind the same words looks like no change. Null where it replaces none. An
 * app can describe a draft's `text` and take it as `body`; both are then shown, each by its own name.
 */
function replacedTexts(
  args: unknown,
  item?: Record<string, unknown>,
  replacesItemText = false,
): Row[] | null {
  const texts = textsOf(args);
  const current = approvalDetails(textsOf(item));
  const sent = approvalDetails(texts, item);
  const named = (rows: Row[], label: string) =>
    rows.some((row) => row.label === label);
  // A different label can still name the same text (a Gmail draft's `text` and an update's
  // `body`), and the same label can name the message a reply answers. Only an action that
  // overwrites the item may present its text as "current" and the request as "requested".
  if (!replacesItemText) return null;
  if (current.some((row) => named(sent, row.label))) {
    // Compare only the current rows whose label the request actually carries. An item can carry
    // other text-bearing fields (a draft's HTML or a Slack message's blocks) that the request does
    // not mention; they must not be presented as part of what would change.
    const rows = changedRows(
      current.filter((row) => named(sent, row.label)),
      sent,
    );
    return rows.every(
      ({ label }) => named(current, label) || named(sent, label),
    )
      ? null
      : rows;
  }
  // An emptied text has no row of its own unless something under its name would be replaced.
  const asked =
    sent.length > 0
      ? sent
      : approvalDetails(
          texts,
          Object.fromEntries(Object.keys(texts).map((key) => [key, "text"])),
        ).slice(0, 1);
  if (
    current.length === 0 ||
    asked.length === 0 ||
    asked.every((row) =>
      current.some(
        (other) => other.label === row.label && other.value === row.value,
      ),
    )
  )
    return null;
  return [
    ...current.map((row) => ({ ...row, label: `${row.label} (current)` })),
    ...asked.map((row) => ({ ...row, label: `${row.label} (requested)` })),
  ];
}

/** Every row of an approval, for a surface that lists it whole: the item's, then the request's. */
export function approvalRows(
  args: unknown,
  item?: Record<string, unknown>,
  replacesItemText = false,
): Row[] {
  const rows = (value: unknown) => approvalDetails(value, item);
  const texts = replacedTexts(args, item, replacesItemText);
  if (!texts) {
    // An update still compares every value, including ones that are not text. An action that does
    // not overwrite its item sends the request's values: the item's rows are context for what the
    // request names, so they stay where the request does not carry that label. A reply's same-named
    // text is the new reply, not a change to the message it answers.
    if (replacesItemText)
      return changedRows(approvalDetails(item, args), rows(args));
    const asked = rows(args);
    const askedLabels = new Set(asked.map((row) => row.label));
    // When the request carries words of its own, the item's words are the message it answers or
    // quotes, not part of what would be sent. Drop them on both named and differently-named texts.
    const askedTextLabels =
      Object.keys(textsOf(args)).length > 0
        ? new Set(approvalDetails(textsOf(item)).map((row) => row.label))
        : new Set<string>();
    return [
      ...approvalDetails(item, args).filter(
        (row) => !askedLabels.has(row.label) && !askedTextLabels.has(row.label),
      ),
      ...asked,
    ];
  }
  const fields = (value: unknown) =>
    Object.fromEntries(
      Object.entries(value ?? {}).filter(([key]) => !writesText(key)),
    );
  const currentFields = fields(item);
  const proposedFields = fields(args);
  return [
    ...changedRows(
      approvalDetails(currentFields, proposedFields),
      approvalDetails(proposedFields, currentFields),
    ),
    ...texts,
  ];
}

/**
 * Whether the action overwrites the thing the server describes as its item, rather than acting on
 * it without replacing it (a reply acts on the message it answers). The item and the request may
 * name one text differently. Common update, reply, create, read and delete names decide it; an
 * unrecognised action is treated as replacing its item so the current text is never silently lost.
 */
export function replacesItemText(action?: {
  toolRef?: unknown;
  target?: unknown;
}): boolean {
  const target = action?.target;
  const targetName =
    target && typeof target === "object" && "toolName" in target
      ? (target as { toolName?: unknown }).toolName
      : undefined;
  const words = [action?.toolRef, targetName]
    .filter((value): value is string => typeof value === "string")
    .flatMap((value) =>
      value
        .replace(/[_-]+/g, " ")
        .replace(/([a-z\d])([A-Z])/g, "$1 $2")
        .replace(/([A-Z]+)(?![A-Z]s(?![a-z]))([A-Z][a-z])/g, "$1 $2")
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    );
  if (words.length === 0) return false;
  if (words.some((word) => REPLACES_ITEM_WORDS.has(word))) return true;
  if (words.some((word) => DOES_NOT_REPLACE_ITEM_WORDS.has(word))) return false;
  // An action we do not recognise is treated as replacing its item: showing both values is safer
  // than hiding the old one. Common reply, create, read and delete names above keep their meaning.
  return true;
}

const REPLACES_ITEM_WORDS = new Set([
  "update",
  "edit",
  "patch",
  "replace",
  "revise",
  "modify",
  "overwrite",
  "upsert",
  "set",
  "change",
  "amend",
  "rewrite",
  "correct",
  "alter",
]);

const DOES_NOT_REPLACE_ITEM_WORDS = new Set([
  "send",
  "reply",
  "post",
  "create",
  "add",
  "append",
  "prepend",
  "insert",
  "publish",
  "share",
  "comment",
  "invite",
  "schedule",
  "compose",
  "draft",
  "new",
  "make",
  "delete",
  "remove",
  "archive",
  "discard",
  "cancel",
  "get",
  "list",
  "search",
  "find",
  "read",
  "fetch",
  "query",
  "lookup",
  "view",
  "show",
  "describe",
  "check",
  "count",
  "download",
  "export",
  "preview",
]);

/**
 * The rows of the described item and the requested arguments, without assuming an update. A row
 * both give with the same value is shown once. Where the value differs both are shown, as "Budget
 * (current)" and "Budget (requested)", so nobody allows a change they were not shown (IPI-1556, upstream
 * CopilotKit/OpenBot#4410: the first row of each label was kept, which was always the old value).
 */
function changedRows(current: readonly Row[], proposed: readonly Row[]): Row[] {
  const differs = (label: string) => {
    const before = new Set(
      current.filter((row) => row.label === label).map((row) => row.value),
    );
    const after = new Set(
      proposed.filter((row) => row.label === label).map((row) => row.value),
    );
    return (
      before.size > 0 &&
      after.size > 0 &&
      (before.size !== after.size ||
        [...before].some((value) => !after.has(value)))
    );
  };
  return [
    ...current.map((line) =>
      differs(line.label)
        ? { ...line, label: `${line.label} (current)` }
        : line,
    ),
    ...proposed.map((line) =>
      differs(line.label)
        ? { ...line, label: `${line.label} (requested)` }
        : line,
    ),
  ].filter(
    (line, index, all) =>
      all.findIndex(
        (other) => other.label === line.label && other.value === line.value,
      ) === index,
  );
}

/** Labelled rows of a card's details, a label column beside each value, stacking in a narrow column. */
export function DetailRows({
  lines,
}: {
  lines: readonly { label: string; value: string }[];
}) {
  if (lines.length === 0) return null;
  return (
    <dl className="grid gap-1 text-sm">
      {lines.map((line) => (
        <div
          className="flex min-w-0 gap-3"
          key={`${line.label}: ${line.value}`}
        >
          <dt className="w-24 shrink-0 text-muted-foreground">{line.label}</dt>
          <dd className="min-w-0 flex-1 whitespace-pre-line break-words">
            {line.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * What a share's card says about the thing it changes, above the text: which message an edit
 * replaces, by its first line (`item`, from the server). FOUND IN CANDIDATE 3 ON STAGING (PX-36): a
 * Slack edit's card showed its raw fields ("channel: … / ts: … / markdown text: …") and no word of
 * which message it changes.
 */
export function ShareItem({ target }: { target: unknown }) {
  return <DetailRows lines={approvalDetails(approvalItemOf(target))} />;
}
