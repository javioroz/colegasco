import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { logos } from "../assets/logos";
import { useAuth } from "../auth";
import { clearLocalData } from "../db";

/** /reset/CÓDIGO — elegir una contraseña nueva con el enlace que te pasó el creador de un grupo. */
export default function ResetPage() {
  const { code = "" } = useParams();
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [username, setUsername] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.resetInfo(code).then((r) => setUsername(r.username)).catch(() => setInvalid(true));
  }, [code]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== repeat) return setError("Las contraseñas no coinciden");
    try {
      const res = await api.resetPassword({ code, password });
      await clearLocalData(); // por si había otra cuenta abierta en este dispositivo
      signIn(res);
      nav("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Necesitas conexión");
    }
  }

  return (
    <form onSubmit={submit} className="card">
        <img className="login-logo" src={logos.colegasco} alt="" />
        <h1 className="login-title">Nueva contraseña</h1>
        {invalid ? (
          <>
            <p className="error">Este enlace no es válido o ha caducado. Pide a quien te lo pasó que genere uno nuevo.</p>
            <button type="button" onClick={() => nav("/", { replace: true })}>Ir al inicio</button>
          </>
        ) : (
          <>
            {username && <p className="muted" style={{ margin: 0, textAlign: "center" }}>Cuenta: <strong>{username}</strong></p>}
            <input type="password" placeholder="Contraseña nueva (mín. 8)" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
            <input type="password" placeholder="Repite la contraseña" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" minLength={8} required />
            {error && <p className="error">{error}</p>}
            <button disabled={!username}>Guardar y entrar</button>
          </>
        )}
    </form>
  );
}
