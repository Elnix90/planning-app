import { useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { shortDay } from "../lib/format";
import type { ModuleView, Settings } from "../lib/types";
import { Empty, Pill, Section } from "../components/ui";

const DAY_MS = 86_400_000;

function daysLeft(iso: string) {
  return Math.floor((Date.parse(iso) - Date.now()) / DAY_MS);
}

type Props = { settings: Settings; version: number };

export function Modules({ settings, version }: Props) {
  const [modules, setModules] = useState<ModuleView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api
      .modules()
      .then(setModules)
      .catch((e) => setError(String(e)));
  }, [version]);

  if (error) return <Empty title="Chargement impossible" text={error} />;
  if (!modules) return <Empty title="Chargement des modules…" />;

  const todo = modules
    .filter((m) => !m.registered)
    .map((m) => ({ m, left: daysLeft(m.registrationClosesAt) }));
  const urgent = todo.filter((x) => x.m.registrationOpen && x.left <= settings.alertDays).sort((a, b) => a.left - b.left);
  const open = todo.filter((x) => x.m.registrationOpen && x.left > settings.alertDays);
  const closed = todo.filter((x) => !x.m.registrationOpen);
  const mine = modules.filter((m) => m.registered);

  return (
    <div className="space-y-6">
      <Section title="À surveiller" hint={`Modules qui ferment dans ${settings.alertDays} jours ou moins.`}>
        {urgent.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">Rien d'urgent.</p>
        ) : (
          urgent.map(({ m, left }) => (
            <Row key={m.unitInstanceId} title={m.name} sub={`${m.unitCode} · ferme dans ${Math.max(left, 0)} j`}>
              <Pill tone="full">Urgent</Pill>
            </Row>
          ))
        )}
      </Section>

      <Section title="Non inscrits">
        {open.map(({ m, left }) => (
          <Row
            key={m.unitInstanceId}
            title={m.name}
            sub={`${m.unitCode} · inscription jusqu'au ${shortDay(m.registrationClosesAt)}`}
          >
            <Pill tone="open">{left} j</Pill>
          </Row>
        ))}
        {closed.map(({ m }) => (
          <Row key={m.unitInstanceId} title={m.name} sub={m.unitCode}>
            <Pill tone="closed">Fermé</Pill>
          </Row>
        ))}
        {todo.length === 0 && <p className="px-4 py-3 text-sm text-muted">Tous les modules sont inscrits.</p>}
      </Section>

      <Section title="Mes modules">
        {mine.map((m) => (
          <Row key={m.unitInstanceId} title={m.name} sub={m.unitCode}>
            <Pill tone="ok">Inscrit</Pill>
          </Row>
        ))}
      </Section>
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-fg">{title}</p>
        <p className="truncate text-sm text-muted">{sub}</p>
      </div>
      {children}
    </div>
  );
}
