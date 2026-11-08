import { useState, type KeyboardEvent } from "react";
import { api } from "../lib/api";
import { sameName } from "../lib/followed";
import type { Settings } from "../lib/types";
import { Avatar, Button, FieldRow, PageHeader, Section, Switch } from "../components/ui";

type Props = {
  settings: Settings;
  notify: (text: string) => void;
  onSaved: (s: Settings) => void;
};

const LISTS = [
  { key: "always", title: "Toujours proposer", hint: "Les activités dont le titre contient un de ces mots passent en tête.", placeholder: "Mot-clé, puis Entrée" },
  { key: "people", title: "Personnes à suivre", hint: "Les activités ouvertes où ces personnes sont inscrites te sont proposées et ressortent dans Semaine. Écris le prénom et le nom comme sur l'intranet, majuscules et accents sans importance.", placeholder: "Nom complet, puis Entrée" },
  { key: "never", title: "Ne jamais proposer", hint: "Ces activités sont masquées dans Semaine quand « Masquer ce que mes règles excluent » est coché, et jamais proposées.", placeholder: "Mot-clé, puis Entrée" },
] as const;

type ListKey = (typeof LISTS)[number]["key"];

function Chips({ words, tone, onRemove, avatars }: { words: string[]; tone: "accent" | "red"; onRemove: (w: string) => void; avatars?: boolean }) {
  if (words.length === 0) return <p className="text-[13px] text-faint">Aucun pour l'instant.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {words.map((w) => (
        <span
          key={w}
          className={`inline-flex h-7 items-center gap-1.5 rounded-md border pr-1 text-[13px] ${avatars ? "pl-1" : "pl-2.5"} ${
            tone === "accent" ? "border-accent/40 bg-accent/10 text-fg" : "border-red/40 bg-red/10 text-fg"
          }`}
        >
          {avatars && <Avatar name={w} size={20} ring={false} />}
          {w}
          <button type="button" onClick={() => onRemove(w)} className="grid size-5 place-items-center rounded text-faint hover:bg-line hover:text-fg" aria-label={`Retirer ${w}`}>
            ✕
          </button>
        </span>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <FieldRow label={label}>
      <Switch label={label} checked={checked} onChange={onChange} />
    </FieldRow>
  );
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 px-4 py-3">
      <span className="text-[13px] text-fg">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
        className="h-8 w-20 rounded-md border border-line bg-bg px-2 text-right text-[13px] text-fg outline-none focus:border-accent"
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
    const raw = (input[key] ?? "").trim().replace(/\s+/g, " ");
    // Names keep their spelling ("Sovann DUFRESNE"); keywords are stored in lower case.
    const word = key === "people" ? raw : raw.toLowerCase();
    const exists = draft[key].some((w) => (key === "people" ? sameName(w, word) : w === word));
    if (word && !exists) patch({ [key]: [...draft[key], word] } as Partial<Settings>);
    setInput((i) => ({ ...i, [key]: "" }));
  };

  const remove = (key: ListKey, word: string) =>
    patch({ [key]: draft[key].filter((w) => w !== word) } as Partial<Settings>);

  const save = async () => {
    setSaving(true);
    try {
      await api.saveSettings(draft);
      onSaved(draft);
      notify("Règles enregistrées dans rules.md");
    } catch (e) {
      notify(`Échec : ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 pb-16">
      <PageHeader title="Règles" sub="Ce qui t'est proposé et ce qui est masqué. Elles sont enregistrées dans rules.md." />
      {LISTS.map((list) => (
        <Section key={list.key} title={list.title} hint={list.hint}>
          <div className="space-y-3 px-4 py-3">
            <Chips
              words={draft[list.key]}
              tone={list.key === "never" ? "red" : "accent"}
              avatars={list.key === "people"}
              onRemove={(w) => remove(list.key, w)}
            />
            <input
              value={input[list.key] ?? ""}
              onChange={(e) => setInput((i) => ({ ...i, [list.key]: e.target.value }))}
              onKeyDown={add(list.key)}
              placeholder={list.placeholder}
              className="h-8 w-full rounded-md border border-line bg-bg px-3 text-[13px] text-fg outline-none focus:border-accent"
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

      {dirty && (
        <div className="sticky bottom-4 flex items-center justify-between gap-4 rounded-lg border border-line-strong bg-card/95 px-4 py-3 shadow-xl backdrop-blur-md">
          <p className="text-[13px] text-muted">Modifications non enregistrées</p>
          <div className="flex gap-2">
            <Button onClick={() => setDraft(settings)}>Annuler</Button>
            <Button variant="primary" disabled={saving} onClick={save}>
              Enregistrer
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
