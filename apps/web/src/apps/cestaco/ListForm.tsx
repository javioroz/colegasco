import { useState, type FormEvent } from "react";
import { db, type LocalList } from "../../db";
import { addList, deleteList, renameList } from "./sync";

interface Props {
  /** null = lista nueva; una lista = cambiarle el nombre o eliminarla */
  list: LocalList | null;
  groupId: string;
  /** Tras guardar o eliminar (para sincronizar). */
  onSaved: () => void;
  /** Terminado: recibe el id de la lista si se acaba de crear. */
  onDone: (createdId?: string) => void;
  /** Cierra la lista antes de eliminarla. */
  onDelete?: () => void;
}

/** Crear una lista, o cambiar el nombre o eliminar una existente. */
export default function ListForm({ list, groupId, onSaved, onDone, onDelete }: Props) {
  const [title, setTitle] = useState(list?.title ?? "");

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    if (list) await renameList(list.id, title);
    const created = list ? null : await addList(groupId, title);
    onSaved();
    onDone(created ?? undefined);
  }

  async function remove() {
    if (!list) return;
    const n = await db.items.where("listId").equals(list.id).filter((i) => !i.deleted).count();
    const content = n === 0 ? "" : n === 1 ? " y su item" : ` y sus ${n} items`;
    if (!window.confirm(`¿Eliminar «${list.title}»${content} para todo el grupo?`)) return;
    onDelete?.();
    await deleteList(list.id);
    onSaved();
  }

  return (
    <form onSubmit={save} className="stack">
      <input placeholder="Nombre (p. ej. «Frutería»)" aria-label="Nombre de la lista" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required autoFocus />
      <button>{list ? "Guardar cambios" : "Crear lista"}</button>
      {list && <button type="button" className="danger" onClick={remove}>Eliminar lista</button>}
    </form>
  );
}
