import { addDays, tripExportSchema, type TripExport } from "@colegasco/shared";
import { useState, type FormEvent } from "react";
import Modal from "../../components/Modal";
import { todayISO } from "../../dates";
import { autoCover } from "./cover";
import { addDoc } from "./sync";

const MAX_BYTES = 1_000_000;

/** Importa un itinerario exportado: crea un viaje nuevo (con ideas y actividades) en este grupo. */
export default function ImportModal({ open, groupId, onClose, onImported }: {
  open: boolean; groupId: string; onClose: () => void; onImported: (tripId: string) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Importar viaje">
      {open && <ImportForm groupId={groupId} onImported={onImported} />}
    </Modal>
  );
}

function ImportForm({ groupId, onImported }: { groupId: string; onImported: (tripId: string) => void }) {
  const [data, setData] = useState<TripExport | null>(null);
  const [start, setStart] = useState(todayISO());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onFile(f: File | undefined) {
    setData(null); setError("");
    if (!f) return;
    if (f.size > MAX_BYTES) return setError("El archivo es demasiado grande");
    try {
      const parsed = tripExportSchema.safeParse(JSON.parse(await f.text()));
      if (!parsed.success) return setError("El archivo no es un itinerario de ColegasCo válido");
      setData(parsed.data);
    } catch {
      setError("No se pudo leer el archivo");
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    setBusy(true); setError("");
    try {
      const tripId = await addDoc(groupId, "trip", null, {
        emoji: data.trip.emoji, name: data.trip.name, description: data.trip.description,
        startDate: start, endDate: addDays(start, data.trip.days - 1), cover: null,
        dayTitles: Object.fromEntries(data.dayTitles.filter((d) => d.dayIndex < data.trip.days).map((d) => [addDays(start, d.dayIndex), d.title])),
      });
      void autoCover(groupId, tripId, data.trip.name);
      for (const i of data.ideas) await addDoc(groupId, "idea", tripId, i);
      for (const { dayIndex, ...a } of data.activities) await addDoc(groupId, "activity", tripId, { ...a, day: addDays(start, dayIndex), ideaId: null });
      onImported(tripId);
    } catch {
      setError("No se pudo importar el viaje");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <p className="muted"><small>Elige un archivo <code>.colegasco.json</code> exportado desde otro viaje. Se importan las actividades y las ideas; no las tareas ni las reservas.</small></p>
      <input type="file" accept=".json,application/json" onChange={(e) => void onFile(e.target.files?.[0])} />
      {data && (
        <>
          <p><strong>{data.trip.emoji} {data.trip.name}</strong><br />
            <small className="muted">{data.trip.days} {data.trip.days === 1 ? "día" : "días"} · {data.activities.length} actividades · {data.ideas.length} ideas</small></p>
          <label className="field"><span>Primer día del viaje</span>
            <input type="date" value={start} required onChange={(e) => setStart(e.target.value)} />
          </label>
          <button disabled={busy}>{busy ? "Importando…" : "Importar viaje"}</button>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </form>
  );
}
