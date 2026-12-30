// Studios, their weekly hours and closed dates (IPI-1596), changed by an owner or editor.
import {
  BOOKING_PATH,
  BOOKING_REVIEW_PATH,
  button,
  field,
  labelled,
  lastMoment,
  linkTo,
  moment,
  STUDIOS_PATH,
  spaceAt,
  statusLine,
  timeField,
} from "./booking";
import type { AuthConfig } from "./client";
import { Refusal, supabaseAs } from "./person";
import { element } from "./view";

type Hours = { weekday: number; opens: string; closes: string };
type Studio = {
  resourceId: string;
  revision: number;
  name: string;
  timeZone: string;
  hours: Hours[];
  hoursValidUntil: string | null;
  blocked: {
    blockId: string;
    startsAt: string;
    endsAt: string;
    removable: boolean;
  }[];
  booked: {
    requestId: string;
    status: string;
    startsAt: string;
    endsAt: string;
  }[];
};

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export async function renderStudios(
  root: HTMLElement,
  config: AuthConfig,
  getToken: () => string | null,
) {
  const { status, body, explain } = statusLine(root, "Studios", STUDIOS_PATH);
  const supabase = supabaseAs(config, getToken);
  let fields = 0;

  // Every change draws the page again, so other forms with unsaved typing need the person's word.
  const unsaved = new Set<Element>();
  const leaving = (event: Event) => event.preventDefault();
  const touched = (form: Element | null) => {
    if (!form) return;
    unsaved.add(form);
    window.addEventListener("beforeunload", leaving);
  };
  body.addEventListener("input", (event) =>
    touched((event.target as Element).closest("form")),
  );

  /** Runs one change, then shows what the database holds; a refused form keeps what was typed. */
  async function change(work: () => Promise<string>, saving?: Element) {
    if (
      [...unsaved].some((form) => form !== saving) &&
      !window.confirm(
        "Something else you typed on this page is not saved. Continue and lose it?",
      )
    ) {
      return;
    }
    body.inert = true;
    status.textContent = "Saving…";
    try {
      const done = await work();
      await load();
      status.textContent = done;
    } catch (error) {
      explain(error);
      // Lost, or a colleague was first: trying again from the old version cannot work, so start
      // from what is stored now. If that cannot be read either, the form stays as typed.
      if (!(error instanceof Refusal) || error.code === "SUPERSEDED_REVISION") {
        await load().then(
          () => {
            status.textContent =
              "This may not be saved as you typed it. Below is what is stored now: check it, then change it again if needed.";
          },
          () => {},
        );
      }
    }
    body.inert = false;
    status.focus();
  }

  function studioForm(studio?: Studio) {
    const id = `studio-${++fields}`;
    const name = field("Name", `${id}-name`, studio?.name, { maxLength: 120 });
    const zone = field(
      "Time zone",
      `${id}-zone`,
      studio?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    const rows: { read: () => Hours; node: HTMLElement }[] = [];
    const hours = element("fieldset");
    hours.append(element("legend", "Open for booking, studio time"));
    const addRow = ({ weekday, opens, closes }: Hours) => {
      const row = `${id}-hours-${++fields}`;
      const day = element("select");
      day.id = row;
      day.append(
        ...DAYS.map((label, index) =>
          Object.assign(element("option", label), { value: `${index + 1}` }),
        ),
      );
      day.value = String(weekday);
      const from = timeField("Opens", `${row}-opens`, opens);
      const to = timeField("Closes", `${row}-closes`, closes);
      const node = element("div");
      const entry = {
        node,
        read: () => ({
          weekday: Number(day.value),
          opens: from.input.value,
          closes: to.input.value,
        }),
      };
      node.append(
        labelled("Day", day),
        from.node,
        to.node,
        button("Remove these hours", () => {
          rows.splice(rows.indexOf(entry), 1);
          touched(node.closest("form"));
          node.remove();
          more.focus();
        }),
      );
      rows.push(entry);
      more.before(node);
    };
    const more = button("Add hours", () => {
      touched(more.closest("form"));
      addRow({
        weekday: Math.min((rows.at(-1)?.read().weekday ?? 0) + 1, 7),
        opens: rows.at(-1)?.read().opens ?? "",
        closes: rows.at(-1)?.read().closes ?? "",
      });
    });
    hours.append(more);
    for (const each of studio?.hours ?? []) addRow(each);
    const save = element("button", studio ? "Save studio" : "Add studio");
    save.type = "submit";
    const form = element("form");
    form.append(name.node, zone.node, hours, save);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void change(async () => {
        const saved = await supabase("rpc/save_booking_space", {
          p_name: name.input.value,
          p_time_zone: zone.input.value.trim(),
          p_hours: rows.map(({ read }) => read()),
          ...(studio && {
            p_resource_id: studio.resourceId,
            p_expected_revision: studio.revision,
          }),
        });
        const outside = saved.outsideHours.length;
        return outside
          ? `Saved. ${outside} existing ${outside === 1 ? "booking is" : "bookings are"} now outside these hours. Nothing was cancelled.`
          : "Saved.";
      }, form);
    });
    return form;
  }

  function closing(studio: Studio) {
    const id = `closed-${++fields}`;
    const first = field("First closed day", `${id}-first`, "", {
      type: "date",
    });
    const last = field("Last closed day", `${id}-last`, "", { type: "date" });
    const form = element("form");
    const save = element("button", "Close these days");
    save.type = "submit";
    form.append(first.node, last.node, save);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void change(async () => {
        const [from, to] = await Promise.all([
          spaceAt(supabase, studio.resourceId, first.input.value),
          spaceAt(supabase, studio.resourceId, last.input.value),
        ]);
        await supabase("rpc/block_booking_space", {
          p_resource_id: studio.resourceId,
          p_starts_at: from.startsAt,
          p_ends_at: to.endsAt,
        });
        return "Closed. Nobody can book those days.";
      }, form);
    });
    return form;
  }

  function show(studio: Studio) {
    const { timeZone, hoursValidUntil } = studio;
    const section = element("section");
    section.append(element("h2", studio.name));
    const left =
      hoursValidUntil === null ? 0 : Date.parse(hoursValidUntil) - Date.now();
    section.append(
      element(
        "p",
        hoursValidUntil === null
          ? "No opening hours yet, so nobody can book it."
          : left <= 0
            ? "Its opening hours ran out, so nobody can book it. Enter and save them again."
            : left < 30 * 864e5
              ? `Opening hours run out soon, on ${moment(hoursValidUntil, timeZone)}. Save them again now to keep it bookable.`
              : `Opening hours count until ${moment(hoursValidUntil, timeZone)}. Save them again before then.`,
      ),
    );
    const list = element("ul");
    for (const each of studio.booked) {
      const item = element("li");
      item.append(
        linkTo(
          `${each.status === "held" ? "Held" : "Booked"}: ${moment(each.startsAt, timeZone)} to ${moment(each.endsAt, timeZone)}`,
          `${BOOKING_REVIEW_PATH}?${new URLSearchParams({ request: each.requestId })}`,
        ),
      );
      list.append(item);
    }
    for (const each of studio.blocked) {
      const text = `Closed: ${moment(each.startsAt, timeZone)} to ${lastMoment(each.endsAt, timeZone)}`;
      const item = element("li", text);
      if (each.removable) {
        const open = button(
          "Open again",
          () =>
            void change(async () => {
              await supabase("rpc/unblock_booking_space", {
                p_resource_id: studio.resourceId,
                p_block_id: each.blockId,
              });
              return "Open for booking again.";
            }),
        );
        open.setAttribute("aria-label", `Open again. ${text}`);
        item.append(" ", open);
      }
      list.append(item);
    }
    section.append(
      element("h3", "Next 12 months"),
      list.childElementCount ? list : element("p", "No bookings or closures."),
    );
    for (const [summary, form] of [
      ["Name and opening hours", studioForm(studio)],
      ["Close some days", closing(studio)],
    ] as const) {
      const more = element("details");
      more.append(element("summary", summary), form);
      section.append(more);
    }
    return section;
  }

  async function load() {
    // One reading of the clock: a millisecond over 366 days is refused.
    const from = Date.now();
    const { spaces }: { spaces: Studio[] } = await supabase(
      "rpc/list_booking_spaces",
      {
        // As far ahead as anything can be booked or closed, so all of it can be found and undone.
        p_from: new Date(from).toISOString(),
        p_to: new Date(from + 366 * 864e5).toISOString(),
      },
    );
    const add = element("details");
    add.open = !spaces.length;
    add.append(element("summary", "Add a studio"), studioForm());
    unsaved.clear();
    window.removeEventListener("beforeunload", leaving);
    body.replaceChildren(
      ...spaces.map(show),
      add,
      linkTo("Request a studio", BOOKING_PATH),
    );
    status.textContent = spaces.length
      ? ""
      : "Your company has no studios yet.";
  }

  await load().catch(explain);
}
