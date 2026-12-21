import { MAX_TRIP_DAYS, tripDays, type Cover } from "@colegasco/shared";
import { useState, type FormEvent } from "react";
import { api } from "../../api";
import EmojiPicker from "../../components/EmojiPicker";
import Modal from "../../components/Modal";
import type { LDoc } from "../../db";
import { todayISO } from "../../dates";
import { TRIP_EMOJIS } from "./format";
import CoverPicker from "./CoverPicker";
import { autoCover } from "./cover";
import { buildExport, downloadExport, shareExport } from "./share";
import { addDoc, patchDoc, removeTrip } from "./sync";

interface Props {
  /** null = cerrado; "new" = viaje nuevo; un viaje = edición */
  target: "new" | LDoc<"trip"> | null;
  groupId: string;
  /** Contenido exportable (solo al editar): ideas pendientes y actividades. */
  exportable?: { ideas: LDoc<"idea">[]; activities: LDoc<"activity">[] };
  onClose: () => void;
  onSaved: () => void;
  /** Tras eliminar el viaje (para volver a la lista). */
  onDeleted?: () => void;
}

export default function TripModal({ target, onClose, ...rest }: Props) {
  return (
    <Modal open={target !== null} onClose={onClose} title={target === "new" ? "Nuevo viaje" : "Ajustes del viaje"}>
      {target && <TripForm key={target === "new" ? "new" : target.id} target={target} onClose={onClose} {...rest} />}
    </Modal>
  );
}

function TripForm({ target, groupId, exportable, onClose, onSaved, onDeleted }: Omit<Props, "target"> & { target: "new" | LDoc<"trip"> }) {
  const editing = target === "new" ? null : target;
  const [emoji, setEmoji] = useState(editing?.data.emoji ?? "✈️");
  const [name, setName] = useState(editing?.data.name ?? "");
  const [startDate, setStartDate] = useState(editing?.data.startDate ?? todayISO());
  const [endDate, setEndDate] = useState(editing?.data.endDate ?? todayISO());
  const [description, setDescription] = useState(editing?.data.description ?? "");
  const [cover, setCoverState] = useState<Cover | null>(editing?.data.cover ?? null);
  const [pickingCover, setPickingCover] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (endDate < startDate) return setError("La fecha de fin no puede ser anterior a la de inicio");
    if (tripDays(startDate, endDate) > MAX_TRIP_DAYS) return setError(`Un viaje no puede durar más de ${MAX_TRIP_DAYS} días`);
    const data = { emoji, name, startDate, endDate, description, cover };
    if (editing) await patchDoc(editing.id, data);
    else {
      const id = await addDoc(groupId, "trip", null, { ...data, dayTitles: {} });
      // sin portada elegida: se busca una automática con el nombre del viaje (si hay conexión y fotos configuradas)
      if (!cover) void autoCover(groupId, id, name).then((ok) => { if (ok) onSaved(); });
    }
    onClose();
    onSaved();
  }

  async function remove() {
    if (!editing || !confirm("¿Eliminar este viaje con todas sus tareas, ideas, actividades y reservas?")) return;
    await removeTrip(editing.id);
    onClose();
    onSaved();
    onDeleted?.();
  }

  if (pickingCover)
    return (
      <CoverPicker groupId={groupId} initialQuery={name} onBack={() => setPickingCover(false)}
        onPick={(p) => {
          setCoverState({ url: p.url, author: p.author, authorUrl: p.authorUrl });
          void api.trackTripPhoto(groupId, p.downloadLocation).catch(() => {}); // Unsplash exige avisar al usar la foto
          setPickingCover(false);
        }} />
    );

  return (
    <form onSubmit={submit} className="stack">
      <EmojiPicker emojis={TRIP_EMOJIS} value={emoji} onChange={setEmoji} />
      <input placeholder="Nombre del viaje" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus />
      <div className="row" style={{ margin: 0 }}>
        <label className="field grow"><span>Salida</span>
          <input type="date" value={startDate} required onChange={(e) => { setStartDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }} />
        </label>
        <label className="field grow"><span>Vuelta</span>
          <input type="date" value={endDate} min={startDate} required onChange={(e) => setEndDate(e.target.value)} />
        </label>
      </div>
      <div className="field">
        <span>Imagen de portada</span>
        {cover && <img className="cover-preview" src={cover.url} alt="" />}
        <div className="row" style={{ margin: 0 }}>
          <button type="button" onClick={() => setPickingCover(true)} disabled={!name.trim()}>{cover ? "Cambiar imagen" : "Buscar imagen"}</button>
          {cover && <button type="button" className="danger" onClick={() => setCoverState(null)}>Quitar</button>}
        </div>
        {!cover && !editing && <small className="muted" style={{ fontWeight: 400 }}>{name.trim() ? "Si no eliges ninguna, se buscará una automáticamente." : "Escribe primero el nombre del viaje."}</small>}
      </div>
      <textarea placeholder="Descripción (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
      {error && <p className="error">{error}</p>}
      <button>{editing ? "Guardar cambios" : "Crear viaje"}</button>
      {editing && exportable && (
        <div className="field">
          <span>Compartir itinerario</span>
          <p className="muted" style={{ margin: 0, fontWeight: 400 }}><small>
            Exporta las actividades y las ideas (sin tareas ni reservas) a un archivo que otra persona puede importar en su grupo.
          </small></p>
          <div className="row" style={{ margin: 0 }}>
            <button type="button" onClick={async () => {
              const data = buildExport(editing, exportable.ideas, exportable.activities);
              if (!(await shareExport(data))) downloadExport(data);
            }}>{typeof navigator.canShare === "function" ? "Compartir" : "Exportar"}</button>
            {typeof navigator.canShare === "function" && (
              <button type="button" onClick={() => downloadExport(buildExport(editing, exportable.ideas, exportable.activities))}>Descargar</button>
            )}
          </div>
        </div>
      )}
      {editing && <button type="button" className="danger" onClick={remove}>Eliminar viaje</button>}
    </form>
  );
}
