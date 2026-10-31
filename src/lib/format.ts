const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** "2026-10-27T13:00+01:00" -> "13:00". Planning times are already in Paris time. */
export const hm = (iso: string) => iso.slice(11, 16);

export const dayKey = (iso: string) => iso.slice(0, 10);

/** Calendar date of a local ISO string, without timezone drift. */
export const toDate = (iso: string) => new Date(`${dayKey(iso)}T12:00:00`);

export function longDay(iso: string) {
  const d = toDate(iso);
  return `${DAYS[d.getDay()].replace(/^./, (c) => c.toUpperCase())} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function shortDay(iso: string) {
  const d = toDate(iso);
  return `${DAYS[d.getDay()].slice(0, 3)} ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Local date as YYYY-MM-DD (what the Rust side expects). */
export function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function mondayOf(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/** Monday of the current week, or of next week on Saturday and Sunday. */
export function upcomingMonday(d = new Date()) {
  const m = mondayOf(d);
  return d.getDay() === 0 || d.getDay() === 6 ? addDays(m, 7) : m;
}

export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export const WEEKDAYS_SHORT = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

/** ISO 8601 week number (weeks start on Monday). */
export function isoWeek(d: Date) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
  return Math.ceil(((x.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

/** "novembre 2026" with a capital: "Novembre 2026". */
export function monthYear(d: Date) {
  return `${MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase())} ${d.getFullYear()}`;
}

export function rangeLabel(start: Date, days: number) {
  const last = addDays(start, days - 1);
  return start.getMonth() === last.getMonth()
    ? `du ${start.getDate()} au ${last.getDate()} ${MONTHS[last.getMonth()]}`
    : `du ${start.getDate()} ${MONTHS[start.getMonth()]} au ${last.getDate()} ${MONTHS[last.getMonth()]}`;
}

/** Minutes since midnight of a local ISO string ("…T13:30+01:00" -> 810). */
export const minutesOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));

export const sameDay = (a: Date, b: Date) => ymd(a) === ymd(b);
