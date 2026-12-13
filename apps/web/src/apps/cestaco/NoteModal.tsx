import { useMemo, useState, type FormEvent } from "react";
import Modal from "../../components/Modal";
import { EyeIcon, PencilIcon } from "../../components/icons";
import type { LocalNote } from "../../db";
import { renderMarkdown } from "./markdown";
import { addNote, updateNote } from "./notesSync";

interface Props {
  /** null = cerrado; "new" = nota nueva (edición); una nota = visualización */
  target: "new" | LocalNote | null;
  groupId: string;
  onClose: () => void;
  /** Tras guardar o eliminar (para sincronizar). */
  onSaved: () => void;
}

export default function NoteModal({ target, onClose, ...rest }: Props) {
  return target && <NoteDialog key={target === "new" ? "new" : target.id} target={target} onClose={onClose} {...rest} />;
}

function NoteDialog({ target, groupId, onClose, onSaved }: Omit<Props, "target"> & { target: "new" | LocalNote }) {
  const note = target === "new" ? null : target;
  const [title, setTitle] = useState(note?.title ?? "");
  const [content, setContent] = useState(note?.content ?? "");
  const [editing, setEditing] = useState(!note);
  const html = useMemo(() => renderMarkdown(content), [content]);

  const header = note ? (editing ? "Editar nota" : title) : "Nueva nota";
  const toggle = (
    <button type="button" className="icon-btn" onClick={() => setEditing((e) => !e)}
      aria-label={editing ? "Ver nota" : "Editar nota"} title={editing ? "Visualizar" : "Editar"}>
      {editing ? <EyeIcon /> : <PencilIcon />}
    </button>
  );

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    if (note) {
      await updateNote(note.id, { title: title.trim(), content });
      setTitle(title.trim());
      setEditing(false); // vuelve a la visualización
    } else {
      await addNote(groupId, title, content);
      onClose();
    }
    onSaved();
  }

  async function remove() {
    if (!note || !window.confirm("¿Eliminar esta nota?")) return;
    await updateNote(note.id, { deleted: true });
    onSaved();
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={header} actions={toggle}>
      {editing ? (
        <form onSubmit={save} className="note-form">
          <input placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus={!note} aria-label="Título" />
          <textarea placeholder="Contenido (admite Markdown)…" value={content} onChange={(e) => setContent(e.target.value)}
            maxLength={50000} rows={12} aria-label="Contenido" />
          <div className="note-actions">
            {note && <button type="button" className="danger" onClick={remove}>Eliminar</button>}
            <button type="submit">Guardar</button>
          </div>
        </form>
      ) : (
        <>
          {content.trim()
            ? <div className="md" dangerouslySetInnerHTML={{ __html: html }} />
            : <p className="muted">Nota vacía.</p>}
          <div className="note-actions"><button type="button" className="danger" onClick={remove}>Eliminar</button></div>
        </>
      )}
    </Modal>
  );
}
