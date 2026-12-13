import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { db, type LocalNote } from "../../db";
import NoteModal from "./NoteModal";
import { renderMarkdown } from "./markdown";

function NoteCard({ note, onOpen }: { note: LocalNote; onOpen: () => void }) {
  // Solo se renderiza el principio: la tarjeta recorta de todos modos
  const html = useMemo(() => renderMarkdown(note.content.slice(0, 1500)), [note.content]);
  return (
    <div className="note-card" role="button" tabIndex={0} onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}>
      <h3>{note.title}</h3>
      {note.content.trim() && <div className="md note-preview" dangerouslySetInnerHTML={{ __html: html }} />}
    </div>
  );
}

export default function NotesTab({ groupId, onSaved, addOpen, onAddClose }: { groupId: string; onSaved: () => void; addOpen: boolean; onAddClose: () => void }) {
  const notes = useLiveQuery(
    () => db.notes.where("groupId").equals(groupId).filter((n) => !n.deleted).toArray()
      .then((a) => a.sort((x, y) => y.updatedAt - x.updatedAt)),
    [groupId],
  );
  const [modal, setModal] = useState<"new" | LocalNote | null>(null);

  return (
    <>
      <ul className="cards notes-grid">
        {notes?.map((n) => <li key={n.id}><NoteCard note={n} onOpen={() => setModal(n)} /></li>)}
      </ul>
      {notes?.length === 0 && <p className="muted center">Aún no hay notas. Pulsa + para crear la primera.</p>}

      <NoteModal target={addOpen ? "new" : modal} groupId={groupId} onClose={() => { setModal(null); onAddClose(); }} onSaved={onSaved} />
    </>
  );
}
