import type { NotifyKind } from "@colegasco/shared";
import { useEffect, useState } from "react";
import { api, ApiError, isNetworkError } from "../api";
import { disablePush, enablePush, pushStatus, type PushStatus } from "../push";
import InstallGuide from "./InstallGuide";
import Modal from "./Modal";

const KINDS: { id: NotifyKind; label: string }[] = [
  { id: "gastoco", label: "💸 Gastos" },
  { id: "favorco", label: "🤝 Favores" },
  { id: "cestaco", label: "🧺 Lista de la compra" },
];

const HELP: Partial<Record<PushStatus, string>> = {
  denied: "Las notificaciones de ColegasCo están bloqueadas. Permítelas en los ajustes del navegador o del móvil y vuelve aquí.",
  install: "En iPhone y iPad las notificaciones solo funcionan con ColegasCo instalada en la pantalla de inicio (iOS 16.4 o posterior).",
  unsupported: "Este navegador no admite notificaciones.",
};

/** Activar las notificaciones en este dispositivo y elegir de qué avisar. */
export default function NotificationsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [off, setOff] = useState<NotifyKind[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    void pushStatus().then(setStatus);
    api.notificationPrefs().then((p) => setOff(p.off)).catch(() => setError("Necesitas conexión para cambiar las notificaciones"));
  }, [open]);

  async function toggleDevice(on: boolean) {
    setError(""); setBusy(true);
    try {
      if (on) setStatus(await enablePush());
      else { await disablePush(); setStatus("off"); }
    } catch (e) {
      const offline = !navigator.onLine || (e instanceof TypeError && isNetworkError(e));
      setError(offline ? "Necesitas conexión para cambiar las notificaciones"
        : e instanceof ApiError ? e.message
        : `No se han podido activar. ${e instanceof Error ? e.message : ""}`);
      setStatus(await pushStatus());
    } finally { setBusy(false); }
  }

  async function toggleKind(kind: NotifyKind, on: boolean) {
    if (!off) return;
    const next = on ? off.filter((k) => k !== kind) : [...off, kind];
    setError(""); setOff(next); setBusy(true);
    try { await api.saveNotificationPrefs({ off: next }); } catch {
      setOff(off);
      setError("No se ha podido guardar. Comprueba tu conexión e inténtalo de nuevo.");
    } finally { setBusy(false); }
  }

  return (
    <>
      <Modal open={open && !guideOpen} onClose={onClose} title="Notificaciones">
        <p className="muted" style={{ marginTop: 0 }}>Recibe un aviso cuando alguien de tus grupos añada algo, aunque tengas la app cerrada. Los grupos archivados no avisan.</p>
        {status && HELP[status]
          ? <p>{HELP[status]}</p>
          : (
            <label className="switch-row">
              Activar en este dispositivo
              <input type="checkbox" role="switch" checked={status === "on"} disabled={!status || busy} onChange={(e) => void toggleDevice(e.target.checked)} />
            </label>
          )}
        {status === "install" && <button onClick={() => setGuideOpen(true)}>Cómo instalarla</button>}
        {status === "on" && off && (
          <>
            <h3>Avisarme de</h3>
            {KINDS.map((k) => (
              <label key={k.id} className="switch-row">
                {k.label}
                <input type="checkbox" role="switch" checked={!off.includes(k.id)} disabled={busy} onChange={(e) => void toggleKind(k.id, e.target.checked)} />
              </label>
            ))}
            <p className="muted"><small>Esta selección vale para todos tus dispositivos.</small></p>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </Modal>
      <InstallGuide open={guideOpen} onClose={() => setGuideOpen(false)} />
    </>
  );
}
