import { useEffect, useState } from "react";
import { logos } from "../assets/logos";
import { useAuth } from "../auth";
import { enablePush, markPushAsked, pushErrorText, shouldOfferPush } from "../push";
import Modal from "./Modal";

/** Propone activar las notificaciones al entrar. `ready`: no hay otro diálogo abierto (tutorial, instalación…). */
export default function NotificationsPrompt({ ready }: { ready: boolean }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [offer, setOffer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ready || !userId) return;
    let alive = true;
    void shouldOfferPush(userId).then((yes) => { if (alive) setOffer(yes); });
    return () => { alive = false; };
  }, [ready, userId]);

  function dismiss() { if (userId) markPushAsked(userId); setOffer(false); }

  async function enable() {
    setError(""); setBusy(true);
    try {
      if ((await enablePush()) === "on") setOffer(false);
      else dismiss(); // no ha dado permiso al navegador
    } catch (e) { setError(pushErrorText(e)); } finally { setBusy(false); }
  }

  return (
    <Modal open={ready && offer} onClose={dismiss} title="Notificaciones">
      <div className="tut" style={{ ["--c" as string]: "#0136a3", ["--on" as string]: "#fff" }}>
        <img className="tut-big-logo" src={logos.colegasco} alt="" />
        <h3 className="tut-title">Entérate de lo que pasa en tus grupos</h3>
        <p className="tut-text" style={{ minHeight: 0 }}>Te avisamos cuando alguien añada un gasto, un favor o algo a la compra. Puedes elegir qué avisos recibir en el menú de usuario → «Notificaciones».</p>
        {error && <p className="error">{error}</p>}
        <div className="tut-nav">
          <button type="button" className="link" onClick={dismiss}>Ahora no</button>
          <button type="button" className="tut-next" disabled={busy} onClick={() => void enable()}>Activar</button>
        </div>
      </div>
    </Modal>
  );
}
