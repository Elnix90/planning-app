// Watches the next 4 weeks: notifies when the planning changes, when new proposals appear,
// and reminds before each registered activity. State lives in localStorage so a restart
// does not re-announce what was already seen.

import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { addDays, hm, longDay, ymd } from "./format";
import { notify } from "./notify";
import type { Prefs } from "./prefs";
import type { EventView, WeekItem } from "./types";

type Snap = Record<string, { title: string; start: string; end: string }>;

const KEYS = { snap: "planning.snapshot", seen: "planning.seenProposals", reminded: "planning.reminded" };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore: worst case a change is announced twice */
  }
}

const when = (ev: { start: string; end: string }) => `${longDay(ev.start)}, ${hm(ev.start)}–${hm(ev.end)}`;

/** What changed between two snapshots of registered activities, as notification texts. */
export function diffPlanning(before: Snap, after: Snap): { title: string; body: string }[] {
  const out: { title: string; body: string }[] = [];
  for (const [id, ev] of Object.entries(after)) {
    const old = before[id];
    if (!old) out.push({ title: "Ajouté à ton planning", body: `${ev.title}\n${when(ev)}` });
    else if (old.start !== ev.start || old.end !== ev.end)
      out.push({ title: "Horaire modifié", body: `${ev.title}\nMaintenant : ${when(ev)}` });
  }
  for (const [id, ev] of Object.entries(before)) {
    if (!after[id] && Date.parse(ev.end) > Date.now())
      out.push({ title: "Retiré de ton planning", body: `${ev.title}\nÉtait prévu ${when(ev)}` });
  }
  return out;
}

type Options = {
  prefs: Prefs;
  version: number;
  toast: (text: string) => void;
};

/** Runs in App for the whole session. Returns the activities of the next 4 weeks (for search). */
export function useWatcher({ prefs, version, toast }: Options) {
  const [items, setItems] = useState<WeekItem[]>([]);
  const mineRef = useRef<EventView[]>([]);

  const announce = (title: string, body: string) => {
    toast(`${title} : ${body.split("\n")[0]}`);
    // A notification is only useful when the window is not in front of the user.
    if (!document.hasFocus()) notify(title, body);
  };

  // Check planning + proposals each time the app refreshes.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const today = new Date();
      try {
        const week = await api.week(ymd(today), ymd(addDays(today, 28)));
        if (cancelled) return;
        setItems(week);
        const mine = week.filter((i) => i.event.registered).map((i) => i.event);
        mineRef.current = mine;
        const snap: Snap = Object.fromEntries(mine.map((e) => [e.id, { title: e.title, start: e.start, end: e.end }]));
        const before = read<Snap | null>(KEYS.snap, null);
        if (before && prefs.notifyChanges) diffPlanning(before, snap).forEach((c) => announce(c.title, c.body));
        write(KEYS.snap, snap);

        if (prefs.notifyProposals) {
          const advice = await api.advice(ymd(today));
          if (cancelled) return;
          const seen = read<number[] | null>(KEYS.seen, null);
          const ids = advice.picks.map((p) => p.ev.id);
          if (seen) {
            const fresh = advice.picks.filter((p) => !seen.includes(p.ev.id));
            if (fresh.length === 1) announce("Nouvelle proposition", `${fresh[0].ev.title}\n${when(fresh[0].ev)}`);
            else if (fresh.length > 1)
              announce(`${fresh.length} nouvelles propositions`, fresh.map((p) => p.ev.title).join("\n"));
          }
          write(KEYS.seen, [...new Set([...(seen ?? []), ...ids])].slice(-500));
        }
      } catch {
        /* offline or session expired: the pages show the error, try again next time */
      }
    };
    check();
    return () => {
      cancelled = true;
    };
    // App bumps `version` on Ctrl+R, after each registration and every `refreshMinutes`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, prefs.notifyChanges, prefs.notifyProposals]);

  // Reminders, checked every 30 s against the last known registered activities.
  useEffect(() => {
    if (prefs.reminderMinutes <= 0) return;
    const tick = () => {
      const now = Date.now();
      const done = read<string[]>(KEYS.reminded, []);
      let changed = false;
      for (const ev of mineRef.current) {
        const key = `${ev.id}@${ev.start}`;
        const left = (Date.parse(ev.start) - now) / 60_000;
        if (left > 0 && left <= prefs.reminderMinutes && !done.includes(key)) {
          const mins = Math.round(left);
          const body = `${ev.title}\n${hm(ev.start)}–${hm(ev.end)}, ${ev.module.code}`;
          toast(`Dans ${mins} min : ${ev.title}`);
          notify(`Dans ${mins} min`, body); // always: a reminder must reach you
          done.push(key);
          changed = true;
        }
      }
      if (changed) write(KEYS.reminded, done.slice(-300));
    };
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.reminderMinutes]);

  return items;
}
