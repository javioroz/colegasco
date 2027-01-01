import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiError } from "../../api";
import Modal from "../../components/Modal";
import SyncButton, { type SyncStatus } from "../../components/SyncButton";
import { db, type LocalItem, type LocalList } from "../../db";
import type { GroupContentProps } from "../registry";
import ListDialog, { pos } from "./ListDialog";
import ListForm from "./ListForm";
import { syncGroup } from "./sync";

/** Cuántos items enseña la tarjeta de una lista. */
const PREVIEW = 5;
/** Marca de navegación: la lista se abrió desde las tarjetas, así que cerrarla es volver atrás. */
const FROM_CARDS = { fromCards: true };

/** Listas del grupo, de la más antigua a la más nueva, con lo que les queda pendiente. */
async function loadLists(groupId: string) {
  const [lists, items] = await Promise.all([
    db.lists.where("groupId").equals(groupId).filter((l) => !l.deleted).toArray(),
    db.items.where("groupId").equals(groupId).filter((i) => !i.deleted).toArray(),
  ]);
  return lists.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map((list) => {
    const own = items.filter((i) => i.listId === list.id);
    return { list, total: own.length, todo: own.filter((i) => !i.checked).sort((a, b) => pos(a) - pos(b) || a.id.localeCompare(b.id)) };
  });
}

/** Items pendientes en todas las listas del grupo, desde datos locales. */
export function CestaBadge({ groupId }: { groupId: string }) {
  const n = useLiveQuery(async () => (await loadLists(groupId)).reduce((sum, l) => sum + l.todo.length, 0), [groupId]) ?? 0;
  return <span className={`badge ${n === 0 ? "zero" : ""}`} aria-label={`${n} items pendientes`}>{n}</span>;
}

/** Las listas del grupo en tarjetas; con `subId`, esa lista abierta encima en un diálogo (el botón atrás del móvil la cierra). */
export default function ListsTab({ group, onGone, subId, addOpen, onAddClose }: GroupContentProps & { addOpen: boolean; onAddClose: () => void }) {
  const id = group.id;
  const nav = useNavigate();
  const fromCards = !!(useLocation().state as Partial<typeof FROM_CARDS> | null)?.fromCards;
  const lists = useLiveQuery(() => loadLists(id), [id]);
  const pending = useLiveQuery(async () =>
    (await db.items.where("[groupId+dirty]").equals([id, 1]).count()) + (await db.lists.where("[groupId+dirty]").equals([id, 1]).count()), [id]);
  const [status, setStatus] = useState<SyncStatus>("idle");

  const sync = useCallback(async () => {
    setStatus("syncing");
    try {
      await syncGroup(id);
      setStatus("idle");
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 404) return onGone();
        setStatus("error");
      } else setStatus("offline");
    }
  }, [id, onGone]);

  // Sincroniza al abrir el grupo y al recuperar conexión
  useEffect(() => {
    void sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [sync]);

  const open = subId ? lists?.find((l) => l.list.id === subId)?.list : undefined;
  const close = () => void (fromCards ? nav(-1) : nav(`/g/${id}/cestaco`, { replace: true }));

  return (
    <>
      <SyncButton status={status} pending={pending ?? 0} onClick={sync} />

      <ul className="cards">
        {lists?.map((l) => <li key={l.list.id}><ListCard groupId={id} {...l} /></li>)}
      </ul>
      {lists?.length === 0 && <p className="muted center">Aún no hay listas. Pulsa + para crear la primera: supermercado, frutería, tareas…</p>}

      {open && <ListDialog key={open.id} list={open} sync={sync} onClose={close} />}
      <Modal open={addOpen} onClose={onAddClose} title="Nueva lista">
        <ListForm list={null} groupId={id} onSaved={sync}
          onDone={(listId) => { onAddClose(); if (listId) nav(`/g/${id}/cestaco/${listId}`, { state: FROM_CARDS }); }} />
      </Modal>
    </>
  );
}

function ListCard({ groupId, list, todo, total }: { groupId: string; list: LocalList; todo: LocalItem[]; total: number }) {
  // Si solo sobra uno se enseña, en vez de «y 1 más»
  const shown = todo.length <= PREVIEW + 1 ? todo : todo.slice(0, PREVIEW);
  return (
    <Link className="note-card list-card" to={`/g/${groupId}/cestaco/${list.id}`} state={FROM_CARDS}>
      <div className="list-card-head">
        <h3>{list.title}</h3>
        <span className={`badge ${todo.length === 0 ? "zero" : ""}`} aria-label={`${todo.length} pendientes`}>{todo.length}</span>
      </div>
      {shown.length > 0 && (
        <ul className="list-preview">
          {shown.map((i) => <li key={i.id}><span>{i.name}</span>{i.quantity && <span className="qty-chip">{i.quantity}</span>}</li>)}
        </ul>
      )}
      {shown.length < todo.length && <p className="muted">y {todo.length - shown.length} más</p>}
      {todo.length === 0 && <p className="muted">{total === 0 ? "Vacía" : "Todo hecho ✓"}</p>}
    </Link>
  );
}
