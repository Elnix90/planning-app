import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { moduleColor } from "../lib/colors";
import { hm, shortDay } from "../lib/format";
import { SHORTCUTS } from "../lib/shortcuts";
import { fold } from "../lib/text";
import type { WeekItem } from "../lib/types";
import { Kbd, useDialogFocus } from "./ui";

export type Command = { id: string; label: string; hint?: string; group: string; run: () => void; color?: string };


function Overlay({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={label}
        className="panel-in w-full max-w-xl overflow-hidden rounded-lg border border-line-strong bg-card shadow-2xl outline-none"
      >
        {children}
      </div>
    </div>
  );
}

export function Palette({
  commands,
  items,
  onOpenEvent,
  onClose,
}: {
  commands: Command[];
  items: WeekItem[];
  onOpenEvent: (id: number) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  const results = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    const match = (text: string) => words.every((w) => fold(text).includes(w));
    const events: Command[] = items
      .filter(({ event: e }) => !words.length || match(`${e.title} ${e.module.code} ${e.module.name} ${shortDay(e.start)}`))
      .sort((a, b) => a.event.start.localeCompare(b.event.start))
      .slice(0, words.length ? 12 : 6)
      .map(({ event: e }) => ({
        id: `ev${e.id}`,
        group: words.length ? "Activités" : "Prochaines activités",
        label: e.title,
        hint: `${shortDay(e.start)}, ${hm(e.start)}${e.registered ? ", inscrit" : ""}`,
        color: moduleColor(e.module.code),
        run: () => onOpenEvent(e.id),
      }));
    const cmds = commands.filter((c) => !words.length || match(`${c.label} ${c.hint ?? ""} ${c.group}`));
    return [...events, ...cmds];
  }, [q, items, commands, onOpenEvent]);


  // Keep the option chosen with ↑ / ↓ visible in long lists.
  useEffect(() => {
    document.getElementById(`palette-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };

  let lastGroup = "";
  return (
    <Overlay label="Recherche" onClose={onClose}>
      <input
        ref={input}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") run(results[active]);
        }}
        placeholder="Chercher une activité, un module, une page…"
        aria-label="Chercher"
        role="combobox"
        aria-expanded="true"
        aria-autocomplete="list"
        aria-controls="palette-results"
        aria-activedescendant={results[active] ? `palette-opt-${active}` : undefined}
        className="h-12 w-full border-b border-line bg-transparent px-4 text-[15px] text-fg outline-none"
      />
      {/* WAI-ARIA combobox: focus stays in the input, which points at the active option. */}
      <div id="palette-results" role="listbox" aria-label="Résultats" className="max-h-[50vh] overflow-y-auto py-1">
        {results.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-muted">Aucun résultat pour « {q} ».</p>}
        {results.map((c, i) => {
          const header = c.group !== lastGroup ? c.group : null;
          lastGroup = c.group;
          return (
            <div key={c.id} role="presentation">
              {header && (
                <p role="presentation" className="px-4 pt-2.5 pb-1 text-[11px] font-medium text-faint">
                  {header}
                </p>
              )}
              <div
                id={`palette-opt-${i}`}
                role="option"
                tabIndex={-1}
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => run(c)}
                onKeyDown={(e) => e.key === "Enter" && run(c)}
                className={`flex cursor-pointer items-center gap-3 px-4 py-2 text-[13px] ${i === active ? "bg-line-strong/60 text-fg" : "text-muted"}`}
              >
                {c.color && <span className="size-2 shrink-0 rounded-[3px]" style={{ background: c.color }} />}
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
                {c.hint && <span className="shrink-0 text-xs text-faint">{c.hint}</span>}
              </div>
            </div>
          );
        })}
      </div>
      <p className="flex gap-4 border-t border-line px-4 py-2 text-[11px] text-faint">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> choisir
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Entrée</Kbd> ouvrir
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Échap</Kbd> fermer
        </span>
      </p>
    </Overlay>
  );
}

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <Overlay label="Raccourcis clavier" onClose={onClose}>
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-medium text-fg">Raccourcis clavier</h2>
        <Kbd>Échap</Kbd>
      </div>
      <ul className="max-h-[60vh] overflow-y-auto py-1">
        {SHORTCUTS.map((s) => (
          <li key={s.label + s.keys.join()} className="flex items-center justify-between gap-3 px-4 py-1.5 text-[13px]">
            <span className="text-muted">
              {s.label}
              {s.where && <span className="text-faint"> ({s.where})</span>}
            </span>
            <span className="flex gap-1">
              {s.keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Overlay>
  );
}
