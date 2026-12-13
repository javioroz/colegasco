import { useState, type FormEvent } from "react";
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
  return (
    <Modal open={target !== null} onClose={onClose} title={target === "new" ? "Nueva idea" : "Editar idea"}>
      {target && <IdeaForm key={target === "new" ? "new" : target.id} target={target} onClose={onClose} {...rest} />}
    </Modal>
  );
}

function IdeaForm({ target, groupId, tripId, onClose, onChange }: Omit<Props, "target"> & { target: "new" | LDoc<"idea"> }) {
  const editing = target === "new" ? null : target;
  const [title, setTitle] = useState(editing?.data.title ?? "");
  const [description, setDescription] = useState(editing?.data.description ?? "");
  const [place, setPlace] = useState<Place>({ location: editing?.data.location ?? "", lat: editing?.data.lat ?? null, lng: editing?.data.lng ?? null });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const data = { title, description, ...place };
    if (editing) await patchDoc(editing.id, data);
    else await addDoc(groupId, "idea", tripId, data);
    onClose(); onChange();
  }
  async function remove() {
    if (!editing || !confirm("¿Eliminar esta idea?")) return;
    await removeDoc(editing.id);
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
