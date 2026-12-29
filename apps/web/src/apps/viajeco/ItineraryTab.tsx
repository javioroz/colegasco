import {
  closestCorners, DndContext, KeyboardSensor, PointerSensor, useDroppable, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { addDays, MAX_DAY_TITLE, tripDates, type LlmConfigStatus } from "@colegasco/shared";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import { GripIcon, PencilIcon } from "../../components/icons";
import type { LDoc } from "../../db";
import ActivityModal, { type ActivityTarget } from "./ActivityModal";
import { fmtDay } from "./format";
import { activityIcon } from "./icons";
import { byPosition, positionBetween } from "./order";
import { buildExport } from "./share";
import { addDoc, patchDoc } from "./sync";

interface Props {
  groupId: string;
  trip: LDoc<"trip">;
  /** Ideas que aún no están en el itinerario. */
  ideas: LDoc<"idea">[];
  activities: LDoc<"activity">[];
  onChange: () => void;
  /** El + del dock pide crear una actividad. */
  adding: { day: string } | null;
  onAddClose: () => void;
}

const dayId = (d: string) => `day:${d}`;

export default function ItineraryTab({ groupId, trip, ideas, activities, onChange, adding, onAddClose }: Props) {
  const [picked, setTarget] = useState<ActivityTarget | null>(null);
  const target: ActivityTarget | null = adding ?? picked;

  // Cambios de orden/día aplicados al instante hasta que IndexedDB emite el cambio (evita un salto visual al soltar)
  const [overrides, setOverrides] = useState<Map<string, { day: string; position: number }>>(new Map());
  useEffect(() => setOverrides(new Map()), [activities]);
  const acts = useMemo(
    () => activities.map((a) => { const o = overrides.get(a.id); return o ? { ...a, data: { ...a.data, ...o } } : a; }),
    [activities, overrides],
  );

  // Días del viaje + días con actividades que quedaron fuera de las fechas (si se acortó el viaje)
  const days = useMemo(() => {
    const range = tripDates(trip.data.startDate, trip.data.endDate);
    return [...new Set([...range, ...activities.map((a) => a.data.day)])].sort().map((date) => ({ date, outside: !range.includes(date) }));
  }, [trip.data.startDate, trip.data.endDate, activities]);

  // Títulos de día: se aplican al instante (igual que el orden) hasta que llega el cambio de IndexedDB
  const [titleOverrides, setTitleOverrides] = useState<Record<string, string>>({});
  useEffect(() => setTitleOverrides({}), [trip.data.dayTitles]);
  const titles: Record<string, string> = { ...trip.data.dayTitles, ...titleOverrides };

  function saveTitle(date: string, raw: string) {
    const title = raw.trim().slice(0, MAX_DAY_TITLE);
    if (title === (titles[date] ?? "")) return;
    setTitleOverrides((o) => ({ ...o, [date]: title }));
    // Se guardan solo los días que existen en el itinerario: si el viaje cambió de fechas no se acumulan títulos huérfanos
    const shown = new Set(days.map((d) => d.date));
    const next = Object.fromEntries(Object.entries({ ...trip.data.dayTitles, [date]: title }).filter(([d, t]) => t && shown.has(d)));
    void patchDoc(trip.id, { dayTitles: next }).then(onChange);
  }

  const forDay = (d: string) => acts.filter((a) => a.data.day === d).sort(byPosition);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const moving = acts.find((a) => a.id === active.id);
    if (!moving) return;
    const overId = String(over.id);

    let day: string, position: number;
    if (overId.startsWith("day:")) {
      // soltado sobre un día (vacío o en un hueco): al final
      day = overId.slice(4);
      const list = forDay(day).filter((a) => a.id !== moving.id);
      position = positionBetween(list.at(-1)?.data.position);
    } else {
      const overAct = acts.find((a) => a.id === overId);
      if (!overAct) return;
      day = overAct.data.day;
      if (day === moving.data.day) {
        const full = forDay(day);
        const from = full.findIndex((a) => a.id === moving.id), to = full.findIndex((a) => a.id === overAct.id);
        const next = arrayMove(full, from, to);
        position = positionBetween(next[to - 1]?.data.position, next[to + 1]?.data.position);
      } else {
        // de otro día: justo antes de la actividad sobre la que se suelta
        const list = forDay(day);
        const i = list.findIndex((a) => a.id === overAct.id);
        position = positionBetween(list[i - 1]?.data.position, list[i]!.data.position);
      }
    }
    setOverrides((m) => new Map(m).set(moving.id, { day, position }));
    void patchDoc(moving.id, { day, position }).then(onChange);
  }

  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
        {days.map(({ date, outside }, n) => {
          const list = forDay(date);
          return (
            <section key={date} className="day">
              <div className="day-head">
                <h3 className="day-title">
                  <span className="day-chip">{outside ? "Fuera de fechas" : `Día ${n + 1}`}</span> {fmtDay(date)}
                </h3>
                <DayTitle title={titles[date] ?? ""} onSave={(t) => saveTitle(date, t)} />
              </div>
              <DayList date={date} ids={list.map((a) => a.id)}>
                {list.map((a) => <ActivityCard key={a.id} activity={a} onOpen={() => setTarget({ activity: a })} />)}
                {list.length === 0 && <li className="muted day-empty"><small>Sin actividades · arrastra una aquí</small></li>}
              </DayList>
            </section>
          );
        })}
      </DndContext>

      <AiPlanButton groupId={groupId} trip={trip} ideas={ideas} activities={activities} onChange={onChange} />

      <ActivityModal target={target && "activity" in target ? { activity: activities.find((a) => a.id === target.activity.id) ?? target.activity } : target} groupId={groupId} trip={trip} ideas={ideas} activities={activities} onClose={() => { setTarget(null); onAddClose(); }} onChange={onChange} />
    </>
  );
}

function DayList({ date, ids, children }: { date: string; ids: string[]; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: dayId(date) });
  return (
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      <ul ref={setNodeRef} className={`cards day-list ${isOver ? "over" : ""}`}>{children}</ul>
    </SortableContext>
  );
}

function ActivityCard({ activity: a, onOpen }: { activity: LDoc<"activity">; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: a.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={isDragging ? "dragging act-dragging" : ""}>
      <div className="expense-card act-card">
        <button type="button" ref={setActivatorNodeRef} className="drag-handle" aria-label="Arrastrar para mover o reordenar" {...attributes} {...listeners}><GripIcon /></button>
        <button type="button" className="act-open" onClick={onOpen}>
          <span className="act-time">{a.data.time || "—"}</span>
          <span className="exp-main">
            <span className="exp-desc"><span className="act-icon" aria-hidden="true">{activityIcon(a.data.title, a.data.location)}</span> {a.data.title}</span>
            {a.data.location && <span className="exp-detail">📍 {a.data.location}</span>}
            {a.data.description && <span className="exp-detail">{a.data.description}</span>}
          </span>
        </button>
      </div>
    </li>
  );
}

/** Título opcional del día ("Día de vuelo", "Visitar Barcelona"...), editable en el sitio. */
function DayTitle({ title, onSave }: { title: string; onSave: (title: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);

  function start() { setValue(title); setEditing(true); }
  function finish(save: boolean) {
    setEditing(false);
    if (save) onSave(value);
  }

  if (editing) {
    return (
      <input
        className="day-name-input"
        autoFocus
        value={value}
        maxLength={MAX_DAY_TITLE}
        placeholder="Título del día (p. ej. Día de playa)"
        aria-label="Título del día"
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); finish(true); }
          else if (e.key === "Escape") finish(false);
        }}
      />
    );
  }
  return title ? (
    <button type="button" className="day-name" onClick={start} aria-label={`Editar título del día: ${title}`}>
      <span>{title}</span> <PencilIcon />
    </button>
  ) : (
    <button type="button" className="day-name add" onClick={start}>
      <PencilIcon /> Añadir título
    </button>
  );
}

/** "Auto-completar itinerario con IA": el botón solo aparece si el grupo tiene la IA configurada; si no, un aviso de cómo activarla. */
function AiPlanButton({ groupId, trip, ideas, activities, onChange }: {
  groupId: string; trip: LDoc<"trip">; ideas: LDoc<"idea">[]; activities: LDoc<"activity">[]; onChange: () => void;
}) {
  const [llm, setLlm] = useState<LlmConfigStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    api.llmConfig(groupId).then(setLlm).catch(() => setLlm(null)); // sin conexión: el botón no se muestra
  }, [groupId]);
  if (!llm) return null; // cargando o sin conexión
  if (!llm.configured || !llm.available) {
    return (
      <div className="ai-plan muted">
        <small>Auto-completar el itinerario con IA. (desactivado)<br />Para activar esta función configura un LLM en los ajustes del grupo.</small>
      </div>
    );
  }

  const included = llm.ownKey ? null : llm.included ?? null; // IA incluida, con tope mensual
  const spent = !!included && included.plans.used >= included.plans.limit;

  async function run() {
    setBusy(true); setMsg(null);
    try {
      const plan = await api.planTrip(groupId, buildExport(trip, ideas, activities));
      // Cada actividad nueva va al final de su día (después de las que ya había), en el orden que propone la IA
      const last = new Map<string, number | undefined>();
      for (const a of activities) last.set(a.data.day, Math.max(last.get(a.data.day) ?? -Infinity, a.data.position ?? 0));
      for (const { dayIndex, ...a } of plan.activities) {
        const day = addDays(trip.data.startDate, dayIndex);
        const position = positionBetween(last.get(day));
        last.set(day, position);
        await addDoc(groupId, "activity", trip.id, { ...a, day, position, ideaId: null });
      }
      for (const i of plan.ideas) await addDoc(groupId, "idea", trip.id, i);
      // Títulos solo para los días que no tenían (los que haya escrito alguien mientras tanto se respetan)
      const newTitles = plan.dayTitles.map((d) => [addDays(trip.data.startDate, d.dayIndex), d.title] as const).filter(([day]) => !trip.data.dayTitles?.[day]);
      if (newTitles.length) await patchDoc(trip.id, { dayTitles: { ...trip.data.dayTitles, ...Object.fromEntries(newTitles) } });
      onChange();
      setMsg({ error: false, text: plan.activities.length || plan.ideas.length || plan.dayTitles.length
        ? `Añadidas ${plan.activities.length} actividades, ${plan.ideas.length} ideas y ${plan.dayTitles.length} títulos de día.` : "La IA no ha propuesto nada nuevo para este viaje." });
    } catch (e) {
      setMsg({ error: true, text: e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sin conexión: no se puede usar la IA ahora." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ai-plan">
      <button type="button" onClick={() => void run()} disabled={busy || spent}>{busy ? "🤖 Planificando… (puede tardar un minuto)" : "🤖 Auto-completar itinerario con IA"}</button>
      {included && <p className="muted"><small>{spent ? "El grupo ya ha usado toda la IA incluida de este mes." : `Se envía el itinerario del viaje a ${included.provider}.`}</small></p>}
      {msg && <p className={msg.error ? "error" : "muted"} role={msg.error ? "alert" : "status"}><small>{msg.text}</small></p>}
    </div>
  );
}
