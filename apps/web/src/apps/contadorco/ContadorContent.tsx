import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyCounterOps, counterLeaders, SINGLE, type CounterValues } from "@colegasco/shared";
import { ApiError } from "../../api";
import { AddButton, AppSwitcher } from "../../components/Dock";
import { MinusIcon, PencilIcon, PlusIcon, ResetIcon } from "../../components/icons";
import SyncButton, { type SyncStatus } from "../../components/SyncButton";
import { db, type LocalCounter } from "../../db";
import { refreshMembers, useGroupMembers, useMe } from "../../members";
import type { GroupContentProps } from "../registry";
import CounterModal from "./CounterModal";
import { resetCounter, syncCounters, tapCounter } from "./sync";

/** Con la app abierta se consultan los cambios de los demás cada pocos segundos (p. ej. durante una partida). */
const POLL_MS = 4000;
/** Espera tras la última pulsación antes de enviar, para agrupar las seguidas. */
const TAP_SYNC_MS = 500;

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
      return list.sort((a, b) => a.createdAt - b.createdAt).map((c) => ({ counter: c, values: applyCounterOps(c, ops) }));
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

      <ul className="cards">
        {counters?.map(({ counter: c, values }) => (
          <li key={c.id} className="counter-card">
            <div className="counter-head">
              <h2>{c.title}</h2>
              <button className="icon-btn" aria-label={`Reiniciar ${c.title}`} title="Reiniciar" onClick={() => void reset(c)}><ResetIcon /></button>
              <button className="icon-btn" aria-label={`Editar ${c.title}`} title="Editar" onClick={() => setModal(c)}><PencilIcon /></button>
            </div>
            {c.kind === "single"
              ? <Stepper big label={c.title} value={c.initial + (values[SINGLE] ?? 0)} onTap={(d) => void tap(c.id, SINGLE, d)} />
              : <MemberRows counter={c} values={values} ids={c.members.length ? c.members : members.map((m) => m.id)} me={me} nameOf={nameOf}
                  onTap={(m, d) => void tap(c.id, m, d)} />}
          </li>
        ))}
      </ul>
      {counters?.length === 0 && <p className="muted center">Aún no hay contadores. Pulsa + para crear el primero: rondas, vidas, veces que alguien dice «literal»…</p>}

      <div className="dock-spacer" />
      <AppSwitcher solo />
      <AddButton solo label="Añadir contador" onClick={() => setModal("new")} />
      <CounterModal target={modal} groupId={id} me={me} members={members} nameOf={nameOf} onClose={() => setModal(null)} onSaved={() => void quietSync()} />
    </>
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
