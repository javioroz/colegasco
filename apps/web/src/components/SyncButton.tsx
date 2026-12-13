import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SyncIcon } from "./icons";

/** Hueco del header (arriba a la derecha) donde cada app pinta su botón de sincronizar. */
export const SyncSlotCtx = createContext<HTMLElement | null>(null);

export type SyncStatus = "idle" | "syncing" | "offline" | "error";
const LABEL: Record<SyncStatus, string> = { idle: "Sincronizado", syncing: "Sincronizando…", offline: "Sin conexión", error: "Error al sincronizar" };

/** Botón de sincronizar en el header. Muestra "!" si hay cambios pendientes o falla la conexión. */
export default function SyncButton({ status, pending, onClick }: { status: SyncStatus; pending: number; onClick: () => void }): ReactNode {
  const slot = useContext(SyncSlotCtx);
  if (!slot) return null;
  const alert = status !== "syncing" && (pending > 0 || status === "offline" || status === "error");
  const title = `${LABEL[status]}${pending ? ` · ${pending} pendiente(s)` : ""} — pulsa para sincronizar`;
  return createPortal(
    <button className={`icon-btn sync-btn ${status === "syncing" ? "spin" : ""}`} onClick={onClick} disabled={status === "syncing"} aria-label={title} title={title}>
      <SyncIcon />
      {alert && <span className="sync-alert" aria-hidden="true">!</span>}
    </button>,
    slot,
  );
}
