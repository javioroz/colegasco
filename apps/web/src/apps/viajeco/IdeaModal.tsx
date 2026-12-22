import { useState, type FormEvent } from "react";
import ViewEditModal, { Detail } from "../../components/ViewEditModal";
import Modal from "../../components/Modal";
import type { LDoc } from "../../db";
import LocationField, { type Place } from "./LocationField";
import { addDoc, patchDoc, removeDoc } from "./sync";

interface Props {
  target: "new" | LDoc<"idea"> | null;
  groupId: string;
  tripId: string;
  onClose: () => void;
  onChange: () => void;
}

export default function IdeaModal({ target, onClose, ...rest }: Props) {
  if (!target) return null;
  if (target === "new") {
    return <Modal open onClose={onClose} title="Nueva idea"><IdeaForm target={target} onClose={onClose} {...rest} /></Modal>;
  }
  return (
    <ViewEditModal key={target.id} viewTitle={target.data.title} editTitle="Editar idea" onClose={onClose}
      onDelete={async () => { if (await removeIdea(target.id)) { onClose(); rest.onChange(); } }}
      edit={(done) => <IdeaForm target={target} onClose={onClose} onSubmitted={done} {...rest} />}>
      <Detail label="Ubicación">{target.data.location}</Detail>
      <Detail label="Descripción">{target.data.description}</Detail>
      {!target.data.location && !target.data.description && <p className="muted">Sin más detalles.</p>}
    </ViewEditModal>
  );
}

async function removeIdea(id: string) {
  if (!confirm("¿Eliminar esta idea?")) return false;
  await removeDoc(id);
  return true;
}

function IdeaForm({ target, groupId, tripId, onClose, onChange, onSubmitted }: Omit<Props, "target"> & { target: "new" | LDoc<"idea">; onSubmitted?: () => void }) {
  const editing = target === "new" ? null : target;
  const [title, setTitle] = useState(editing?.data.title ?? "");
  const [description, setDescription] = useState(editing?.data.description ?? "");
  const [place, setPlace] = useState<Place>({ location: editing?.data.location ?? "", lat: editing?.data.lat ?? null, lng: editing?.data.lng ?? null });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const data = { title, description, ...place };
    if (editing) await patchDoc(editing.id, data);
    else await addDoc(groupId, "idea", tripId, data);
    (onSubmitted ?? onClose)(); onChange();
  }
  async function remove() {
    if (!editing || !(await removeIdea(editing.id))) return;
    onClose(); onChange();
  }

  return (
    <form onSubmit={submit} className="stack">
      <input placeholder="Título (p. ej. Cena en el mercado)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus />
      <textarea placeholder="Descripción (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
      <LocationField value={place} onChange={setPlace} />
      <button>{editing ? "Guardar cambios" : "Añadir idea"}</button>
      {editing && <button type="button" className="danger" onClick={remove}>Eliminar idea</button>}
    </form>
  );
}
