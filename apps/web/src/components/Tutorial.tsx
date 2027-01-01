import { useEffect, useState } from "react";
import { logos } from "../assets/logos";
import contadores from "../assets/tutorial/contadores.jpg";
import favores from "../assets/tutorial/favores.jpg";
import gastos from "../assets/tutorial/gastos.jpg";
import grupos from "../assets/tutorial/grupos.jpg";
import notas from "../assets/tutorial/notas.jpg";
import panel from "../assets/tutorial/panel.jpg";
import viaje from "../assets/tutorial/viaje.jpg";
import viajes from "../assets/tutorial/viajes.jpg";
import { onAccent } from "../color";
import Modal from "./Modal";

interface Step { title: string; text: string; img?: string; logo?: string; color: string }

const STEPS: Step[] = [
  { title: "Tus grupos", color: "#0136a3", img: grupos,
    text: "Todo empieza en un grupo: tu piso, tus amigos, un viaje… Pulsa + para crear uno nuevo o para unirte con un código de invitación." },
  { title: "Elige una app", color: "#0136a3", img: panel,
    text: "Dentro de cada grupo encontrarás sus apps. Toca la que necesites; con el botón de abajo cambias de app o de grupo, y el lápiz añade o quita apps." },
  { title: "NotasCo", color: "#2ECC71", img: notas, logo: logos.cestaco,
    text: "Listas compartidas para el súper, la frutería o las tareas: abre una, marca lo que ya está hecho y arrastra para ordenar. Mira en «Notas» los apuntes del grupo." },
  { title: "GastosCo", color: "#F5B041", img: gastos, logo: logos.gastoco,
    text: "Apunta quién pagó qué y entre quiénes se reparte. En «Saldos» ves quién debe a quién y cómo saldarlo con los mínimos pagos." },
  { title: "FavoresCo", color: "#FF6B6B", img: favores, logo: logos.favorco,
    text: "Registra los favores con una puntuación de −10 a +10. El ranking premia a los más colegas y puedes sortear quién hace la próxima tarea." },
  { title: "ViajesCo", color: "#00CEC9", img: viajes, logo: logos.viajeco,
    text: "Planifica escapadas en grupo: itinerario por días, reservas con sus códigos, tareas pendientes e ideas de sitios." },
  { title: "El resumen del viaje", color: "#00CEC9", img: viaje, logo: logos.viajeco,
    text: "Cada viaje tiene su portada con foto y un mapa con todas las actividades del itinerario, numeradas por día. Debajo, las tareas y las ideas del grupo." },
  { title: "ContadoresCo", color: "#8B5CF6", img: contadores, logo: logos.contadorco,
    text: "Cuenta lo que quieras: rondas, vidas de un juego, veces que alguien repite una palabra… Con un número común o uno por persona, y podéis sumar todos a la vez." },
  { title: "¡Trae a tus colegas!", color: "#0136a3", logo: logos.colegasco,
    text: "Invita a quien quieras desde el menú de usuario (arriba a la derecha) → «Invitar a ColegasCo», o comparte el enlace de un grupo desde sus ajustes. Todo funciona también sin conexión y se sincroniza solo." },
];

const key = (userId: string) => `colegasco:tutorial:${userId}`;
export const tutorialSeen = (userId: string) => { try { return localStorage.getItem(key(userId)) === "1"; } catch { return true; } };
export const markTutorialSeen = (userId: string) => { try { localStorage.setItem(key(userId), "1"); } catch { /* sin almacenamiento */ } };

/** Tutorial de bienvenida por pasos, con capturas de cada pantalla. */
export default function Tutorial({ open, onClose, onFinish }: { open: boolean; onClose: () => void; /** Se llama (tras onClose) solo al terminar con «¡Empezar!». */ onFinish?: () => void }) {
  const [i, setI] = useState(0);
  useEffect(() => { if (open) setI(0); }, [open]);
  const s = STEPS[i]!;
  const last = i === STEPS.length - 1;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, STEPS.length - 1));
      if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, 0));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} title="Bienvenido a ColegasCo">
      <div className="tut" style={{ ["--c" as string]: s.color, ["--on" as string]: onAccent(s.color) }}>
        <div className="tut-stage">
          {s.img
            ? <img key={s.img} className="tut-shot" src={s.img} alt={`Captura de ${s.title}`} />
            : <img key={s.logo} className="tut-big-logo" src={s.logo} alt="" />}
        </div>
        <h3 className="tut-title">{s.logo && s.img && <img src={s.logo} alt="" />}{s.title}</h3>
        <p className="tut-text">{s.text}</p>
        <div className="tut-dots" role="tablist" aria-label="Pasos">
          {STEPS.map((st, n) => (
            <button key={st.title} type="button" role="tab" aria-selected={n === i} aria-label={`Paso ${n + 1}`}
              className={n === i ? "on" : ""} onClick={() => setI(n)} />
          ))}
        </div>
        <div className="tut-nav">
          {i > 0 ? <button type="button" className="link" onClick={() => setI(i - 1)}>Atrás</button>
            : <button type="button" className="link" onClick={onClose}>Saltar</button>}
          <button type="button" className="tut-next" onClick={() => { if (!last) return setI(i + 1); onClose(); onFinish?.(); }}>
            {last ? "¡Empezar!" : "Siguiente"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
