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

export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function periodLabel(start: Date, days: number) {
  const last = addDays(start, days - 1);
  const a = `${start.getDate()} ${MONTHS[start.getMonth()]}`;
  const b = `${last.getDate()} ${MONTHS[last.getMonth()]} ${last.getFullYear()}`;
  return days === 7 ? `Semaine du ${a} au ${b}` : `Du ${a} au ${b}`;
}
