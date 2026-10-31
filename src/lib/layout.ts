import type { WeekItem } from "./types";

export type Placed = WeekItem & { col: number; cols: number };

/**
 * Week grid: overlapping activities of one day sit side by side.
 * Each group of overlapping activities shares a number of columns (`cols`); each activity
 * takes the first free column (`col`) at its start time.
 */
export function layoutDay(list: WeekItem[]): Placed[] {
  const sorted = [...list].sort((a, b) => a.event.start.localeCompare(b.event.start));
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1));
    cluster.forEach((p) => (p.cols = cols));
    out.push(...cluster);
    cluster = [];
  };
  for (const item of sorted) {
    const s = Date.parse(item.event.start);
    if (cluster.length && s >= clusterEnd) flush();
    const used = new Set(cluster.filter((p) => Date.parse(p.event.end) > s).map((p) => p.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...item, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, Date.parse(item.event.end));
  }
  if (cluster.length) flush();
  return out;
}
