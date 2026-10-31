import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { addDays, dayKey, hm, longDay, periodLabel, ymd } from "../lib/format";
import type { Settings, WeekItem } from "../lib/types";
import { Empty, Pill, Section } from "../components/ui";
import { statusOf } from "../components/EventDialog";

const SPANS = [
  { label: "1 semaine", days: 7 },
  { label: "2 semaines", days: 14 },
  { label: "1 mois", days: 30 },
  { label: "2 mois", days: 61 },
  { label: "3 mois", days: 92 },
];

const FILTERS = [
  { label: "Tout", key: "all" },
  { label: "Ouvertes", key: "open" },
  { label: "Inscrites", key: "mine" },
  { label: "Recommandées", key: "reco" },
] as const;

type Props = {
  settings: Settings;
  version: number;
  start: Date;
  span: number;
  onSpan: (days: number) => void;
  onOpen: (id: number) => void;
};

const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  Date.parse(a.start) < Date.parse(b.end) && Date.parse(a.end) > Date.parse(b.start);

export function Week({ settings, version, start, span, onSpan, onOpen }: Props) {
  const [items, setItems] = useState<WeekItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [applyRules, setApplyRules] = useState(true);

  useEffect(() => {
    setItems(null);
    setError(null);
    const end = addDays(start, span);
    api
      .week(ymd(start), ymd(end))
      .then(setItems)
      .catch((e) => setError(String(e)));
  }, [start, span, version, settings]);

  const mine = useMemo(() => (items ?? []).filter((i) => i.event.registered).map((i) => i.event), [items]);

  const visible = useMemo(() => {
    if (!items) return [];
    const q = query.trim().toLowerCase();
    return items.filter(({ event: ev, rule }) => {
      if (applyRules && rule.hidden) return false;
      if (q && !ev.title.toLowerCase().includes(q)) return false;
      if (filter === "open" && (ev.registered || !ev.registrationOpen)) return false;
      if (filter === "mine" && !ev.registered) return false;
      if (filter === "reco" && !rule.recommended) return false;
      return true;
    });
  }, [items, query, filter, applyRules]);

  const days = useMemo(() => {
    const map = new Map<string, WeekItem[]>();
    for (const item of visible) {
      const key = dayKey(item.event.start);
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visible]);

  const optionalOn = (day: string) =>
    (items ?? []).filter(
      (i) => i.event.registered && dayKey(i.event.start) === day && !i.rule.recommended,
    ).length;

  const conflicts = (ev: WeekItem["event"]) => !ev.registered && mine.some((m) => overlaps(m, ev));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher"
          className="min-w-48 flex-1 rounded-lg border border-line bg-card/70 px-3 py-2 text-sm text-fg outline-none focus:border-accent"
        />
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as (typeof FILTERS)[number]["key"])}
          className="rounded-lg border border-line bg-card/70 px-3 py-2 text-sm text-fg"
        >
          {FILTERS.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
        <select
          value={span}
          onChange={(e) => onSpan(Number(e.target.value))}
          className="rounded-lg border border-line bg-card/70 px-3 py-2 text-sm text-fg"
        >
          {SPANS.map((s) => (
            <option key={s.days} value={s.days}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <span>
          {periodLabel(start, span)}
          {items && ` · ${visible.length} activités · ${mine.length} inscrites`}
        </span>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={applyRules}
            onChange={(e) => setApplyRules(e.target.checked)}
            className="accent-accent"
          />
          Appliquer mes règles
        </label>
      </div>

      {error && <Empty title="Chargement impossible" text={error} />}
      {!error && !items && <Empty title="Chargement du planning…" />}
      {items && days.length === 0 && (
        <Empty title="Rien à afficher" text="Essaie un autre filtre ou une autre période." />
      )}

      {days.map(([day, list]) => (
        <Section
          key={day}
          title={longDay(day + "T12:00")}
          hint={`${list.length} activité(s) · ${optionalOn(day)}/${settings.maxOptionalPerDay} optionnelles inscrites`}
        >
          {list
            .sort((a, b) => a.event.start.localeCompare(b.event.start))
            .map(({ event: ev, rule }) => {
              const status = statusOf(ev);
              const details = [
                `${hm(ev.start)}–${hm(ev.end)}`,
                ev.module.code,
                ev.seats.max !== null ? `${ev.seats.registered}/${ev.seats.max} places` : null,
                conflicts(ev) ? "chevauche une inscription" : null,
              ].filter(Boolean);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onOpen(ev.id)}
                  className="flex w-full items-center gap-4 px-4 py-3 text-left transition hover:bg-line/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate font-medium text-fg">
                      {rule.recommended && <span className="text-accent">★</span>}
                      <span className="truncate">{ev.title}</span>
                    </p>
                    <p className="truncate text-sm text-muted">{details.join(" · ")}</p>
                  </div>
                  <Pill tone={status.tone}>{status.label}</Pill>
                </button>
              );
            })}
        </Section>
      ))}
    </div>
  );
}
