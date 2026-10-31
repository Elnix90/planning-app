import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { hm, longDay } from "../lib/format";
import type { ActionResult, EventDetail, EventView } from "../lib/types";
import { Button, Modal, Pill } from "./ui";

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

  if (error) {
    return (
      <Modal title="Activité" onClose={onClose}>
        <p className="text-sm text-red">{error}</p>
      </Modal>
    );
  }
  if (!detail) {
    return (
      <Modal title="Activité" onClose={onClose}>
        <p className="text-sm text-muted">Chargement…</p>
      </Modal>
    );
  }

  const ev = detail.event;
  const status = statusOf(ev);
  const freeSlots = detail.slots.filter((s) => !s.taken);
  const needsSlot = ev.usesSlots && slot === null;

  const check = async (kind: Pending["kind"]) => {
    setBusy(true);
    setError(null);
    try {
      const result =
        kind === "register" ? await api.register(ev.id, slot, true) : await api.unregister(ev.id, true);
      if (!result.ok) setError(result.error ?? "Action impossible");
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
        pending.kind === "register"
          ? await api.register(ev.id, slot, false)
          : await api.unregister(ev.id, false);
      if (!result.ok) {
        setError(result.error ?? "Échec");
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
    <Modal title={ev.title} onClose={onClose}>
      <div className="space-y-5">
        <div className="space-y-1 text-sm text-muted">
          <p>
            {longDay(ev.start)} · {hm(ev.start)}–{hm(ev.end)} · {ev.module.code}
          </p>
          <div className="flex items-center gap-2">
            <Pill tone={status.tone}>{status.label}</Pill>
            {ev.seats.max !== null && (
              <span>
                {ev.seats.registered}/{ev.seats.max} places
              </span>
            )}
          </div>
        </div>

        {detail.description && <p className="text-sm leading-relaxed text-muted">{detail.description}</p>}

        {ev.usesSlots && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-fg">Créneaux</p>
            {freeSlots.length === 0 ? (
              <p className="text-sm text-muted">Aucun créneau libre.</p>
            ) : (
              <select
                value={slot ?? ""}
                onChange={(e) => setSlot(Number(e.target.value))}
                className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-fg"
              >
                {freeSlots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {hm(s.start)}–{hm(s.end)}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {error && <p className="text-sm text-red">{error}</p>}

        {pending ? (
          <div className="space-y-3 rounded-xl border border-line-strong p-4">
            <p className="text-sm text-fg">
              {pending.kind === "register" ? "Confirmer l'inscription à" : "Confirmer la désinscription de"}{" "}
              <span className="font-semibold">{ev.title}</span> ?
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setPending(null)}>Annuler</Button>
              <Button
                variant={pending.kind === "register" ? "primary" : "danger"}
                disabled={busy}
                onClick={confirm}
              >
                {pending.kind === "register" ? "Confirmer" : "Se désinscrire"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted">
              {writes ? "Vérification avant chaque action." : "Lecture seule : relance avec EPIPLAN_ENABLE_WRITES=1."}
            </p>
            {ev.registered ? (
              <Button variant="danger" disabled={busy || !writes} onClick={() => check("unregister")}>
                Se désinscrire
              </Button>
            ) : (
              ev.registrationOpen &&
              !ev.seats.full && (
                <Button variant="primary" disabled={busy || !writes || needsSlot} onClick={() => check("register")}>
                  S'inscrire
                </Button>
              )
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
