import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { applyCounterOps, counterLeaders, SINGLE, type CounterValues } from "@colegasco/shared";
import { ApiError } from "../../api";
import { AddButton, AppSwitcher } from "../../components/Dock";
import { GripIcon, MinusIcon, PencilIcon, PlusIcon, ResetIcon } from "../../components/icons";
import SyncButton, { type SyncStatus } from "../../components/SyncButton";
import { db, type LocalCounter } from "../../db";
import { refreshMembers, useGroupMembers, useMe } from "../../members";
import type { GroupContentProps } from "../registry";
import { positionBetween } from "../viajeco/order";
import CounterModal from "./CounterModal";
import { resetCounter, syncCounters, tapCounter, updateCounter } from "./sync";

/** Con la app abierta se consultan los cambios de los demás cada pocos segundos (p. ej. durante una partida). */
const POLL_MS = 4000;
/** Espera tras la última pulsación antes de enviar, para agrupar las seguidas. */
const TAP_SYNC_MS = 500;

const pos = (c: LocalCounter) => c.position ?? c.createdAt;

/** Número de contadores del grupo, desde datos locales. */
export function ContadorBadge({ groupId }: { groupId: string }) {
  const n = useLiveQuery(() => db.counters.where("groupId").equals(groupId).filter((c) => !c.deleted).count(), [groupId]) ?? 0;
  return <span className={`badge ${n === 0 ? "zero" : ""}`}>{n} {n === 1 ? "contador" : "contadores"}</span>;
}

export default function ContadorContent({ group, onGone }: GroupContentProps) {
  const id = group.id;
  const me = useMe(id) ?? "";
  const { members: unsorted, nameOf } = useGroupMembers(id);
  const members = useMemo(() => [...unsorted].sort((a, b) => a.name.localeCompare(b.name, "es")), [unsorted]);

  const counters = useLiveQuery(
    async () => {
      const [list, ops] = await Promise.all([
        db.counters.where("groupId").equals(id).filter((c) => !c.deleted).toArray(),
        db.counterOps.where("groupId").equals(id).toArray(),
      ]);
      // Lo confirmado por el servidor + lo que aún está pendiente en este dispositivo
      return list.sort((a, b) => pos(a) - pos(b) || a.id.localeCompare(b.id)).map((c) => ({ counter: c, values: applyCounterOps(c, ops) }));
    },
    [id],
  );
  const pending = useLiveQuery(async () =>
    (await db.counters.where("[groupId+dirty]").equals([id, 1]).count()) + (await db.counterOps.where("groupId").equals(id).count()), [id]);

  const [modal, setModal] = useState<"new" | LocalCounter | null>(null);
  const [status, setStatus] = useState<SyncStatus>("idle");

  const run = useCallback(async (work: () => Promise<unknown>) => {
    try {
      await work();
      setStatus("idle");
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 404) return onGone();
        setStatus("error");
      } else setStatus("offline");
    }
  }, [onGone]);
  const sync = useCallback(() => {
    setStatus("syncing");
    return run(() => Promise.all([syncCounters(id), refreshMembers(id)]));
  }, [id, run]);
  /** Sin animar el botón de sincronizar: ocurre continuamente. */
  const quietSync = useCallback(() => run(() => syncCounters(id)), [id, run]);

  // Sincroniza al abrir, al recuperar conexión, al volver a la app y, mientras se ve, cada POLL_MS
  useEffect(() => {
    void sync();
    const poll = () => { if (document.visibilityState === "visible" && navigator.onLine) void quietSync(); };
    const timer = setInterval(poll, POLL_MS);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", poll);
    return () => { clearInterval(timer); window.removeEventListener("online", sync); document.removeEventListener("visibilitychange", poll); };
  }, [sync, quietSync]);

  // Orden optimista al soltar, hasta que IndexedDB emite el cambio (evita un salto visual)
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);
  useEffect(() => setLocalOrder(null), [counters]);
  const ordered = useMemo(() => {
    if (!counters || !localOrder) return counters ?? [];
    const idx = new Map(localOrder.map((x, n) => [x, n]));
    return [...counters].sort((a, b) => (idx.get(a.counter.id) ?? 1e9) - (idx.get(b.counter.id) ?? 1e9));
  }, [counters, localOrder]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = ordered.findIndex((x) => x.counter.id === active.id);
    const to = ordered.findIndex((x) => x.counter.id === over.id);
    if (from < 0 || to < 0) return;
    const next = arrayMove(ordered, from, to);
    const before = next[to - 1]?.counter, after = next[to + 1]?.counter;
    setLocalOrder(next.map((x) => x.counter.id));
    void updateCounter(String(active.id), { position: positionBetween(before && pos(before), after && pos(after)) }).then(quietSync);
  }

  const tapTimer = useRef<number | undefined>(undefined);
  const flush = useRef(() => {});
  flush.current = () => { if (tapTimer.current !== undefined) { clearTimeout(tapTimer.current); tapTimer.current = undefined; void syncCounters(id).catch(() => {}); } };
  useEffect(() => () => flush.current(), []); // al salir de la app no se deja nada sin enviar
  async function tap(counterId: string, member: string, delta: number) {
    await tapCounter(counterId, member, delta);
    clearTimeout(tapTimer.current);
    tapTimer.current = window.setTimeout(() => { tapTimer.current = undefined; void quietSync(); }, TAP_SYNC_MS);
  }

  async function reset(c: LocalCounter) {
    if (!confirm(`¿Reiniciar «${c.title}» a ${c.initial}${c.kind === "members" ? " para todos" : ""}?`)) return;
    await resetCounter(c.id);
    void quietSync();
  }

  return (
    <>
      <SyncButton status={status} pending={pending ?? 0} onClick={sync} />

      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
        <SortableContext items={ordered.map((x) => x.counter.id)} strategy={verticalListSortingStrategy}>
          <ul className="cards">
            {ordered.map(({ counter: c, values }) => (
              <CounterCard key={c.id} counter={c} sortable={ordered.length > 1}
                actions={<>
                  <button className="icon-btn" aria-label={`Reiniciar ${c.title}`} title="Reiniciar" onClick={() => void reset(c)}><ResetIcon /></button>
                  <button className="icon-btn" aria-label={`Editar ${c.title}`} title="Editar" onClick={() => setModal(c)}><PencilIcon /></button>
                </>}>
                {c.kind === "single"
                  ? <Stepper big label={c.title} value={c.initial + (values[SINGLE] ?? 0)} onTap={(d) => void tap(c.id, SINGLE, d)} />
                  : <MemberRows counter={c} values={values} ids={c.members.length ? c.members : members.map((m) => m.id)} me={me} nameOf={nameOf}
                      onTap={(m, d) => void tap(c.id, m, d)} />}
              </CounterCard>
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {counters?.length === 0 && <p className="muted center">Aún no hay contadores. Pulsa + para crear el primero: rondas, vidas, veces que alguien dice «literal»…</p>}

      <div className="dock-spacer" />
      <AppSwitcher solo />
      <AddButton solo label="Añadir contador" onClick={() => setModal("new")} />
      <CounterModal target={modal} groupId={id} me={me} members={members} nameOf={nameOf} onClose={() => setModal(null)} onSaved={() => void quietSync()} />
    </>
  );
}

/** Tarjeta de un contador; se reordena arrastrando el asa. */
function CounterCard({ counter: c, sortable, actions, children }: {
  counter: LocalCounter; sortable: boolean; actions: ReactNode; children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: c.id, disabled: !sortable });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`counter-card${isDragging ? " dragging" : ""}`} data-color={c.color ?? "default"}>
      <div className="counter-head">
        {sortable && <button type="button" ref={setActivatorNodeRef} className="drag-handle" aria-label={`Arrastrar para reordenar ${c.title}`} {...attributes} {...listeners}><GripIcon /></button>}
        <h2>{c.title}</h2>
        {actions}
      </div>
      {children}
    </li>
  );
}

function MemberRows({ counter, values, ids, me, nameOf, onTap }: {
  counter: LocalCounter; values: CounterValues; ids: string[]; me: string; nameOf: (id: string) => string; onTap: (member: string, delta: number) => void;
}) {
  const scores = ids.map((id) => ({ id, value: counter.initial + (values[id] ?? 0) }));
  const leaders = counterLeaders(scores);
  return (
    <ul className="counter-rows">
      {scores.map(({ id, value }) => (
        <li key={id}>
          <span className="counter-name">{nameOf(id)}{id === me && " (tú)"}{leaders.has(id) && <span role="img" aria-label="en cabeza"> 👑</span>}</span>
          <Stepper label={`${counter.title}, ${nameOf(id)}`} value={value} onTap={(d) => onTap(id, d)} />
        </li>
      ))}
    </ul>
  );
}

function Stepper({ label, value, big, onTap }: { label: string; value: number; big?: boolean; onTap: (delta: number) => void }) {
  return (
    <div className={`counter-stepper${big ? " big" : ""}`} role="group" aria-label={label}>
      <button aria-label={`Restar 1 a ${label}`} onClick={() => onTap(-1)}><MinusIcon /></button>
      <output>{value}</output>
      <button aria-label={`Sumar 1 a ${label}`} onClick={() => onTap(1)}><PlusIcon /></button>
    </div>
  );
}
