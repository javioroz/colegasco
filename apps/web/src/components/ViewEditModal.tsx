import { useState, type ReactNode } from "react";
import { EyeIcon, PencilIcon } from "./icons";
import Modal from "./Modal";

interface Props {
  /** Cabecera al visualizar (normalmente el título del elemento) y al editar. */
  viewTitle: string;
  editTitle: string;
  onClose: () => void;
  onDelete: () => void;
  /** Contenido de solo lectura. */
  children: ReactNode;
  /** Formulario de edición; `done` vuelve a la visualización. */
  edit: (done: () => void) => ReactNode;
}

/** Como las notas: primero se ve, y con el lápiz se edita. Montar con `key` = id para empezar siempre viendo. */
export default function ViewEditModal({ viewTitle, editTitle, onClose, onDelete, children, edit }: Props) {
  const [editing, setEditing] = useState(false);
  const toggle = (
    <button type="button" className="icon-btn" onClick={() => setEditing((e) => !e)}
      aria-label={editing ? "Ver" : "Editar"} title={editing ? "Visualizar" : "Editar"}>
      {editing ? <EyeIcon /> : <PencilIcon />}
    </button>
  );
  return (
    <Modal open onClose={onClose} title={editing ? editTitle : viewTitle} actions={toggle}>
      {editing ? edit(() => setEditing(false)) : (
        <>
          <div className="detail">{children}</div>
          <div className="note-actions"><button type="button" className="danger" onClick={onDelete}>Eliminar</button></div>
        </>
      )}
    </Modal>
  );
}

/** Dato con su etiqueta; no se pinta si no hay valor. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  if (!children) return null;
  return <div className="field"><span>{label}</span><div className="detail-value">{children}</div></div>;
}
