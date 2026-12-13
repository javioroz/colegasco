import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import Modal from "./Modal";

/** Cambiar la propia contraseña. Cierra las sesiones de los demás dispositivos. */
export default function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => { if (open) { setCurrent(""); setNext(""); setRepeat(""); setError(""); setDone(false); } }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (next !== repeat) return setError("Las contraseñas nuevas no coinciden");
    try {
      await api.changePassword({ currentPassword: current, newPassword: next });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Necesitas conexión para cambiar la contraseña");
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Cambiar contraseña">
      {done ? (
        <div className="stack">
          <p>Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos.</p>
          <button onClick={onClose}>Cerrar</button>
        </div>
      ) : (
        <form onSubmit={submit} className="stack">
          <input type="password" placeholder="Contraseña actual" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          <input type="password" placeholder="Contraseña nueva (mín. 8)" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required />
          <input type="password" placeholder="Repite la contraseña nueva" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" minLength={8} required />
          {error && <p className="error">{error}</p>}
          <button>Cambiar contraseña</button>
        </form>
      )}
    </Modal>
  );
}
