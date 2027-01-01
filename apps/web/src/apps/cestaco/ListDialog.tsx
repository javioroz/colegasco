import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { CheckIcon, EyeIcon, GripIcon, PencilIcon, PlusIcon } from "../../components/icons";
import Modal from "../../components/Modal";
import { db, type LocalItem, type LocalList } from "../../db";
import ListForm from "./ListForm";
import { addItem, updateItem } from "./sync";

type Editing = { id: string; name: string; quantity: string };
export const pos = (i: LocalItem) => i.position ?? i.updatedAt; // items antiguos sin posición

/** Una fila de la lista. Solo los items sin marcar se pueden reordenar (con el asa). */
type ItemPatch = Parameters<typeof updateItem>[1];

function ItemRow({ item, sortable, editing, setEditing, onSave, onUpdate }: {
  item: LocalItem; sortable: boolean; editing: Editing | null;
  setEditing: Dispatch<SetStateAction<Editing | null>>; onSave: (e: FormEvent) => void;
  onUpdate: (id: string, patch: ItemPatch) => void;
}) {
  const isEditing = editing?.id === item.id;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id, disabled: !sortable || isEditing });
  const style = { transform: CSS.Translate.toString(transform), transition };

  if (isEditing) {
    return (
      <li ref={setNodeRef} style={style}>
        <form onSubmit={onSave} className="row edit-row" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setEditing(null); } /* sin cerrar el diálogo */ }}>
          <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} maxLength={200} autoFocus required aria-label="Nombre" />
          <input className="qty-input" placeholder="Cant." value={editing.quantity} onChange={(e) => setEditing({ ...editing, quantity: e.target.value })}
            maxLength={50} aria-label="Cantidad" />
          <button className="squircle-btn" aria-label="Guardar" title="Guardar"><CheckIcon /></button>
        </form>
      </li>
    );
  }

  return (
    <li ref={setNodeRef} style={style} className={`${item.checked ? "done" : ""} ${isDragging ? "dragging" : ""}`}>
      {sortable
        ? <button type="button" ref={setActivatorNodeRef} className="drag-handle" aria-label="Arrastrar para reordenar" {...attributes} {...listeners}><GripIcon /></button>
        : <span className="handle-spacer" />}
      <label>
        <input type="checkbox" checked={item.checked} onChange={(e) => onUpdate(item.id, { checked: e.target.checked })} />
        <span className="item-name" onClick={(e) => { e.preventDefault(); setEditing({ id: item.id, name: item.name, quantity: item.quantity }); }}>
          {item.name}
        </span>
      </label>
      {item.quantity && <span className="qty-chip">{item.quantity}</span>}
      <button className="link" aria-label="Eliminar" onClick={() => onUpdate(item.id, { deleted: true })}>✕</button>
    </li>
  );
}

/** Una lista abierta en un diálogo (/g/:id/cestaco/:listId): marcar, añadir, editar y ordenar sus items. */
export default function ListDialog({ list, sync, onClose }: { list: LocalList; sync: () => void; onClose: () => void }) {
  const id = list.id;
  const items = useLiveQuery(
    () => db.items.where("listId").equals(id).filter((i) => !i.deleted).toArray()
      .then((a) => a.sort((x, y) => Number(x.checked) - Number(y.checked) || pos(x) - pos(y) || x.id.localeCompare(y.id))),
    [id],
  );
  const [renaming, setRenaming] = useState(false);

  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const justAdded = useRef<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);

  // Orden optimista durante el drop, hasta que IndexedDB emite el cambio (evita un salto visual)
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);
  useEffect(() => setLocalOrder(null), [items]);

  const todo = useMemo(() => {
    const u = items?.filter((i) => !i.checked) ?? [];
    if (!localOrder) return u;
    const idx = new Map(localOrder.map((x, n) => [x, n]));
    return [...u].sort((a, b) => (idx.get(a.id) ?? 1e9) - (idx.get(b.id) ?? 1e9));
  }, [items, localOrder]);
  const done = useMemo(() => items?.filter((i) => i.checked) ?? [], [items]);

  // Lo nuevo va tras lo pendiente: en una lista larga hay que bajar hasta ello para que se vea
  useEffect(() => {
    const n = todo.findIndex((i) => i.id === justAdded.current);
    if (n < 0) return;
    justAdded.current = null;
    listRef.current?.children[n]?.scrollIntoView({ block: "nearest" });
  });

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = todo.findIndex((i) => i.id === active.id);
    const to = todo.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;
    const next = arrayMove(todo, from, to);
    // Posición fraccional entre los nuevos vecinos
    const before = next[to - 1], after = next[to + 1];
    const position = before && after ? (pos(before) + pos(after)) / 2 : before ? pos(before) + 1 : after ? pos(after) - 1 : pos(next[to]!);
    setLocalOrder(next.map((i) => i.id));
    change(String(active.id), { position });
  }

  /** Cambio local (marcar, borrar, reordenar…) y sincronización automática inmediata. */
  const change = useCallback((itemId: string, patch: ItemPatch) => { void updateItem(itemId, patch).then(() => sync()); }, [sync]);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    justAdded.current = await addItem(list, name, quantity);
    setName(""); setQuantity("");
    nameRef.current?.focus(); // para seguir añadiendo
    void sync();
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const original = items?.find((i) => i.id === editing.id);
    const n = editing.name.trim(), q = editing.quantity.trim();
    if (original && n && (n !== original.name || q !== original.quantity)) { await updateItem(editing.id, { name: n, quantity: q }); void sync(); }
    setEditing(null);
  }

  const rowProps = { editing, setEditing, onSave: saveEdit, onUpdate: change };

  return (
    <Modal open onClose={onClose} title={renaming ? "Editar lista" : list.title} actions={
      <button type="button" className="icon-btn" onClick={() => setRenaming((r) => !r)}
        aria-label={renaming ? "Ver lista" : "Editar lista"} title={renaming ? "Ver lista" : "Editar lista"}>
        {renaming ? <EyeIcon /> : <PencilIcon />}
      </button>
    }>
      {renaming ? (
        <ListForm list={list} groupId={list.groupId} onSaved={sync} onDone={() => setRenaming(false)} onDelete={onClose} />
      ) : (
        <div className="list-dialog">
          <form onSubmit={add} className="row">
            <input ref={nameRef} placeholder="Añadir item…" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required aria-label="Nombre" />
            <input className="qty-input" placeholder="Cant." value={quantity} onChange={(e) => setQuantity(e.target.value)}
              maxLength={50} aria-label="Cantidad (opcional)" />
            <button className="squircle-btn" aria-label="Añadir" title="Añadir"><PlusIcon /></button>
          </form>
          <ul className="list" ref={listRef}>
            <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
              <SortableContext items={todo.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                {todo.map((i) => <ItemRow key={i.id} item={i} sortable {...rowProps} />)}
              </SortableContext>
            </DndContext>
            {done.map((i) => <ItemRow key={i.id} item={i} sortable={false} {...rowProps} />)}
            {items?.length === 0 && <li className="muted">La lista está vacía.</li>}
          </ul>
        </div>
      )}
    </Modal>
  );
}
