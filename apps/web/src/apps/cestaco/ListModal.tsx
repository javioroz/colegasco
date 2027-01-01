import { useState, type FormEvent } from "react";
import Modal from "../../components/Modal";
import { db, type LocalList } from "../../db";
import { addList, deleteList, renameList } from "./sync";

interface Props {
  /** null = cerrado; "new" = lista nueva; una lista = cambiarle el nombre o eliminarla */
  target: "new" | LocalList | null;
  groupId: string;
  onClose: () => void;
  /** Tras guardar o eliminar (para sincronizar). */
  onSaved: () => void;
  onCreated?: (id: string) => void;
  onDeleted?: () => void;
}

export default function ListModal({ target, onClose, ...rest }: Props) {
  return (
    <Modal open={target !== null} onClose={onClose} title={target === "new" ? "Nueva lista" : "Editar lista"}>
      {target && <ListForm target={target} onClose={onClose} {...rest} />}
    </Modal>
  );
}

function ListForm({ target, groupId, onClose, onSaved, onCreated, onDeleted }: Omit<Props, "target"> & { target: "new" | LocalList }) {
  const list = target === "new" ? null : target;
  const [title, setTitle] = useState(list?.title ?? "");

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    if (list) await renameList(list.id, title);
    const created = list ? null : await addList(groupId, title);
    onClose();
    onSaved();
    if (created) onCreated?.(created);
  }

  async function remove() {
    if (!list) return;
    const n = await db.items.where("listId").equals(list.id).filter((i) => !i.deleted).count();
    const content = n === 0 ? "" : n === 1 ? " y su item" : ` y sus ${n} items`;
    if (!window.confirm(`¿Eliminar «${list.title}»${content} para todo el grupo?`)) return;
    await deleteList(list.id);
    onClose();
    onSaved();
    onDeleted?.();
  }

  return (
    <form onSubmit={save} className="stack">
      <input placeholder="Nombre (p. ej. «Frutería»)" aria-label="Nombre de la lista" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required autoFocus />
      <button>{list ? "Guardar cambios" : "Crear lista"}</button>
      {list && <button type="button" className="danger" onClick={remove}>Eliminar lista</button>}
    </form>
  );
}
