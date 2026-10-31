import { useCallback, useEffect, useMemo, useState } from "react";
import { EventDialog } from "./components/EventDialog";
import { Palette, ShortcutsHelp, type Command } from "./components/Palette";
import { BottomNav, NAV, Sidebar, type Page } from "./components/Sidebar";
import { Toast } from "./components/ui";
import { api } from "./lib/api";
import { addDays, mondayOf, upcomingMonday } from "./lib/format";
import { applyTheme, loadPrefs, onSystemThemeChange, PrefsContext, savePrefs, THEMES, type Prefs } from "./lib/prefs";
import type { Profile, Settings as Rules } from "./lib/types";
import { useWatcher } from "./lib/watcher";
import { Inbox } from "./pages/Inbox";
import { Modules } from "./pages/Modules";
import { Rules as RulesPage } from "./pages/Rules";
import { Settings } from "./pages/Settings";
import { Week } from "./pages/Week";

const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;

export default function App() {
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [page, setPage] = useState<Page>(() => loadPrefs().startPage);
  const [rules, setRules] = useState<Rules | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [writes, setWrites] = useState(false);
  const [version, setVersion] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(() => upcomingMonday());
  const [span, setSpan] = useState(7);
  const [overlay, setOverlay] = useState<"palette" | "help" | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [boot, setBoot] = useState(0);

  const setPrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefsState((p) => {
      const next = { ...p, ...patch };
      savePrefs(next);
      return next;
    });
  }, []);

  useEffect(() => {
    applyTheme(prefs);
    return onSystemThemeChange(() => applyTheme(prefs));
  }, [prefs]);

  useEffect(() => {
    setBootError(null);
    api
      .getSettings()
      .then(setRules)
      .catch((e) => setBootError(String(e)));
    api.writesEnabled().then(setWrites).catch(() => setWrites(false));
    api.profile().then(setProfile).catch(() => setProfile(null));
  }, [boot]);

  const notify = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 4000);
  }, []);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  const upcoming = useWatcher({ prefs, version, toast: notify });

  // Automatic refresh (pages + change detection).
  useEffect(() => {
    const id = window.setInterval(refresh, Math.max(1, prefs.refreshMinutes) * 60_000);
    return () => window.clearInterval(id);
  }, [refresh, prefs.refreshMinutes]);

  // Global shortcuts; page-specific ones (←, →, T, /, F) live in Week.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && k === "r") {
        e.preventDefault();
        refresh();
      } else if (mod && k === "k") {
        e.preventDefault();
        setOverlay((o) => (o === "palette" ? null : "palette"));
      } else if (mod && e.key === ",") {
        e.preventDefault();
        setPage("settings");
      } else if (!typing(e) && !mod && !e.altKey && overlay === null && openId === null) {
        const n = Number(e.key);
        if (n >= 1 && n <= NAV.length) setPage(NAV[n - 1].key);
        else if (e.key === "?") setOverlay("help");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refresh, overlay, openId]);

  const goWeek = useCallback((d: Date) => {
    setWeekStart(mondayOf(d));
    setPage("week");
  }, []);

  const commands = useMemo<Command[]>(
    () => [
      ...NAV.map((n) => ({ id: `page-${n.key}`, group: "Pages", label: n.label, hint: n.hint, run: () => setPage(n.key) })),
      { id: "today", group: "Actions", label: "Aller à cette semaine", hint: "T", run: () => goWeek(upcomingMonday()) },
      { id: "next", group: "Actions", label: "Semaine suivante", run: () => goWeek(addDays(upcomingMonday(), 7)) },
      { id: "refresh", group: "Actions", label: "Actualiser", hint: "Ctrl R", run: refresh },
      { id: "help", group: "Actions", label: "Raccourcis clavier", hint: "?", run: () => setOverlay("help") },
      ...THEMES.map((t) => ({ id: `theme-${t.id}`, group: "Thème", label: `Thème ${t.label}`, run: () => setPrefs({ theme: t.id }) })),
    ],
    [refresh, setPrefs, goWeek],
  );

  if (!rules)
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        {bootError ? (
          <div className="max-w-sm space-y-3">
            <p className="font-medium text-fg">Tes règles n'ont pas pu être lues</p>
            <p className="text-[13px] text-muted">{bootError}</p>
            <p className="text-xs text-faint">Fichier : ~/.config/epiplan/planning_app.json</p>
            <button
              type="button"
              onClick={() => setBoot((b) => b + 1)}
              className="h-8 rounded-md border border-line-strong px-3 text-[13px] text-fg hover:bg-line"
            >
              Réessayer
            </button>
          </div>
        ) : (
          <p className="text-[13px] text-muted">Chargement…</p>
        )}
      </div>
    );

  return (
    <PrefsContext.Provider value={{ prefs, setPrefs }}>
      <div className="flex h-full">
        <Sidebar
          page={page}
          onPage={setPage}
          profile={profile}
          weekStart={weekStart}
          onPickDay={(d) => setWeekStart(mondayOf(d))}
          writes={writes}
          onRefresh={refresh}
          onSearch={() => setOverlay("palette")}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Phone: compact top bar with search; BottomNav replaces the sidebar. */}
          <header className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2.5 md:hidden">
            <p className="text-[15px] font-semibold text-fg">Planning</p>
            <button
              type="button"
              onClick={() => setOverlay("palette")}
              className="h-8 rounded-md border border-line px-3 text-[13px] text-muted"
            >
              Rechercher
            </button>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto">
            {page === "week" ? (
              <Week
                settings={rules}
                version={version}
                start={weekStart}
                onStart={setWeekStart}
                span={span}
                onSpan={setSpan}
                onOpen={setOpenId}
              />
            ) : (
              <div className="mx-auto max-w-3xl px-4 py-6 sm:px-5 lg:px-8 lg:py-8">
                {page === "inbox" && (
                  <Inbox writes={writes} version={version} notify={notify} onOpen={setOpenId} onChanged={refresh} />
                )}
                {page === "modules" && <Modules settings={rules} version={version} />}
                {page === "rules" && (
                  <RulesPage
                    settings={rules}
                    notify={notify}
                    onSaved={(s) => {
                      setRules(s);
                      refresh();
                    }}
                  />
                )}
                {page === "settings" && <Settings writes={writes} toast={notify} />}
              </div>
            )}
          </main>

          <BottomNav page={page} onPage={setPage} />
        </div>

        {openId !== null && (
          <EventDialog
            eventId={openId}
            writes={writes}
            onClose={() => setOpenId(null)}
            onChanged={refresh}
            notify={notify}
          />
        )}
        {overlay === "palette" && (
          <Palette commands={commands} items={upcoming} onOpenEvent={setOpenId} onClose={() => setOverlay(null)} />
        )}
        {overlay === "help" && <ShortcutsHelp onClose={() => setOverlay(null)} />}
        {toast && <Toast text={toast} />}
      </div>
    </PrefsContext.Provider>
  );
}
