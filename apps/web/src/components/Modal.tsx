import { useEffect, type ReactNode } from "react";
import { CloseIcon } from "./icons";

/** Pop-up centrado con fondo oscuro. Se cierra con Escape o tocando fuera. */
export default function Modal({ open, onClose, title, actions, compact, children }: {
  open: boolean; onClose: () => void; title: string; /** Botones extra en la cabecera, junto a cerrar. */ actions?: ReactNode; /** Diálogo pequeño arriba y fondo casi transparente, para ver la pantalla de detrás. */ compact?: boolean; children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className={`modal-root${compact ? " compact" : ""}`}>
      <div className="backdrop shown" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer-head">
          <h2>{title}</h2>
          <span className="modal-actions">{actions}
          <button className="icon-btn" aria-label="Cerrar" onClick={onClose}><CloseIcon /></button></span>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
