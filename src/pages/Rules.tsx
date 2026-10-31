import { useState, type KeyboardEvent } from "react";
import { api } from "../lib/api";
import type { Settings } from "../lib/types";
import { Button, Section } from "../components/ui";

type Props = {
  settings: Settings;
  notify: (text: string) => void;
  onSaved: (s: Settings) => void;
};

const LISTS = [
  { key: "always", title: "Toujours proposer", hint: "Les activités dont le titre contient un de ces mots passent en tête.", placeholder: "Ajouter un mot-clé" },
  { key: "people", title: "Personnes à suivre", hint: "Les activités où apparaît le nom complet de ces personnes sont proposées. Insensible à la casse et aux accents.", placeholder: "Ajouter une personne (nom complet)" },
  { key: "never", title: "Ne jamais proposer", hint: "Masqué quand « Appliquer mes règles » est activé.", placeholder: "Ajouter un mot-clé" },
] as const;

type ListKey = (typeof LISTS)[number]["key"];

function Chips({ words, tone, onRemove }: { words: string[]; tone: "accent" | "red"; onRemove: (w: string) => void }) {
  if (words.length === 0) return <p className="text-sm text-muted">Aucun.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {words.map((w) => (
        <span
          key={w}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${
            tone === "accent" ? "border-accent/50 text-accent" : "border-red/50 text-red"
          }`}
        >
          {w}
          <button type="button" onClick={() => onRemove(w)} className="text-muted hover:text-fg" aria-label={`Retirer ${w}`}>
            ✕
          </button>
        </span>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
      <span className="text-sm text-fg">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-accent" />
    </label>
  );
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 px-4 py-3">
      <span className="text-sm text-fg">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
        className="w-20 rounded-lg border border-line bg-bg px-2 py-1 text-right text-sm text-fg tabular-nums"
      />
    </label>
  );
}

export function Rules({ settings, notify, onSaved }: Props) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [input, setInput] = useState<Partial<Record<ListKey, string>>>({});
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  const patch = (p: Partial<Settings>) => setDraft((d) => ({ ...d, ...p }));

  const add = (key: ListKey) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    const word = (input[key] ?? "").trim().toLowerCase();
    if (word && !draft[key].includes(word)) patch({ [key]: [...draft[key], word] } as Partial<Settings>);
    setInput((i) => ({ ...i, [key]: "" }));
  };

  const remove = (key: ListKey, word: string) =>
    patch({ [key]: draft[key].filter((w) => w !== word) } as Partial<Settings>);

  const save = async () => {
    setSaving(true);
    try {
      await api.saveSettings(draft);
      onSaved(draft);
      notify("Règles enregistrées · rules.md mis à jour");
    } catch (e) {
      notify(`Échec : ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {LISTS.map((list) => (
        <Section key={list.key} title={list.title} hint={list.hint}>
          <div className="space-y-3 px-4 py-3">
            <Chips
              words={draft[list.key]}
              tone={list.key === "never" ? "red" : "accent"}
              onRemove={(w) => remove(list.key, w)}
            />
            <input
              value={input[list.key] ?? ""}
              onChange={(e) => setInput((i) => ({ ...i, [list.key]: e.target.value }))}
              onKeyDown={add(list.key)}
              placeholder={list.placeholder}
              className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-fg outline-none focus:border-accent"
            />
          </div>
        </Section>
      ))}

      <Section title="Horaires et week-end">
        <Toggle label="Pas le week-end" checked={draft.noWeekends} onChange={(v) => patch({ noWeekends: v })} />
        <NumberField label="Pas avant (heure)" value={draft.earliestHour} min={0} max={23} onChange={(v) => patch({ earliestHour: v })} />
        <NumberField label="Pas après (heure, 24 = pas de limite)" value={draft.latestHour} min={1} max={24} onChange={(v) => patch({ latestHour: v })} />
      </Section>

      <Section title="Préférences">
        <NumberField label="Activités optionnelles max. par jour" value={draft.maxOptionalPerDay} min={0} max={10} onChange={(v) => patch({ maxOptionalPerDay: v })} />
        <Toggle label="Éviter les chevauchements" checked={draft.avoidOverlaps} onChange={(v) => patch({ avoidOverlaps: v })} />
        <NumberField label="Alerte si un module ferme dans (jours)" value={draft.alertDays} min={1} max={60} onChange={(v) => patch({ alertDays: v })} />
      </Section>

      <div className="flex justify-end gap-2">
        <Button disabled={!dirty} onClick={() => setDraft(settings)}>
          Annuler
        </Button>
        <Button variant="primary" disabled={!dirty || saving} onClick={save}>
          Enregistrer les règles
        </Button>
      </div>
    </div>
  );
}
