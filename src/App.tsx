import { useCallback, useEffect, useState } from "react";
import { EventDialog } from "./components/EventDialog";
import { Button, Toast } from "./components/ui";
import { api } from "./lib/api";
import { addDays, mondayOf } from "./lib/format";
import type { Settings } from "./lib/types";
import { Inbox } from "./pages/Inbox";
import { Modules } from "./pages/Modules";
import { Rules } from "./pages/Rules";
import { Week } from "./pages/Week";

type Page = "inbox" | "week" | "modules" | "rules";

const TABS: { key: Page; label: string }[] = [
  { key: "inbox", label: "Propositions" },
  { key: "week", label: "Semaine" },
  { key: "modules", label: "Modules" },
  { key: "rules", label: "Règles" },
];

export default function App() {
  const [page, setPage] = useState<Page>("inbox");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [writes, setWrites] = useState(false);
  const [version, setVersion] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [span, setSpan] = useState(7);

  useEffect(() => {
    api.getSettings().then(setSettings);
    api.writesEnabled().then(setWrites);
  }, []);

  const notify = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 3500);
  }, []);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  // Ctrl+R refreshes the current page, like the GTK app did.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r") {
        e.preventDefault();
        refresh();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refresh]);

  // Refresh every 5 minutes, as the GTK app did.
  useEffect(() => {
    const id = window.setInterval(refresh, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [refresh]);

  if (!settings) return <div className="p-6 text-muted">Chargement…</div>;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-4 border-b border-line bg-bg-deep/70 px-4 py-2 backdrop-blur-sm">
        <span className="text-sm font-bold tracking-[0.2em] text-accent">PLANNING</span>
        <nav className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setPage(t.key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                page === t.key ? "bg-line text-fg" : "text-muted hover:text-fg"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          {page === "week" && (
            <>
              <Button onClick={() => setWeekStart((d) => addDays(d, -span))} title="Période précédente">
                ←
              </Button>
              <Button onClick={() => setWeekStart(mondayOf(new Date()))}>Aujourd'hui</Button>
              <Button onClick={() => setWeekStart((d) => addDays(d, span))} title="Période suivante">
                →
              </Button>
            </>
          )}
          <Button onClick={refresh} title="Actualiser (Ctrl+R)">
            ⟳
          </Button>
        </div>
      </header>

      {!writes && (
        <div className="border-b border-line bg-card/80 px-4 py-2 text-center text-xs text-muted">
          Lecture seule · lance avec EPIPLAN_ENABLE_WRITES=1 pour t'inscrire.
        </div>
      )}

      <main className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-3xl">
          {page === "inbox" && (
            <Inbox writes={writes} version={version} notify={notify} onOpen={setOpenId} onChanged={refresh} />
          )}
          {page === "week" && (
            <Week
              settings={settings}
              version={version}
              start={weekStart}
              span={span}
              onSpan={setSpan}
              onOpen={setOpenId}
            />
          )}
          {page === "modules" && <Modules settings={settings} version={version} />}
          {page === "rules" && (
            <Rules
              settings={settings}
              notify={notify}
              onSaved={(s) => {
                setSettings(s);
                refresh();
              }}
            />
          )}
        </div>
      </main>

      {openId !== null && (
        <EventDialog
          eventId={openId}
          writes={writes}
          onClose={() => setOpenId(null)}
          onChanged={refresh}
          notify={notify}
        />
      )}
      {toast && <Toast text={toast} />}
    </div>
  );
}
