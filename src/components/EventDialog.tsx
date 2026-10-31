import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { EXAM_COLOR, moduleColor } from "../lib/colors";
import { hm, longDay } from "../lib/format";
import type { ActionResult, EventDetail, EventView } from "../lib/types";
import { Button, Panel, Pill } from "./ui";

type Props = {
  eventId: number;
  writes: boolean;
  onClose: () => void;
  onChanged: () => void;
  notify: (text: string) => void;
};

type Pending = { kind: "register" | "unregister"; result: ActionResult };

export function statusOf(ev: EventView): { label: string; tone: "ok" | "open" | "closed" | "full" } {
  if (ev.registered) return { label: "Inscrit", tone: "ok" };
  if (!ev.registrationOpen) return { label: "Fermé", tone: "closed" };
  if (ev.seats.full) return { label: "Complet", tone: "full" };
  return { label: "Ouvert", tone: "open" };
}

export function EventDialog({ eventId, writes, onClose, onChanged, notify }: Props) {
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .eventDetail(eventId)
      .then((d) => {
        setDetail(d);
        const free = d.slots.find((s) => !s.taken);
        setSlot(free ? free.id : null);
      })
      .catch((e) => setError(String(e)));
  }, [eventId]);

  if (!detail) {
    return (
      <Panel label="Activité" onClose={onClose}>
        <div className="p-6 text-[13px]">
          {error ? <p className="text-red">{error}</p> : <p className="text-muted">Chargement…</p>}
        </div>
      </Panel>
    );
  }

  const ev = detail.event;
  const status = statusOf(ev);
  const color = ev.isExam ? EXAM_COLOR : moduleColor(ev.module.code);
  const mySlot = detail.slots.find((s) => s.mine);
  const needsSlot = ev.usesSlots && slot === null;
  const fill = ev.seats.max ? Math.min(100, (ev.seats.registered / ev.seats.max) * 100) : 0;

  const check = async (kind: Pending["kind"]) => {
    setBusy(true);
    setError(null);
    try {
      const result =
        kind === "register" ? await api.register(ev.id, slot, true) : await api.unregister(ev.id, true);
      if (!result.ok) setError(result.error ?? "Action impossible.");
      else setPending({ kind, result });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const result =
        pending.kind === "register" ? await api.register(ev.id, slot, false) : await api.unregister(ev.id, false);
      if (!result.ok) {
        setError(result.error ?? "L'action a échoué.");
        setPending(null);
        return;
      }
      notify(pending.kind === "register" ? `Inscrit : ${ev.title}` : `Désinscrit : ${ev.title}`);
      onChanged();
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel label={ev.title} onClose={onClose}>
      <div className="h-1 shrink-0" style={{ background: color }} />
      <div className="flex items-start justify-between gap-3 px-6 pt-5">
        <div className="min-w-0">
          {ev.isExam && <p className="mb-1 text-xs font-medium text-red">Examen</p>}
          <h2 className="text-lg leading-snug font-medium text-fg">{ev.title}</h2>
        </div>
        <Button title="Fermer (Échap)" onClick={onClose}>
          ✕
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
        <dl className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-2.5 text-[13px]">
          <dt className="text-faint">Quand</dt>
          <dd className="text-fg">
            {longDay(ev.start)}, {hm(ev.start)}–{hm(ev.end)}
          </dd>
          <dt className="text-faint">Module</dt>
          <dd className="text-fg">
            <span className="mr-2 inline-block size-2 rounded-[3px]" style={{ background: moduleColor(ev.module.code) }} />
            {ev.module.name}
            <span className="block text-xs text-faint">
              {ev.module.code}
              {detail.moduleRegistered ? ", tu y es inscrit" : ", tu n'y es pas inscrit"}
            </span>
          </dd>
          <dt className="text-faint">Statut</dt>
          <dd>
            <Pill tone={status.tone}>{status.label}</Pill>
          </dd>
          {ev.seats.max !== null && (
            <>
              <dt className="text-faint">Places</dt>
              <dd>
                <span className="text-fg">
                  {ev.seats.registered} sur {ev.seats.max}
                </span>
                <span className="mt-1.5 block h-1 rounded-full bg-line">
                  <span
                    className={`block h-1 rounded-full ${ev.seats.full ? "bg-red" : "bg-blue"}`}
                    style={{ width: `${fill}%` }}
                  />
                </span>
              </dd>
            </>
          )}
        </dl>

        {ev.usesSlots && ev.registered && (
          <p className="text-[13px] text-muted">
            {mySlot ? (
              <>
                Ton créneau : <span className="text-green">{hm(mySlot.start)}–{hm(mySlot.end)}</span>
              </>
            ) : (
              "Ton créneau est visible sur myEpitech."
            )}
          </p>
        )}

        {ev.usesSlots && !ev.registered && ev.registrationOpen && (
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium text-fg">Choisis un créneau</legend>
            {detail.slots.length === 0 ? (
              <p className="text-[13px] text-muted">Aucun créneau publié pour l'instant.</p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {detail.slots.map((s) => (
                  <label
                    key={s.id}
                    className={`flex h-8 cursor-pointer items-center justify-center rounded-md border text-[13px] transition-colors ${
                      s.mine
                        ? "border-green/60 text-green"
                        : s.taken
                          ? "cursor-default border-line text-faint line-through"
                          : slot === s.id
                            ? "border-accent bg-accent/15 text-fg"
                            : "border-line text-muted hover:border-line-strong hover:text-fg"
                    }`}
                  >
                    <input
                      type="radio"
                      name="slot"
                      className="sr-only"
                      disabled={s.taken}
                      checked={slot === s.id}
                      onChange={() => setSlot(s.id)}
                    />
                    {hm(s.start)}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}

        {detail.description && (
          <p className="max-w-prose text-[13px] leading-relaxed whitespace-pre-line text-muted">{detail.description}</p>
        )}
      </div>

      <div className="shrink-0 border-t border-line px-6 py-4">
        {error && <p className="mb-3 text-[13px] text-red">{error}</p>}
        {pending ? (
          <div className="space-y-3">
            <p className="text-[13px] text-fg">
              {pending.kind === "register" ? "Tout est vérifié. Confirmer l'inscription ?" : "Confirmer la désinscription ?"}
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setPending(null)}>Annuler</Button>
              <Button variant={pending.kind === "register" ? "primary" : "danger"} disabled={busy} onClick={confirm}>
                {pending.kind === "register" ? "S'inscrire" : "Se désinscrire"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-faint">
              {writes ? "Chaque action est vérifiée avant d'être envoyée." : "Lecture seule : lance avec EPIPLAN_ENABLE_WRITES=1."}
            </p>
            {ev.registered ? (
              <Button variant="danger" disabled={busy || !writes} onClick={() => check("unregister")}>
                Se désinscrire
              </Button>
            ) : (
              ev.registrationOpen &&
              !ev.seats.full && (
                <Button variant="primary" disabled={busy || !writes || needsSlot} onClick={() => check("register")}>
                  {needsSlot ? "Choisis un créneau" : "Vérifier et s'inscrire"}
                </Button>
              )
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
