import { tripDates } from "@colegasco/shared";
import { useState, type FormEvent } from "react";
import ViewEditModal, { Detail } from "../../components/ViewEditModal";
import Modal from "../../components/Modal";
import type { LDoc } from "../../db";
import { fmtDay } from "./format";
import LocationField, { type Place } from "./LocationField";
import { newActivityPosition } from "./order";
import { addDoc, patchDoc, removeDoc } from "./sync";

/**
 * - `{ day }`: añadir a un día (desde una idea existente o una actividad nueva)
 * - `{ idea }`: añadir una idea concreta al itinerario (eliges día y hora)
 * - `{ activity }`: editar una actividad
 */
export type ActivityTarget = { day: string } | { idea: LDoc<"idea"> } | { activity: LDoc<"activity"> };

interface Props {
  target: ActivityTarget | null;
  groupId: string;
  trip: LDoc<"trip">;
  /** Ideas que aún no están en el itinerario. */
  ideas: LDoc<"idea">[];
  activities: LDoc<"activity">[];
  onClose: () => void;
  onChange: () => void;
}

export default function ActivityModal({ target, onClose, ...rest }: Props) {
  if (!target) return null;
  if ("activity" in target) {
    const a = target.activity;
    return (
      <ViewEditModal key={a.id} viewTitle={a.data.title} editTitle="Editar actividad" onClose={onClose}
        onDelete={async () => { if (await removeActivity(a.id)) { onClose(); rest.onChange(); } }}
        edit={(done) => <ActivityForm target={target} onClose={onClose} onSubmitted={done} {...rest} />}>
        <Detail label="Día">{fmtDay(a.data.day)}</Detail>
        <Detail label="Hora">{a.data.time}</Detail>
        <Detail label="Ubicación">{a.data.location}</Detail>
        <Detail label="Descripción">{a.data.description}</Detail>
      </ViewEditModal>
    );
  }
  return (
    <Modal open onClose={onClose} title="Añadir actividad">
      <ActivityForm key={"idea" in target ? `idea:${target.idea.id}` : `day:${target.day}`} target={target} onClose={onClose} {...rest} />
    </Modal>
  );
}

async function removeActivity(id: string) {
  if (!confirm("¿Eliminar esta actividad?")) return false;
  await removeDoc(id);
  return true;
}

function ActivityForm({ target, groupId, trip, ideas, activities, onClose, onChange, onSubmitted }: Omit<Props, "target"> & { target: ActivityTarget; onSubmitted?: () => void }) {
  const editing = "activity" in target ? target.activity : null;
  const fixedIdea = "idea" in target ? target.idea : null;
  const initialDay = editing?.data.day ?? ("day" in target ? target.day : trip.data.startDate);
  // Días del viaje (+ el día de la actividad si quedó fuera de las fechas)
  const days = [...new Set([...tripDates(trip.data.startDate, trip.data.endDate), initialDay])].sort();

  const [mode, setMode] = useState<"idea" | "new">(editing || fixedIdea || ideas.length === 0 ? "new" : "idea");
  const [day, setDay] = useState(initialDay);
  const [time, setTime] = useState(editing?.data.time ?? "");
  const [ideaId, setIdeaId] = useState(fixedIdea?.id ?? ideas[0]?.id ?? "");
  const [title, setTitle] = useState(editing?.data.title ?? fixedIdea?.data.title ?? "");
  const [description, setDescription] = useState(editing?.data.description ?? fixedIdea?.data.description ?? "");
  const [place, setPlace] = useState<Place>({
    location: editing?.data.location ?? fixedIdea?.data.location ?? "",
    lat: editing?.data.lat ?? fixedIdea?.data.lat ?? null,
    lng: editing?.data.lng ?? fixedIdea?.data.lng ?? null,
  });
  const showDaySelect = !("day" in target) || editing;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const dayList = activities.filter((a) => a.data.day === day && a.id !== editing?.id);
    const position = newActivityPosition(dayList, time);
    if (editing) {
      // si cambia de día va al final del nuevo día; si no, conserva su sitio
      await patchDoc(editing.id, { day, time, title, description, ...place, ...(day !== editing.data.day && { position }) });
    } else if (mode === "idea" || fixedIdea) {
      const idea = fixedIdea ?? ideas.find((i) => i.id === ideaId);
      if (!idea) return;
      await addDoc(groupId, "activity", trip.id, {
        day, time, title: idea.data.title, description: idea.data.description, location: idea.data.location,
        lat: idea.data.lat, lng: idea.data.lng, position, ideaId: idea.id,
      });
    } else {
      await addDoc(groupId, "activity", trip.id, { day, time, title, description, ...place, position, ideaId: null });
    }
    (onSubmitted ?? onClose)(); onChange();
  }
  async function remove() {
    if (!editing || !(await removeActivity(editing.id))) return;
    onClose(); onChange();
  }

  const fromIdea = !editing && (mode === "idea" || fixedIdea);

  return (
    <form onSubmit={submit} className="stack">
      {!editing && !fixedIdea && (
        <div className="tabs" role="tablist">
          <button type="button" role="tab" className={mode === "idea" ? "active" : ""} onClick={() => setMode("idea")} disabled={ideas.length === 0}>Desde una idea</button>
          <button type="button" role="tab" className={mode === "new" ? "active" : ""} onClick={() => setMode("new")}>Nueva actividad</button>
        </div>
      )}

      {showDaySelect && (
        <label className="field"><span>Día</span>
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            {days.map((d) => <option key={d} value={d}>{fmtDay(d)}</option>)}
          </select>
        </label>
      )}

      {fromIdea && !fixedIdea && (
        <label className="field"><span>Idea</span>
          <select value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
            {ideas.map((i) => <option key={i.id} value={i.id}>{i.data.title}</option>)}
          </select>
        </label>
      )}
      {fixedIdea && <p><strong>{fixedIdea.data.title}</strong>{fixedIdea.data.location && <><br /><small className="muted">📍 {fixedIdea.data.location}</small></>}</p>}

      {!fromIdea && (
        <>
          <input placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus />
          <textarea placeholder="Descripción (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
          <LocationField value={place} onChange={setPlace} />
        </>
      )}

      <label className="field"><span>Hora (opcional)</span>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>

      <button>{editing ? "Guardar cambios" : "Añadir al itinerario"}</button>
      {editing && <button type="button" className="danger" onClick={remove}>Eliminar actividad</button>}
    </form>
  );
}
