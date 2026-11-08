import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { prefetch, useCached } from "../lib/cache";
import { EXAM_COLOR, moduleColor, tint } from "../lib/colors";
import {
  addDays,
  dayKey,
  hm,
  isoWeek,
  longDay,
  minutesOf,
  upcomingMonday,
  monthYear,
  rangeLabel,
  sameDay,
  WEEKDAYS_SHORT,
  ymd,
} from "../lib/format";
import { sameName, useFollowed, type FollowedMap } from "../lib/followed";
import { layoutDay, type Placed } from "../lib/layout";
import { usePrefs } from "../lib/prefs";
import { useNow } from "../lib/now";
import { matchesAll } from "../lib/text";
import type { EventView, ModuleRef, Settings, WeekItem } from "../lib/types";
import { statusOf } from "../components/EventDialog";
import { Avatar, Button, Empty, Faces, ModuleTag, PeopleLine, Pill, Segmented, StaleNotice, Switch } from "../components/ui";

/** One period of the planning, as stored in the page cache. */
function weekQuery(start: Date, span: number) {
  const from = ymd(start);
  const to = ymd(addDays(start, span));
  return { key: `week:${from}:${to}`, load: () => api.week(from, to) };
}

/** Longer periods are not preloaded: 3 months is several API windows. */
const PREFETCH_MAX_SPAN = 30;

const SPANS = [
  { value: 7, label: "Semaine" },
  { value: 14, label: "2 sem." },
  { value: 30, label: "Mois" },
  { value: 92, label: "3 mois" },
];

const STATUS = [
  { value: "all", label: "Tout" },
  { value: "mine", label: "Inscrites" },
  { value: "open", label: "Ouvertes" },
  { value: "reco", label: "Proposées" },
] as const;
type Status = (typeof STATUS)[number]["value"];

const MOMENTS = [
  { key: "morning", label: "Matin", test: (m: number) => m < 12 * 60 },
  { key: "afternoon", label: "Après-midi", test: (m: number) => m >= 12 * 60 && m < 18 * 60 },
  { key: "evening", label: "Soir", test: (m: number) => m >= 18 * 60 },
] as const;

type Advanced = { modules: string[]; moments: string[]; examsOnly: boolean; freeSeats: boolean; withFollowed: boolean; hideExcluded: boolean };
const NO_FILTERS: Advanced = { modules: [], moments: [], examsOnly: false, freeSeats: false, withFollowed: false, hideExcluded: true };

type Props = {
  settings: Settings;
  version: number;
  start: Date;
  onStart: (d: Date) => void;
  span: number;
  onSpan: (days: number) => void;
  onOpen: (id: number) => void;
  /** Show only the activities shared with this followed person (set from the sidebar or a panel). */
  focusPerson: string | null;
  onFocusPerson: (name: string | null) => void;
};

const HOUR_PX = 52;

const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  Date.parse(a.start) < Date.parse(b.end) && Date.parse(a.end) > Date.parse(b.start);


function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function Week({ settings, version, start, onStart, span, onSpan, onOpen, focusPerson, onFocusPerson }: Props) {
  // Weeks already seen come back without any call until the next refresh (lib/cache.ts).
  const current = weekQuery(start, span);
  const { data: items, error, loading, savedAt } = useCached<WeekItem[]>(current.key, version, current.load);

  // Once this period is up to date, load the one before and the one after in the background,
  // so ← / → are instant too. Short delay: a click right after the page shows goes first.
  useEffect(() => {
    if (loading || error || span > PREFETCH_MAX_SPAN) return;
    const id = window.setTimeout(() => {
      for (const step of [span, -span]) {
        const q = weekQuery(addDays(start, step), span);
        prefetch(q.key, version, q.load);
      }
    }, 500);
    return () => window.clearTimeout(id);
  }, [start, span, version, loading, error]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [adv, setAdv] = useState<Advanced>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const phone = useMedia("(max-width: 767px)");
  const grid = span === 7 && !phone;

  // ← / → change period, T today, / search, F filters (ignored while typing or with a panel open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === "ArrowLeft") onStart(addDays(start, -span));
      else if (e.key === "ArrowRight") onStart(addDays(start, span));
      else if (e.key.toLowerCase() === "t") onStart(upcomingMonday());
      else if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      } else if (e.key.toLowerCase() === "f") setShowFilters((s) => !s);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [start, span, onStart]);

  const mine = useMemo(() => (items ?? []).filter((i) => i.event.registered).map((i) => i.event), [items]);
  const people = useFollowed((items ?? []).map((i) => i.event.id), version);

  const modules = useMemo(
    () =>
      [...new Map((items ?? []).map((i) => [i.event.module.code, i.event.module])).values()].sort((a, b) =>
        a.code.localeCompare(b.code),
      ),
    [items],
  );

  const visible = useMemo(() => {
    if (!items) return [];
    return items.filter(({ event: ev, rule }) => {
      if (adv.hideExcluded && rule.hidden && !ev.registered) return false;
      if (query.trim() && !matchesAll(`${ev.title} ${ev.module.code} ${ev.module.name}`, query)) return false;
      if (status === "open" && (ev.registered || !ev.registrationOpen)) return false;
      if (status === "mine" && !ev.registered) return false;
      if (status === "reco" && !rule.recommended) return false;
      if (adv.modules.length && !adv.modules.includes(ev.module.code)) return false;
      if (adv.moments.length && !MOMENTS.some((m) => adv.moments.includes(m.key) && m.test(minutesOf(ev.start)))) return false;
      if (adv.examsOnly && !ev.isExam) return false;
      if (adv.freeSeats && (ev.seats.full || !ev.registrationOpen)) return false;
      if (adv.withFollowed && !people[ev.id]) return false;
      if (focusPerson && !people[ev.id]?.some((n) => sameName(n, focusPerson))) return false;
      return true;
    });
  }, [items, query, status, adv, people, focusPerson]);

  const activeFilters =
    adv.modules.length + adv.moments.length + Number(adv.examsOnly) + Number(adv.freeSeats) + Number(adv.withFollowed) + Number(!adv.hideExcluded);
  const conflicts = (ev: EventView) => !ev.registered && mine.some((m) => overlaps(m, ev));
  const proposals = visible.filter((i) => !i.event.registered && i.rule.recommended).length;
  const withFollowedCount = visible.filter((i) => people[i.event.id]).length;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-end justify-between gap-4 px-4 pt-5 pb-4 sm:px-5 lg:px-8 lg:pt-8">
        <div>
          <h1 className="text-[22px] font-medium tracking-tight text-fg">{monthYear(start)}</h1>
          <p className="mt-0.5 text-[13px] text-muted">
            {span === 7 ? `Semaine ${isoWeek(start)}, ` : ""}
            {rangeLabel(start, span)}
            {items && `. ${mine.length} inscrite${mine.length > 1 ? "s" : ""}, ${proposals} proposée${proposals > 1 ? "s" : ""}`}
            {items && withFollowedCount > 0 && `, ${withFollowedCount} avec des personnes que tu suis`}
            {items && "."}
          </p>
          {focusPerson && (
            <p className="mt-2 inline-flex items-center gap-2 rounded-full border border-line-strong bg-card py-0.5 pr-1 pl-0.5 text-[13px] text-fg">
              <Avatar name={focusPerson} size={22} ring={false} />
              Avec {focusPerson}
              <button
                type="button"
                onClick={() => onFocusPerson(null)}
                aria-label={`Ne plus filtrer sur ${focusPerson}`}
                className="grid size-5 place-items-center rounded-full text-faint hover:bg-line hover:text-fg"
              >
                ✕
              </button>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Période" value={span} options={SPANS} onChange={onSpan} />
          <div className="flex items-center">
            <Button title="Période précédente (←)" onClick={() => onStart(addDays(start, -span))}>
              ‹
            </Button>
            <Button variant="outline" onClick={() => onStart(upcomingMonday())} title="Semaine en cours, ou la suivante le week-end (T)">
              Aujourd'hui
            </Button>
            <Button title="Période suivante (→)" onClick={() => onStart(addDays(start, span))}>
              ›
            </Button>
          </div>
        </div>
      </header>

      <div className="border-b border-line px-4 pb-3 sm:px-5 lg:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && (e.currentTarget.blur(), setQuery(""))}
            placeholder="Rechercher une activité ou un module  /"
            aria-label="Rechercher dans la période"
            className="h-8 min-w-0 flex-1 basis-56 rounded-md border border-line bg-card/50 px-3 text-[13px] text-fg outline-none focus:border-accent"
          />
          <Segmented label="Statut" value={status} options={[...STATUS]} onChange={setStatus} />
          <Button
            variant="outline"
            onClick={() => setShowFilters((s) => !s)}
            title="Filtres avancés (F)"
            className={activeFilters ? "border-accent/60 text-accent" : ""}
          >
            Filtres{activeFilters ? ` (${activeFilters})` : ""}
          </Button>
        </div>

        {showFilters && (
          <div className="mt-3 grid gap-4 rounded-lg border border-line bg-card/50 p-4 text-[13px] sm:grid-cols-[2fr_1fr]">
            <fieldset>
              <legend className="mb-2 font-medium text-fg">Modules</legend>
              {modules.length === 0 && <p className="text-faint">Aucune activité sur cette période.</p>}
              <div className="flex flex-wrap gap-1.5">
                {modules.map((m: ModuleRef) => {
                  const on = adv.modules.includes(m.code);
                  return (
                    <button
                      key={m.code}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setAdv((a) => ({ ...a, modules: toggle(a.modules, m.code) }))}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 transition-colors ${
                        on ? "border-accent/60 bg-accent/10 text-fg" : "border-line text-muted hover:border-line-strong"
                      }`}
                      title={m.name}
                    >
                      <span className="size-2 rounded-[3px]" style={{ background: moduleColor(m.code) }} />
                      {m.name.replace(/^[A-Z]\d+ - /, "")}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className="space-y-3">
              <fieldset>
                <legend className="mb-2 font-medium text-fg">Moment</legend>
                <div className="flex flex-wrap gap-1.5">
                  {MOMENTS.map((m) => {
                    const on = adv.moments.includes(m.key);
                    return (
                      <button
                        key={m.key}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setAdv((a) => ({ ...a, moments: toggle(a.moments, m.key) }))}
                        className={`h-7 rounded-md border px-2.5 transition-colors ${
                          on ? "border-accent/60 bg-accent/10 text-fg" : "border-line text-muted hover:border-line-strong"
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              {(
                [
                  ["withFollowed", "Avec des personnes que je suis"],
                  ["examsOnly", "Examens seulement"],
                  ["freeSeats", "Places disponibles"],
                  ["hideExcluded", "Masquer ce que mes règles excluent"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-3 text-muted">
                  {label}
                  <Switch label={label} checked={adv[key]} onChange={(v) => setAdv((a) => ({ ...a, [key]: v }))} />
                </label>
              ))}
              {activeFilters > 0 && (
                <button type="button" onClick={() => setAdv(NO_FILTERS)} className="text-xs text-accent hover:underline">
                  Réinitialiser les filtres
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {items && error && (
          <div className="px-4 sm:px-5 lg:px-8">
            <StaleNotice error={error} savedAt={savedAt} />
          </div>
        )}
        {error && !items && <Empty title="Le planning n'a pas pu être chargé" text={`${error} Réessaie avec Ctrl+R.`} />}
        {!error && !items && <Empty title="Chargement du planning…" />}
        {items &&
          (grid ? (
            <WeekGrid start={start} items={visible} settings={settings} people={people} conflicts={conflicts} onOpen={onOpen} />
          ) : (
            <Agenda items={visible} people={people} conflicts={conflicts} onOpen={onOpen} />
          ))}
      </div>

      {items && <Legend items={visible} anyFollowed={withFollowedCount > 0} />}
    </div>
  );
}

/* ───────────────────────── Week grid ───────────────────────── */

function WeekGrid({
  start,
  items,
  settings,
  people,
  conflicts,
  onOpen,
}: {
  start: Date;
  items: WeekItem[];
  settings: Settings;
  people: FollowedMap;
  conflicts: (ev: EventView) => boolean;
  onOpen: (id: number) => void;
}) {
  const today = useNow();
  const allDays = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const hasEvents = (d: Date) => items.some((i) => dayKey(i.event.start) === ymd(d));
  // Weekend columns only when something happens then, or when the rules allow weekends.
  const days = allDays.filter((d, i) => i < 5 || !settings.noWeekends || hasEvents(d));

  const { prefs } = usePrefs();
  const first = Math.min(prefs.hourStart, ...items.map((i) => Math.floor(minutesOf(i.event.start) / 60)));
  const last = Math.max(prefs.hourEnd, ...items.map((i) => Math.ceil(minutesOf(i.event.end) / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const nowMin = today.getHours() * 60 + today.getMinutes();
  const top = (min: number) => ((min - first * 60) / 60) * HOUR_PX;

  return (
    <div className="px-4 pb-6 sm:px-5 lg:px-8">
      <div className="sticky top-0 z-10 grid border-b border-line bg-bg/60 backdrop-blur-md"
        style={{ gridTemplateColumns: `3rem repeat(${days.length}, minmax(0, 1fr))` }}>
        <span />
        {days.map((d) => {
          const isToday = sameDay(d, today);
          return (
            <div key={ymd(d)} className="flex items-baseline gap-1.5 px-2 py-2.5">
              <span className={`text-xs ${isToday ? "text-accent" : "text-faint"}`}>{WEEKDAYS_SHORT[d.getDay()]}</span>
              <span
                className={`text-[17px] ${isToday ? "font-semibold text-accent" : d < today && !isToday ? "text-faint" : "text-fg"}`}
              >
                {d.getDate()}
              </span>
            </div>
          );
        })}
      </div>

      <div className="relative mt-3 grid" style={{ gridTemplateColumns: `3rem repeat(${days.length}, minmax(0, 1fr))` }}>
        <div>
          {hours.map((h) => (
            <div key={h} className="relative text-right text-[11px] text-faint" style={{ height: HOUR_PX }}>
              <span className="absolute -top-2 right-2">{h}:00</span>
            </div>
          ))}
        </div>

        {days.map((d) => {
          const key = ymd(d);
          const placed = layoutDay(items.filter((i) => dayKey(i.event.start) === key));
          const isToday = sameDay(d, today);
          return (
            <div key={key} className={`relative border-l border-line ${isToday ? "bg-accent/[0.03]" : ""}`}>
              {hours.map((h) => (
                <div key={h} className="border-t border-line/70" style={{ height: HOUR_PX }} />
              ))}
              {isToday && nowMin >= first * 60 && nowMin <= last * 60 && (
                <div className="pointer-events-none absolute inset-x-0 z-[5] flex items-center" style={{ top: top(nowMin) }}>
                  <span className="-ml-1 size-2 rounded-full bg-red" />
                  <span className="h-px flex-1 bg-red" />
                </div>
              )}
              {placed.map((p) => (
                <GridEvent
                  key={p.event.id}
                  item={p}
                  names={people[p.event.id] ?? []}
                  conflict={conflicts(p.event)}
                  style={{
                    top: top(minutesOf(p.event.start)) + 1,
                    height: Math.max(22, top(minutesOf(p.event.end)) - top(minutesOf(p.event.start)) - 2),
                    left: `calc(${(p.col / p.cols) * 100}% + 2px)`,
                    width: `calc(${100 / p.cols}% - 4px)`,
                  }}
                  onOpen={onOpen}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GridEvent({
  item,
  names,
  conflict,
  style,
  onOpen,
}: {
  item: Placed;
  names: string[];
  conflict: boolean;
  style: React.CSSProperties;
  onOpen: (id: number) => void;
}) {
  const { event: ev, rule } = item;
  const color = ev.isExam ? EXAM_COLOR : moduleColor(ev.module.code);
  const proposal = !ev.registered && rule.recommended && ev.registrationOpen;
  const inactive = !ev.registered && !proposal;
  const short = (style.height as number) < 40;

  return (
    <button
      type="button"
      onClick={() => onOpen(ev.id)}
      title={`${ev.title}\n${hm(ev.start)}–${hm(ev.end)}, ${ev.module.code}${names.length ? `\nAvec ${names.join(", ")}` : ""}`}
      className={`absolute z-[2] overflow-hidden rounded-[5px] px-1.5 text-left transition-[filter] hover:brightness-125 ${
        proposal ? "ev-proposal" : ""
      } ${inactive && !names.length ? "opacity-55" : ""} ${names.length ? "ring-1 ring-accent" : ""}`}
      style={{
        ...style,
        ["--ev-color" as string]: color,
        background: proposal ? undefined : ev.registered ? tint(color, 0.2) : tint(color, 0.07),
        borderLeft: proposal ? undefined : `3px solid ${ev.registered ? color : tint(color, 0.45)}`,
      }}
    >
      <p className={`truncate text-[12px] leading-tight font-medium ${ev.registered ? "text-fg" : "text-muted"} ${short ? "pt-[3px]" : "pt-1"}`}>
        {ev.isExam && <span className="mr-1 text-red">Examen</span>}
        {ev.title}
      </p>
      {!short && (
        <p className="truncate text-[11px] text-muted">
          {hm(ev.start)}–{hm(ev.end)}
          {conflict && <span className="text-yellow"> chevauchement</span>}
        </p>
      )}
      {names.length > 0 &&
        ((style.height as number) >= 60 ? (
          <PeopleLine names={names} max={3} size={16} className="absolute right-1.5 bottom-1 left-1.5 text-[11px] font-medium text-fg" />
        ) : (
          <span className={`absolute right-1 ${short ? "top-1/2 -translate-y-1/2" : "bottom-1"}`}>
            <Faces names={names} max={short ? 1 : 3} size={16} />
          </span>
        ))}
    </button>
  );
}

/* ───────────────────────── Agenda (longer periods) ───────────────────────── */

function Agenda({
  items,
  people,
  conflicts,
  onOpen,
}: {
  items: WeekItem[];
  people: FollowedMap;
  conflicts: (ev: EventView) => boolean;
  onOpen: (id: number) => void;
}) {
  const days = useMemo(() => {
    const map = new Map<string, WeekItem[]>();
    for (const item of items) map.set(dayKey(item.event.start), [...(map.get(dayKey(item.event.start)) ?? []), item]);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [items]);

  if (days.length === 0) return <Empty title="Rien sur cette période" text="Change de filtre ou avance d'une période avec →." />;

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 sm:px-8">
      {days.map(([day, list]) => {
        return (
          <section key={day} className="grid grid-cols-[4.5rem_1fr] gap-3 sm:grid-cols-[5.5rem_1fr] sm:gap-4 border-b border-line py-4 last:border-0">
            <div>
              <p className="text-[13px] font-medium text-fg">{longDay(day + "T12:00").split(" ").slice(0, 2).join(" ")}</p>
              <p className="text-xs text-faint">{longDay(day + "T12:00").split(" ").slice(2).join(" ")}</p>
            </div>
            <div className="space-y-1">
              {list
                .sort((a, b) => a.event.start.localeCompare(b.event.start))
                .map(({ event: ev, rule }) => {
                  const status = statusOf(ev);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onOpen(ev.id)}
                      className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 sm:grid-cols-[6.5rem_1fr_auto] rounded-md px-2 py-1.5 text-left hover:bg-line/60"
                    >
                      <span className="col-span-2 text-[13px] text-muted sm:col-span-1">
                        {hm(ev.start)}–{hm(ev.end)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] text-fg">
                          {ev.isExam && <span className="mr-1 text-red">Examen</span>}
                          {ev.title}
                        </span>
                        <span className="flex items-center gap-3">
                          <ModuleTag code={ev.module.code} />
                          {rule.recommended && !ev.registered && <span className="text-xs text-accent">proposée</span>}
                          {conflicts(ev) && <span className="text-xs text-yellow">chevauche une inscription</span>}
                          {people[ev.id] && <PeopleLine names={people[ev.id]} size={16} className="text-xs font-medium text-fg" />}
                        </span>
                      </span>
                      <Pill tone={status.tone}>{status.label}</Pill>
                    </button>
                  );
                })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* ───────────────────────── Legend ───────────────────────── */

function Legend({ items, anyFollowed }: { items: WeekItem[]; anyFollowed: boolean }) {
  const families = [...new Map(items.map((i) => [i.event.module.code, i.event.module])).values()].sort((a, b) =>
    a.code.localeCompare(b.code),
  );
  if (families.length === 0) return null;
  return (
    <footer className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line px-5 py-2.5 text-xs text-muted lg:px-8">
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-4 rounded-[3px] border-l-[3px] border-blue bg-blue/20" /> inscrite
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-4 rounded-[3px] border border-dashed border-blue" /> proposée
      </span>
      {anyFollowed && (
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-4 rounded-[3px] ring-1 ring-accent" /> avec des personnes que tu suis
        </span>
      )}
      <span className="h-3 w-px bg-line-strong max-lg:hidden" />
      {families.map((m) => (
        <span key={m.code} className="flex items-center gap-1.5 max-lg:hidden" title={m.code}>
          <span className="size-2 rounded-[3px]" style={{ background: moduleColor(m.code) }} />
          {m.name.replace(/^[A-Z]\d+ - /, "")}
        </span>
      ))}
    </footer>
  );
}
