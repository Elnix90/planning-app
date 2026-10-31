import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { moduleColor } from "../lib/colors";
import { longDay } from "../lib/format";
import type { ModuleView, Settings } from "../lib/types";
import { Empty, PageHeader, Pill, Section } from "../components/ui";

const DAY_MS = 86_400_000;

function daysLeft(iso: string) {
  return Math.floor((Date.parse(iso) - Date.now()) / DAY_MS);
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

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

  const header = (
    <PageHeader
      title="Modules"
      sub={
        modules
          ? `Inscrit à ${plural(modules.filter((m) => m.registered).length, "module")} sur ${modules.length}.`
          : undefined
      }
    />
  );

  if (error) return <>{header}<Empty title="Les modules n'ont pas pu être chargés" text={`${error} Réessaie avec Ctrl+R.`} /></>;
  if (!modules) return <>{header}<Empty title="Chargement des modules…" /></>;

  const todo = modules.filter((m) => !m.registered).map((m) => ({ m, left: daysLeft(m.registrationClosesAt) }));
  const urgent = todo
    .filter((x) => x.m.registrationOpen && x.left <= settings.alertDays)
    .sort((a, b) => a.left - b.left);
  const open = todo.filter((x) => x.m.registrationOpen && x.left > settings.alertDays).sort((a, b) => a.left - b.left);
  const closed = todo.filter((x) => !x.m.registrationOpen);
  const mine = modules.filter((m) => m.registered).sort((a, b) => a.unitCode.localeCompare(b.unitCode));

  return (
    <div className="space-y-8">
      {header}

      {urgent.length > 0 && (
        <Section title="Ferment bientôt" hint={`Dans ${plural(settings.alertDays, "jour")} ou moins`}>
          {urgent.map(({ m, left }) => (
            <Row key={m.unitInstanceId} m={m}>
              <span className="text-right text-xs">
                <span className="block font-medium text-red">
                  {left <= 0 ? "Ferme aujourd'hui" : `Ferme dans ${plural(left, "jour")}`}
                </span>
                <span className="text-faint">{longDay(m.registrationClosesAt)}</span>
              </span>
            </Row>
          ))}
        </Section>
      )}

      <Section title="Pas encore inscrit" hint={todo.length ? plural(todo.length, "module") : undefined}>
        {todo.length === 0 && <p className="px-4 py-3 text-[13px] text-muted">Tu es inscrit à tous les modules proposés.</p>}
        {open.map(({ m, left }) => (
          <Row key={m.unitInstanceId} m={m}>
            <span className="text-right text-xs text-muted">
              <span className="block">Jusqu'au {longDay(m.registrationClosesAt).toLowerCase()}</span>
              <span className="text-faint">{plural(left, "jour")}</span>
            </span>
          </Row>
        ))}
        {closed.map(({ m }) => (
          <Row key={m.unitInstanceId} m={m}>
            <Pill tone="closed">Inscriptions fermées</Pill>
          </Row>
        ))}
      </Section>

      <Section title="Mes modules" hint={plural(mine.length, "module")}>
        {mine.length === 0 && <p className="px-4 py-3 text-[13px] text-muted">Aucun module pour l'instant.</p>}
        {mine.map((m) => (
          <Row key={m.unitInstanceId} m={m}>
            <Pill tone="ok">Inscrit</Pill>
          </Row>
        ))}
      </Section>
    </div>
  );
}

function Row({ m, children }: { m: ModuleView; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: moduleColor(m.unitCode) }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-fg">{m.name.replace(/^[A-Z]\d+ - /, "")}</p>
        <p className="truncate text-xs text-faint">{m.unitCode}</p>
      </div>
      {children}
    </div>
  );
}
