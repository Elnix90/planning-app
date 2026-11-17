import { addDays, mondayOf, monthYear } from "./format";

/**
 * What a period shows and loads. `start` is always a Monday (the app's week).
 * "Mois" is the calendar month that contains the end of that week: its whole grid (6 weeks) is
 * loaded, so the days of the previous and next month shown in the grid are filled too.
 */
export function periodOf(start: Date, span: number, list: boolean) {
  if (span === 30) {
    const s = addDays(start, 6);
    const month = new Date(s.getFullYear(), s.getMonth(), 1);
    return {
      from: mondayOf(month),
      days: 42,
      view: list ? ("list" as const) : ("month" as const),
      date: month,
      label: monthYear(month),
      /** Monday whose week holds the 1st of the month `n` months away. */
      step: (n: number) => mondayOf(new Date(month.getFullYear(), month.getMonth() + n, 1)),
    };
  }
  return {
    from: start,
    days: span,
    view: span === 7 && !list ? ("week" as const) : ("list" as const),
    date: start,
    label: monthYear(start),
    step: (n: number) => addDays(start, n * span),
  };
}
