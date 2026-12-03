import { addDays, hm, longDay, mondayOf, toDate, ymd } from "./format";
import { fold } from "./text";
import type { EventView } from "./types";

const weekOf = (iso: string) => ymd(mondayOf(toDate(iso)));

/**
 * The other session of the same activity, the same week, where I am already registered:
 * same module, same title (accents and case ignored), another id.
 */
export function registeredTwin(ev: EventView, events: EventView[]): EventView | undefined {
  if (ev.registered) return undefined;
  const title = fold(ev.title.trim());
  const week = weekOf(ev.start);
  return events
    .filter(
      (o) =>
        o.id !== ev.id &&
        o.registered &&
        o.module.unitInstanceId === ev.module.unitInstanceId &&
        fold(o.title.trim()) === title &&
        weekOf(o.start) === week,
    )
    .sort((a, b) => a.start.localeCompare(b.start))[0];
}

/** "Tu es déjà inscrit au créneau SUSIE du jeudi 5 novembre." */
export function twinWarning(twin: EventView) {
  return `Tu es déjà inscrit au créneau ${twin.title} du ${longDay(twin.start).toLowerCase()} (${hm(twin.start)}).`;
}

/** Start and end (exclusive) of the week of an activity, as the Week page asks for it (same cache key). */
export function weekRange(iso: string) {
  const [from, to] = [ymd(mondayOf(toDate(iso))), ymd(addDays(mondayOf(toDate(iso)), 7))];
  return { from, to, key: `week:${from}:${to}` };
}
