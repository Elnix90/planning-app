import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { prefetch, useCached } from "../lib/cache";
import { moduleColor } from "../lib/colors";
import {
  addDays,
  dayKey,
  hm,
  isoWeek,
  longDay,
  minutesOf,
  upcomingMonday,
  rangeLabel,
  ymd,
} from "../lib/format";
import { sameName, useFollowed, type FollowedMap } from "../lib/followed";
import { useMySlots, withMySlot } from "../lib/slots";
import { usePrefs } from "../lib/prefs";
import { matchesAll } from "../lib/text";
import type { EventView, ModuleRef, Settings, WeekItem } from "../lib/types";
import { statusOf } from "../components/EventDialog";
import { PlanningCalendar, type CalendarView } from "../components/PlanningCalendar";
import { periodOf } from "../lib/period";
import { promotionLabel } from "../lib/promotions";
import { Avatar, Button, Empty, ModuleTag, PeopleLine, Pill, Segmented, Select, StaleNotice, Switch } from "../components/ui";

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
  /** My cursus code, to name the promotions of my cursus "Promotion 2029". */
  myCursus: string | null;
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

export function Week({ settings, myCursus, version, start, onStart, span, onSpan, onOpen, focusPerson, onFocusPerson }: Props) {
  const phone = useMedia("(max-width: 767px)");
  const period = periodOf(start, span, phone);

  // Whose planning is shown: mine, a followed person ticked in Règles, or a followed promotion.
  // Selector values: "" (mine), "person:<name>", "promo:<cursus:year>".
  const shown = (settings.schedules ?? []).filter((n) => settings.people.some((p) => sameName(p, n)));
  const promos = settings.promotions ?? [];
  const [selected, setSelected] = useState("");
  const who = selected.startsWith("person:") && shown.some((n) => sameName(n, selected.slice(7))) ? selected.slice(7) : null;
  const promo = selected.startsWith("promo:") && promos.includes(selected.slice(6)) ? selected.slice(6) : null;
  /** Whose activities the grid draws (null: mine). */
  const owner = who ?? (promo ? promotionLabel(promo, myCursus) : null);
  // Rebuilding someone's schedule reads every activity of the period: a month at most.
  const tooLong = who !== null && span > 30;

  // Weeks already seen come back without any call until the next refresh (lib/cache.ts).
  // A person's schedule is cached in memory only ("person:" is never saved to disk).
  const [from, to] = [ymd(period.from), ymd(addDays(period.from, period.days))];
  const current =
    who && !tooLong
      ? { key: `person:${who}:${from}:${to}`, load: () => api.personWeek(who, from, to) }
      : promo
        ? { key: `promo:${promo}:${from}:${to}`, load: () => api.promotionWeek(promo, from, to) }
        : weekQuery(period.from, period.days);
  const { data: loaded, error, loading, savedAt } = useCached<WeekItem[]>(current.key, version, current.load);
  // Where I have a slot, the grid and the list show my slot only, not the whole activity.
  // Not on someone else's schedule: their activity keeps its own hours, not my slot.
  const slots = useMySlots(owner === null ? loaded : undefined, version);
  const items = useMemo(() => (loaded && owner === null ? withMySlot(loaded, slots) : loaded), [loaded, slots, owner]);

  // Once this period is up to date, load the one before and the one after in the background,
  // so ← / → are instant too. Short delay: a click right after the page shows goes first.
  useEffect(() => {
    if (loading || error || span > PREFETCH_MAX_SPAN || owner) return;
    const id = window.setTimeout(() => {
      for (const n of [1, -1]) {
        const p = periodOf(period.step(n), span, phone);
        const q = weekQuery(p.from, p.days);
        prefetch(q.key, version, q.load);
      }
    }, 500);
    return () => window.clearTimeout(id);
    // `period` is derived from start, span and phone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, span, phone, version, loading, error, owner]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [adv, setAdv] = useState<Advanced>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  // ← / → change period, T today, / search, F filters (ignored while typing or with a panel open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === "ArrowLeft") onStart(period.step(-1));
      else if (e.key === "ArrowRight") onStart(period.step(1));
      else if (e.key.toLowerCase() === "t") onStart(upcomingMonday());
      else if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      } else if (e.key.toLowerCase() === "f") setShowFilters((s) => !s);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, span, phone, onStart]);

  const mine = useMemo(() => (items ?? []).filter((i) => i.event.registered).map((i) => i.event), [items]);
  const followed = useFollowed((items ?? []).map((i) => i.event.id), version);
  // On someone's schedule, they are in every activity: only the others are worth showing.
  const people = useMemo(() => {
    if (!who) return followed;
    const out: typeof followed = {};
    for (const [id, names] of Object.entries(followed)) {
      const others = names.filter((n) => !sameName(n, who));
      if (others.length) out[Number(id)] = others;
    }
    return out;
  }, [followed, who]);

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
  // Overlaps with my registrations: meaningless on someone else's schedule.
  const conflicts = useCallback((ev: EventView) => !owner && !ev.registered && mine.some((m) => overlaps(m, ev)), [mine, owner]);
  const proposals = visible.filter((i) => !i.event.registered && i.rule.recommended).length;
  const withFollowedCount = visible.filter((i) => people[i.event.id]).length;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-end justify-between gap-4 px-4 pt-5 pb-4 sm:px-5 lg:px-8 lg:pt-8">
        <div>
          <h1 className="text-[22px] font-medium tracking-tight text-fg">{period.label}</h1>
          <p className="mt-0.5 text-[13px] text-muted">
            {span === 7 ? `Semaine ${isoWeek(start)}, ${rangeLabel(start, span)}` : span === 30 ? "Tout le mois" : rangeLabel(start, span)}
            {who
              ? items && !tooLong && `. ${items.length} activité${items.length > 1 ? "s" : ""} de ${who} dans ton cursus, dont ${mine.length} avec toi.`
              : promo
                ? items && `. ${owner} : ${items.length} activité${items.length > 1 ? "s" : ""}, dont ${mine.length} avec toi.`
              : items && (
                  <>
                    {`. ${mine.length} inscrite${mine.length > 1 ? "s" : ""}, ${proposals} proposée${proposals > 1 ? "s" : ""}`}
                    {withFollowedCount > 0 && `, ${withFollowedCount} avec des personnes que tu suis`}.
                  </>
                )}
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
          {shown.length + promos.length > 0 && (
            <Select
              label="Planning affiché"
              value={who ? `person:${who}` : promo ? `promo:${promo}` : ""}
              options={[
                { value: "", label: "Mon planning" },
                ...shown.map((n) => ({ value: `person:${n}`, label: `Planning de ${n}` })),
                ...promos.map((p) => ({ value: `promo:${p}`, label: promotionLabel(p, myCursus) })),
              ]}
              onChange={setSelected}
            />
          )}
          <Segmented label="Période" value={span} options={SPANS} onChange={onSpan} />
          <div className="flex items-center">
            <Button title="Période précédente (←)" onClick={() => onStart(period.step(-1))}>
              ‹
            </Button>
            <Button variant="outline" onClick={() => onStart(upcomingMonday())} title="Semaine en cours, ou la suivante le week-end (T)">
              Aujourd'hui
            </Button>
            <Button title="Période suivante (→)" onClick={() => onStart(period.step(1))}>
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

      <div className={`min-h-0 flex-1 ${period.view === "list" ? "overflow-y-auto" : "flex flex-col"}`}>
        {items && error && (
          <div className="px-4 sm:px-5 lg:px-8">
            <StaleNotice error={error} savedAt={savedAt} />
          </div>
        )}
        {tooLong && <Empty title={`Le planning de ${who} se lit au plus sur un mois`} text="Choisis Semaine, 2 sem. ou Mois." />}
        {!tooLong && error && !items && <Empty title="Le planning n'a pas pu être chargé" text={`${error} Réessaie avec Ctrl+R.`} />}
        {!tooLong && !error && !items && (
          <Empty
            title={who ? `Reconstitution du planning de ${who}…` : promo ? `Chargement : ${owner}…` : "Chargement du planning…"}
            text={who ? "Lecture des listes d'inscrits : quelques secondes la première fois." : undefined}
          />
        )}
        {items && !tooLong &&
          (period.view === "list" ? (
            <Agenda items={visible} people={people} conflicts={conflicts} onOpen={onOpen} />
          ) : (
            <Grid
              view={period.view}
              date={period.date}
              items={visible}
              settings={settings}
              people={people}
              conflicts={conflicts}
              onOpen={onOpen}
              owner={owner}
              onWeek={(monday) => {
                onSpan(7);
                onStart(monday);
              }}
            />
          ))}
      </div>

      {items && <Legend items={visible} anyFollowed={withFollowedCount > 0} />}
    </div>
  );
}

/* ───────────────────────── Week and month grids ───────────────────────── */

function Grid({
  view,
  date,
  items,
  settings,
  people,
  conflicts,
  onOpen,
  onWeek,
  owner,
}: {
  owner: string | null;
  view: CalendarView;
  date: Date;
  items: WeekItem[];
  settings: Settings;
  people: FollowedMap;
  conflicts: (ev: EventView) => boolean;
  onOpen: (id: number) => void;
  onWeek: (monday: Date) => void;
}) {
  const { prefs } = usePrefs();
  // The hours of the settings, widened to fit every activity of the period.
  const first = Math.min(prefs.hourStart, ...items.map((i) => Math.floor(minutesOf(i.event.start) / 60)));
  const last = Math.max(prefs.hourEnd, ...items.map((i) => Math.ceil(minutesOf(i.event.end) / 60)));
  // Weekend columns only when something happens then, or when the rules allow weekends.
  const weekend = !settings.noWeekends || items.some((i) => [0, 6].includes(new Date(i.event.start).getDay()));

  return (
    <div className="min-h-0 flex-1 px-4 pt-3 pb-4 sm:px-5 lg:px-8">
      <PlanningCalendar
        view={view}
        date={date}
        items={items}
        people={people}
        conflicts={conflicts}
        hours={[first, Math.min(24, last)]}
        weekend={weekend}
        onOpen={onOpen}
        onWeek={onWeek}
        owner={owner}
      />
    </div>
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
