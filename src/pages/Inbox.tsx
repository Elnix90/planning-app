import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { hm, shortDay, ymd } from "../lib/format";
import type { Advice, Pick } from "../lib/types";
import { Button, Empty, Section } from "../components/ui";

type Props = {
  writes: boolean;
  version: number;
  notify: (text: string) => void;
  onOpen: (id: number) => void;
  onChanged: () => void;
};

export function Inbox({ writes, version, notify, onOpen, onChanged }: Props) {
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [refused, setRefused] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    api.getRefused().then(setRefused).catch(() => setRefused([]));
  }, []);

  useEffect(() => {
    setError(null);
    api
      .advice(ymd(new Date()))
      .then(setAdvice)
      .catch((e) => setError(String(e)));
  }, [version]);

  const refuse = async (id: number, title: string) => {
    const next = [...refused, id];
    setRefused(next);
    await api.setRefused(next);
    notify(`Masquée : ${title}`);
  };

  const restore = async () => {
    setRefused([]);
    await api.setRefused([]);
  };

  const accept = async (p: Pick) => {
    if (!writes) {
      notify("Lecture seule : relance avec EPIPLAN_ENABLE_WRITES=1 pour t'inscrire.");
      return;
    }
    if (p.ev.usesSlots) {
      onOpen(p.ev.id); // a slot must be chosen
      return;
    }
    setBusy(p.ev.id);
    try {
      const check = await api.register(p.ev.id, null, true);
      if (!check.ok) {
        notify(`Impossible : ${check.error}`);
        return;
      }
      const done = await api.register(p.ev.id, null, false);
      if (!done.ok) {
        notify(`Échec : ${done.error}`);
        return;
      }
      notify(`Inscrit : ${p.ev.title}`);
      onChanged();
    } catch (e) {
      notify(`Échec : ${String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  if (error) return <Empty title="Chargement impossible" text={error} />;
  if (!advice) return <Empty title="Recherche dans tes 4 prochaines semaines…" />;

  const picks = advice.picks.filter((p) => !refused.includes(p.ev.id));
  const skippedTotal = advice.skipped.reduce((n, s) => n + s.count, 0);

  return (
    <div className="space-y-6">
      {picks.length === 0 ? (
        <Empty title="Rien à proposer" text="Aucune activité ne correspond à tes règles sur les 4 prochaines semaines." />
      ) : (
        <Section
          title={`${picks.length} proposition${picks.length > 1 ? "s" : ""}`}
          hint="Accepter t'inscrit directement. Refuser masque l'activité."
        >
          {picks.map((p) => (
            <div key={p.ev.id} className="flex items-center gap-4 px-4 py-3">
              <button type="button" onClick={() => onOpen(p.ev.id)} className="min-w-0 flex-1 text-left">
                <p className="truncate font-medium text-fg">{p.ev.title}</p>
                <p className="truncate text-sm text-muted">
                  {shortDay(p.ev.start)} · {hm(p.ev.start)}–{hm(p.ev.end)} · {p.ev.module.code}
                </p>
                <p className="truncate text-xs text-faint">{p.reasons.join(" · ")}</p>
              </button>
              <Button variant="ghost" title="Refuser" onClick={() => refuse(p.ev.id, p.ev.title)}>
                ✕
              </Button>
              <Button
                variant="primary"
                disabled={busy === p.ev.id}
                onClick={() => accept(p)}
                title={writes ? "Accepter et s'inscrire" : "Lecture seule"}
              >
                {p.ev.usesSlots ? "Choisir" : "Accepter"}
              </Button>
            </div>
          ))}
        </Section>
      )}

      {skippedTotal > 0 && (
        <Section title="Écartées par tes règles" hint={`${skippedTotal} activité(s) sur 4 semaines`}>
          {advice.skipped.map((s) => (
            <div key={s.reason} className="flex justify-between px-4 py-2.5 text-sm">
              <span className="text-muted">{s.reason}</span>
              <span className="tabular-nums text-faint">{s.count}</span>
            </div>
          ))}
        </Section>
      )}

      {refused.length > 0 && (
        <div className="text-center">
          <Button onClick={restore}>Réafficher les {refused.length} activité(s) refusée(s)</Button>
        </div>
      )}
    </div>
  );
}
