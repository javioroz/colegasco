import { BOOKING_TYPES, FILE_MIMES, MAX_ATTACHMENTS, MAX_FILE_BYTES, type Attachment, type BookingType } from "@colegasco/shared";
import { useRef, useState, type FormEvent } from "react";
import { api } from "../../api";
import Modal from "../../components/Modal";
import type { LDoc } from "../../db";
import { AttachmentButton } from "./Attachments";
import { addDoc, patchDoc, removeDoc } from "./sync";

export const TYPE_LABEL: Record<BookingType, string> = { transporte: "Transporte", alojamiento: "Alojamiento", otros: "Otros" };
export const END_LABEL: Record<BookingType, string> = { transporte: "Fecha de llegada", alojamiento: "Fecha de salida", otros: "Fecha final" };

export type BookingTarget = { type: BookingType } | LDoc<"booking">;

interface Props {
  target: BookingTarget | null;
  groupId: string;
  trip: LDoc<"trip">;
  onClose: () => void;
  onChange: () => void;
}

export default function BookingModal({ target, onClose, ...rest }: Props) {
  const editing = target && "kind" in target;
  return (
    <Modal open={target !== null} onClose={onClose} title={editing ? "Editar reserva" : "Nueva reserva"}>
      {target && <BookingForm key={"kind" in target ? target.id : `new:${target.type}`} target={target} onClose={onClose} {...rest} />}
    </Modal>
  );
}

function BookingForm({ target, groupId, trip, onClose, onChange }: Omit<Props, "target"> & { target: BookingTarget }) {
  const editing = "kind" in target ? target : null;
  const startOfTrip = `${trip.data.startDate}T09:00`;
  const [type, setType] = useState<BookingType>(editing?.data.type ?? ("type" in target ? target.type : "otros"));
  const [title, setTitle] = useState(editing?.data.title ?? "");
  const [start, setStart] = useState(editing?.data.start ?? startOfTrip);
  const [end, setEnd] = useState(editing?.data.end ?? startOfTrip);
  const [code, setCode] = useState(editing?.data.code ?? "");
  const [provider, setProvider] = useState(editing?.data.provider ?? "");
  const [description, setDescription] = useState(editing?.data.description ?? "");
  const [attachments, setAttachments] = useState<Attachment[]>(editing?.data.attachments ?? []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        if (attachments.length >= MAX_ATTACHMENTS) { setError(`Máximo ${MAX_ATTACHMENTS} adjuntos`); break; }
        if (!(FILE_MIMES as readonly string[]).includes(f.type)) { setError("Solo se admiten PDF e imágenes"); continue; }
        if (f.size > MAX_FILE_BYTES) { setError("Cada archivo puede pesar como máximo 5 MB"); continue; }
        const att = await api.uploadTripFile(groupId, f);
        setAttachments((a) => [...a, att]);
      }
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Necesitas conexión para adjuntar archivos");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (end < start) return setError(`${END_LABEL[type]} no puede ser anterior a la de inicio`);
    const data = { type, title, start, end, code, provider, description, attachments };
    if (editing) await patchDoc(editing.id, data);
    else await addDoc(groupId, "booking", trip.id, data);
    onClose(); onChange();
  }
  async function remove() {
    if (!editing || !confirm("¿Eliminar esta reserva?")) return;
    await removeDoc(editing.id);
    onClose(); onChange();
  }

  return (
    <form onSubmit={submit} className="stack">
      <label className="field"><span>Tipo</span>
        <select value={type} onChange={(e) => setType(e.target.value as BookingType)}>
          {BOOKING_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </label>
      <input placeholder="Título (p. ej. Vuelo Madrid–Roma)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus />
      <label className="field"><span>Fecha y hora de inicio</span>
        <input type="datetime-local" value={start} required onChange={(e) => { setStart(e.target.value); if (end < e.target.value) setEnd(e.target.value); }} />
      </label>
      <label className="field"><span>{END_LABEL[type]}</span>
        <input type="datetime-local" value={end} min={start} required onChange={(e) => setEnd(e.target.value)} />
      </label>
      <input placeholder="Código de reserva (opcional)" value={code} onChange={(e) => setCode(e.target.value)} maxLength={100} />
      <input placeholder="Proveedor / sitio web (opcional)" value={provider} onChange={(e) => setProvider(e.target.value)} maxLength={200} />
      <textarea placeholder="Descripción (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />

      <div className="field">
        <span>Adjuntos (PDF, imagen o QR · máx. 5 MB)</span>
        <ul className="list">
          {attachments.map((a) => (
            <li key={a.id}>
              <AttachmentButton groupId={groupId} att={a} />
              <button type="button" className="link" aria-label={`Quitar ${a.name}`} onClick={() => setAttachments((x) => x.filter((y) => y.id !== a.id))}>✕</button>
            </li>
          ))}
        </ul>
        <input ref={fileRef} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
        <button type="button" disabled={uploading || attachments.length >= MAX_ATTACHMENTS} onClick={() => fileRef.current?.click()}>
          {uploading ? "Subiendo…" : "Adjuntar archivo"}
        </button>
      </div>

      {error && <p className="error">{error}</p>}
      <button disabled={uploading}>{editing ? "Guardar cambios" : "Añadir reserva"}</button>
      {editing && <button type="button" className="danger" onClick={remove}>Eliminar reserva</button>}
    </form>
  );
}
