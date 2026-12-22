import { TASK_LABELS, tripDates, type TaskLabel } from "@colegasco/shared";
import { useMemo, useState, type FormEvent } from "react";
import { CalendarIcon } from "../../components/icons";
import ViewEditModal, { Detail } from "../../components/ViewEditModal";
import Modal from "../../components/Modal";
import type { LDoc, LocalMember } from "../../db";
import ActivityModal from "./ActivityModal";
import IdeaModal from "./IdeaModal";
import { byPosition } from "./order";
import TripMap from "./TripMap";
import type { Adding } from "./TripDetail";
import { addDoc, patchDoc, removeDoc } from "./sync";

interface Props {
  groupId: string;
  trip: LDoc<"trip">;
  tasks: LDoc<"task">[];
  /** Ideas que aún no están en el itinerario. */
  ideas: LDoc<"idea">[];
  activities: LDoc<"activity">[];
  members: LocalMember[];
  nameOf: (id: string) => string;
  onChange: () => void;
  /** Lo que pide crear el + del dock (tarea o idea). */
  adding: Adding;
  onAddClose: () => void;
}

export default function SummaryTab({ groupId, trip, tasks, ideas, activities, members, nameOf, onChange, adding, onAddClose }: Props) {
  const d = trip.data;
  const { pins, routes } = useMemo(() => {
    const dates = tripDates(d.startDate, d.endDate);
    const located = activities.filter((a) => a.data.lat != null && a.data.lng != null).sort(byPosition);
    const pins = located.map((a) => {
      const n = dates.indexOf(a.data.day);
      return { id: a.id, lat: a.data.lat!, lng: a.data.lng!, day: n >= 0 ? String(n + 1) : "•", title: a.data.title, idea: false };
    });
    // ideas con ubicación (las ya añadidas al itinerario son actividades y salen con su día)
    for (const i of ideas) if (i.data.lat != null && i.data.lng != null) pins.push({ id: i.id, lat: i.data.lat, lng: i.data.lng, day: "i", title: i.data.title, idea: true });
    // una línea por día, uniendo sus actividades en el orden del itinerario
    const byDay = new Map<string, [number, number][]>();
    for (const a of located) byDay.set(a.data.day, [...(byDay.get(a.data.day) ?? []), [a.data.lat!, a.data.lng!]]);
    const routes = [...byDay].map(([, points]) => ({ points }));
    return { pins, routes };
  }, [activities, ideas, d.startDate, d.endDate]);

  return (
    <>
      {pins.length > 0
        ? <TripMap pins={pins} routes={routes} />
        : <p className="map-empty">🗺️ Añade ubicaciones a las actividades o a las ideas para verlas aquí (con el número de su día, o una «i» si son ideas).</p>}
      {d.description && <p className="trip-desc">{d.description}</p>}

      <Tasks groupId={groupId} tripId={trip.id} tasks={tasks} members={members} nameOf={nameOf} onChange={onChange} adding={adding === "task"} onAddClose={onAddClose} />
      <Ideas groupId={groupId} trip={trip} ideas={ideas} activities={activities} onChange={onChange} adding={adding === "idea"} onAddClose={onAddClose} />
    </>
  );
}

// ---------- Tareas ----------
function Tasks({ groupId, tripId, tasks, members, nameOf, onChange, adding, onAddClose }: {
  groupId: string; tripId: string; tasks: LDoc<"task">[]; members: LocalMember[]; nameOf: (id: string) => string; onChange: () => void;
  adding: boolean; onAddClose: () => void;
}) {
  const [editing, setEditing] = useState<LDoc<"task"> | null>(null);

  const sorted = [...tasks].sort((a, b) => Number(a.data.done) - Number(b.data.done) || a.data.position - b.data.position || a.id.localeCompare(b.id));

  const current = editing && (tasks.find((t) => t.id === editing.id) ?? editing);

  const toggle = (t: LDoc<"task">, done: boolean) => { void patchDoc(t.id, { done }).then(onChange); };

  return (
    <section>
      <h3 className="section-title">Tareas</h3>

      <ul className="list">
        {sorted.map((t) => (
          <li key={t.id} className={t.data.done ? "done" : ""}>
            <label>
              <input type="checkbox" checked={t.data.done} onChange={(e) => toggle(t, e.target.checked)} />
              <span className="item-name" onClick={(e) => { e.preventDefault(); setEditing(t); }}>{t.data.title}</span>
            </label>
            {t.data.label && <span className="qty-chip">{t.data.label}</span>}
            {t.data.assignee && <span className="qty-chip who">{nameOf(t.data.assignee)}</span>}
            <button className="link" aria-label={`Eliminar ${t.data.title}`} onClick={() => { void removeDoc(t.id).then(onChange); }}>✕</button>
          </li>
        ))}
        {tasks.length === 0 && <li className="muted">No hay tareas todavía.</li>}
      </ul>

      {current && (
        <ViewEditModal key={current.id} viewTitle={current.data.title} editTitle="Editar tarea" onClose={() => setEditing(null)}
          onDelete={async () => { if (await removeTask(current.id)) { setEditing(null); onChange(); } }}
          edit={(done) => <TaskForm task={current} members={members} nameOf={nameOf} onClose={() => setEditing(null)} onSubmitted={done} onChange={onChange} />}>
          <Detail label="Estado">{current.data.done ? "Hecha ✅" : "Pendiente"}</Detail>
          <Detail label="Responsable">{current.data.assignee ? nameOf(current.data.assignee) : "Sin responsable"}</Detail>
          <Detail label="Etiqueta">{current.data.label}</Detail>
        </ViewEditModal>
      )}
      <Modal open={adding} onClose={onAddClose} title="Nueva tarea">
        <TaskForm groupId={groupId} tripId={tripId} members={members} nameOf={nameOf} onClose={onAddClose} onChange={onChange} />
      </Modal>
    </section>
  );
}

async function removeTask(id: string) {
  if (!confirm("¿Eliminar esta tarea?")) return false;
  await removeDoc(id);
  return true;
}

/** Edita una tarea; sin `task` (pero con groupId y tripId) crea una nueva. */
function TaskForm({ task, groupId, tripId, members, nameOf, onClose, onChange, onSubmitted }: {
  onSubmitted?: () => void;
  task?: LDoc<"task">; groupId?: string; tripId?: string; members: LocalMember[]; nameOf: (id: string) => string; onClose: () => void; onChange: () => void;
}) {
  const [title, setTitle] = useState(task?.data.title ?? "");
  const [assignee, setAssignee] = useState(task?.data.assignee ?? "");
  const [label, setLabel] = useState<string>(task?.data.label ?? "");
  const stale = task?.data.assignee && !members.some((m) => m.id === task.data.assignee); // ex-miembro

  async function save(e: FormEvent) {
    e.preventDefault();
    if (task) await patchDoc(task.id, { title, assignee: assignee || null, label: label || null });
    else if (title.trim()) {
      await addDoc(groupId!, "task", tripId!, {
        title, done: false, assignee: assignee || null, label: (label || null) as TaskLabel | null, position: Date.now(),
      });
    }
    (onSubmitted ?? onClose)(); onChange();
  }
  async function remove() {
    if (!task || !(await removeTask(task.id))) return;
    onClose(); onChange();
  }
  return (
    <form onSubmit={save} className="stack">
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus aria-label="Tarea" />
      <label className="field"><span>Responsable</span>
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Sin responsable</option>
          {stale && <option value={task!.data.assignee!}>{nameOf(task!.data.assignee!)} (ex)</option>}
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      <label className="field"><span>Etiqueta</span>
        <select value={label} onChange={(e) => setLabel(e.target.value)}>
          <option value="">Sin etiqueta</option>
          {TASK_LABELS.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
      </label>
      <button>Guardar</button>
      {task && <button type="button" className="danger" onClick={remove}>Eliminar tarea</button>}
    </form>
  );
}

// ---------- Ideas ----------
function Ideas({ groupId, trip, ideas, activities, onChange, adding, onAddClose }: { groupId: string; trip: LDoc<"trip">; ideas: LDoc<"idea">[]; activities: LDoc<"activity">[]; onChange: () => void; adding: boolean; onAddClose: () => void }) {
  const [picked, setModal] = useState<"new" | LDoc<"idea"> | null>(null);
  const modal = adding ? "new" : picked;
  const [toItinerary, setToItinerary] = useState<LDoc<"idea"> | null>(null);

  return (
    <section>
      <div className="row between">
        <h3 className="section-title" style={{ margin: 0 }}>Ideas</h3>
      </div>
      <ul className="cards">
        {ideas.map((i) => (
          <li key={i.id} className="idea-card">
            <button className="idea-main" onClick={() => setModal(i)}>
              <span className="exp-desc">{i.data.title}</span>
              {i.data.location && <span className="exp-detail">📍 {i.data.location}</span>}
              {i.data.description && <span className="exp-detail">{i.data.description}</span>}
            </button>
            <button className="round-btn" aria-label={`Añadir «${i.data.title}» al itinerario`} title="Añadir al itinerario" onClick={() => setToItinerary(i)}><CalendarIcon /></button>
          </li>
        ))}
        {ideas.length === 0 && <li className="muted">Guarda aquí restaurantes, planes o lugares que os apetezca visitar.</li>}
      </ul>

      <IdeaModal target={modal && modal !== "new" ? ideas.find((i) => i.id === modal.id) ?? modal : modal} groupId={groupId} tripId={trip.id} onClose={() => { setModal(null); onAddClose(); }} onChange={onChange} />
      <ActivityModal
        target={toItinerary ? { idea: toItinerary } : null} groupId={groupId} trip={trip} ideas={ideas} activities={activities}
        onClose={() => setToItinerary(null)} onChange={onChange}
      />
    </section>
  );
}
