// Week and month grids, drawn by SVAR React Calendar (MIT, https://svar.dev/react/calendar/).
//
// SVAR draws the grid, the time scale, the "now" line and lays out overlapping activities.
// Everything that is ours stays ours: the data (already filtered by the Week page), the module
// colours, followed people, overlaps, proposals and the activity sheet opened on click.
// The calendar is read-only: nothing can be dragged, created or edited from the grid.

import { createContext, useContext, useMemo, type CSSProperties } from "react";
import { Calendar, Willow, type CalendarEvent, type CalendarInstanceApi } from "@svar-ui/react-calendar";
import { Locale } from "@svar-ui/react-core";
import { fr as calendarFr } from "@svar-ui/calendar-locales";
import { fr as coreFr } from "@svar-ui/core-locales";
import "@svar-ui/react-calendar/style.css";
import { EXAM_COLOR, moduleColor, tint } from "../lib/colors";
import { hm, mondayOf, sameDay } from "../lib/format";
import type { FollowedMap } from "../lib/followed";
import type { EventView, WeekItem } from "../lib/types";
import { Faces, PeopleLine } from "./ui";

/** SVAR's French texts, with the date formats of the app (24 h, Monday first). */
const WORDS = { ...coreFr, ...calendarFr };

export type CalendarView = "week" | "month";

type PlanEvent = CalendarEvent & { item: WeekItem; names: string[]; conflict: boolean };

/**
 * `eventContent` is a component type, so what it needs reaches it through context: the click
 * handler, and whose schedule is shown (null: mine).
 */
const CalendarContext = createContext<{ open: (id: number) => void; owner: string | null }>({ open: () => {}, owner: null });

type Props = {
  view: CalendarView;
  /** Monday of the week shown, or any day of the month shown. */
  date: Date;
  items: WeekItem[];
  people: FollowedMap;
  conflicts: (ev: EventView) => boolean;
  /** First and last hour of the week grid (already widened to fit every activity). */
  hours: [number, number];
  /** Show Saturday and Sunday columns. */
  weekend: boolean;
  onOpen: (id: number) => void;
  /** A day picked in the month view: show its week. */
  onWeek: (monday: Date) => void;
  /** Whose activities these are, when showing a followed person's schedule (null: mine). */
  owner?: string | null;
};

export function PlanningCalendar({ view, date, items, people, conflicts, hours, weekend, onOpen, onWeek, owner = null }: Props) {
  const context = useMemo(() => ({ open: onOpen, owner }), [onOpen, owner]);
  const events = useMemo<PlanEvent[]>(
    () =>
      items.map((item) => ({
        id: item.event.id,
        start: new Date(item.event.start),
        end: new Date(item.event.end),
        text: item.event.title,
        item,
        names: people[item.event.id] ?? [],
        conflict: conflicts(item.event),
      })),
    [items, people, conflicts],
  );

  const days = weekend ? 7 : 5;
  const views = useMemo(
    () => [
      {
        id: "week",
        sections: {
          timeGrid: {
            xScale: { length: days },
            yScale: { startHour: hours[0], endHour: hours[1], ui: { minUnitHeight: 56 } },
            ui: { nowLine: true },
          },
          multiday: { xScale: { length: days } },
        },
      },
      "month",
    ],
    [days, hours],
  );

  // SVAR would switch to its own day or week view on a click in the month: the app decides instead.
  const init = (api: CalendarInstanceApi) => {
    api.intercept("navigate-to", (ev) => {
      // The handler type covers every action; this one is "navigate-to".
      const to = ev as { date?: Date; view?: string };
      if (to.date && to.view && to.view !== "month") onWeek(mondayOf(to.date));
      return false;
    });
    api.intercept("select-event", () => false);
  };

  return (
    <div className="ep-cal h-full min-h-[480px]">
      <CalendarContext.Provider value={context}>
      <Locale words={WORDS}>
        <Willow fonts={false}>
          <Calendar
            // A new key when the grid shape changes: SVAR reads `views` once.
            key={`${days}-${hours.join("-")}`}
            events={events}
            date={date}
            view={view}
            views={views}
            toolbar={null}
            readonly
            init={init}
            eventCss={() => "ep-ev"}
            cellCss={(ctx) => (ctx.date && sameDay(ctx.date, new Date()) ? "ep-today" : "")}
            eventContent={EventBody}
          />
        </Willow>
      </Locale>
      </CalendarContext.Provider>
    </div>
  );
}

/** One activity: module colour, registered / proposed / other, followed people, overlap. */
function EventBody({ event, mode }: { event: CalendarEvent; mode: string }) {
  const { open, owner } = useContext(CalendarContext);
  const { item, names, conflict } = event as PlanEvent;
  const { event: ev, rule } = item;
  const color = ev.isExam ? EXAM_COLOR : moduleColor(ev.module.code);
  // Someone else's schedule: every activity is theirs, so all are drawn full.
  const full = owner !== null || ev.registered;
  const proposal = owner === null && !ev.registered && rule.recommended && ev.registrationOpen;
  const inactive = !full && !proposal && names.length === 0;
  const withMe = owner !== null && ev.registered;
  const style = {
    "--ev-color": color,
    background: proposal ? "var(--color-card)" : tint(color, full ? 0.22 : 0.08),
  } as CSSProperties;

  return (
    <button
      type="button"
      // The sheet is opened here rather than through SVAR's selection, which would stay highlighted.
      onClick={(e) => {
        e.stopPropagation();
        open(ev.id);
      }}
      data-mode={mode}
      className={`ep-ev-body ${full ? "is-mine" : ""} ${proposal ? "is-proposal" : ""} ${inactive ? "is-inactive" : ""} ${
        names.length ? "has-people" : ""
      }`}
      style={style}
      title={`${ev.title}\n${hm(ev.start)}–${hm(ev.end)}, ${ev.module.code}${names.length ? `\nAvec ${names.join(", ")}` : ""}${
        conflict && owner === null ? "\nChevauche une de tes inscriptions" : ""
      }${withMe ? "\nTu y es inscrit aussi" : ""}`}
    >
      <span className="ep-ev-title">
        {ev.isExam && <span className="mr-1 text-red">Examen</span>}
        {ev.title}
      </span>
      <span className="ep-ev-time">
        {/* The month has room for the start only; the sheet and the tooltip give the end. */}
        {mode === "grid" ? hm(ev.start) : `${hm(ev.start)}–${hm(ev.end)}`}
        {conflict && owner === null && mode !== "grid" && <span className="text-yellow"> · chevauchement</span>}
        {withMe && mode !== "grid" && <span className="text-accent"> · avec toi</span>}
      </span>
      {names.length > 0 && (
        <>
          <PeopleLine names={names} max={3} size={16} className="ep-ev-people text-[11px] font-medium text-fg" />
          <span className="ep-ev-faces">
            <Faces names={names} max={3} size={16} />
          </span>
        </>
      )}
    </button>
  );
}
