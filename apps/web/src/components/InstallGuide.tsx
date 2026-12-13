import { useEffect, useState, type ReactNode } from "react";
import { logos } from "../assets/logos";
import grupos from "../assets/tutorial/grupos.jpg";
import Modal from "./Modal";

type Os = "android" | "ios";

/** true si la app ya se abrió desde la pantalla de inicio (PWA instalada). */
export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

const guessOs = (): Os | null => {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  if (/Android/.test(ua)) return "android";
  return null;
};

interface Step { title: string; text: string; scene: ReactNode }

const Ring = ({ style }: { style: React.CSSProperties }) => <span className="mk-ring" style={style} />;
const Page = () => <img className="mk-page" src={grupos} alt="" />;
const HomeScreen = ({ dark }: { dark?: boolean }) => (
  <div className={`mk-home${dark ? " dark" : ""}`}>
    <div className="mk-icons">
      <span className="mk-appicon"><img src={logos.colegasco} alt="" /><small>ColegasCo</small><Ring style={{ inset: "-4px -4px 10px", borderRadius: "26%" }} /></span>
      {Array.from({ length: 8 }, (_, i) => <span key={i} className="mk-ghost" />)}
    </div>
  </div>
);

const ANDROID: Step[] = [
  { title: "Abre el menú de Chrome", text: "Entra en ColegasCo con Chrome y toca los tres puntos ⋮ de la esquina superior derecha.",
    scene: (<><div className="mk-top"><span className="mk-url">🔒 colegasco</span><span className="mk-dots">⋮<Ring style={{ inset: "-6px -6px -6px -6px", borderRadius: "50%" }} /></span></div><Page /></>) },
  { title: "Elige «Instalar aplicación»", text: "Si no la ves, busca «Añadir a la pantalla de inicio»: hace lo mismo.",
    scene: (<><div className="mk-top"><span className="mk-url">🔒 colegasco</span><span className="mk-dots">⋮</span></div><Page />
      <ul className="mk-menu"><li>Nueva pestaña</li><li>Favoritos</li><li>Historial</li><li>Descargas</li><li className="hl">Instalar aplicación</li><li>Compartir…</li></ul></>) },
  { title: "Confirma la instalación", text: "Aparecerá un aviso con el nombre y el icono de la app. Pulsa «Instalar».",
    scene: (<><div className="mk-top"><span className="mk-url">🔒 colegasco</span><span className="mk-dots">⋮</span></div><Page /><div className="mk-shade" />
      <div className="mk-dialog"><b>¿Instalar aplicación?</b><div className="mk-app"><img src={logos.colegasco} alt="" /><span>ColegasCo</span></div>
        <div className="mk-btns"><span>Cancelar</span><span className="hl">Instalar</span></div></div></>) },
  { title: "¡Listo! Ábrela desde el inicio", text: "ColegasCo aparece entre tus aplicaciones, se abre a pantalla completa y funciona también sin conexión.",
    scene: <HomeScreen /> },
];

const IOS: Step[] = [
  { title: "Abre ColegasCo en Safari", text: "Tiene que ser Safari (en otros navegadores de iPhone no aparece la opción). Toca el botón Compartir de la barra inferior.",
    scene: (<><div className="mk-top ios"><span className="mk-url">🔒 colegasco</span></div><Page />
      <div className="mk-bottom"><span>‹</span><span>›</span><span className="mk-share"><ShareIcon /><Ring style={{ inset: "-6px", borderRadius: "50%" }} /></span><span>📖</span><span>⧉</span></div></>) },
  { title: "Elige «Añadir a pantalla de inicio»", text: "Desliza hacia arriba la lista de opciones hasta encontrarla.",
    scene: (<><div className="mk-top ios"><span className="mk-url">🔒 colegasco</span></div><Page /><div className="mk-shade" />
      <div className="mk-sheet"><div className="mk-grab" /><div className="mk-app"><img src={logos.colegasco} alt="" /><span>ColegasCo<small>colegasco</small></span></div>
        <ul><li>Copiar<i>⧉</i></li><li>Añadir a favoritos<i>☆</i></li><li className="hl">Añadir a pantalla de inicio<i>＋</i></li><li>Buscar en la página<i>🔍</i></li></ul></div></>) },
  { title: "Pulsa «Añadir»", text: "Puedes cambiar el nombre si quieres. Después toca «Añadir» arriba a la derecha.",
    scene: (<><div className="mk-shade solid" /><div className="mk-sheet full"><div className="mk-sheet-head"><span>Cancelar</span><b>Añadir a inicio</b><span className="hl">Añadir</span></div>
      <div className="mk-app big"><img src={logos.colegasco} alt="" /><span className="mk-field">ColegasCo</span></div>
      <p>Se añadirá un icono a tu pantalla de inicio para que puedas acceder rápidamente.</p></div></>) },
  { title: "¡Listo! Ábrela desde el inicio", text: "ColegasCo aparece como una app más, a pantalla completa y con soporte sin conexión.",
    scene: <HomeScreen dark /> },
];

function ShareIcon() {
  return (<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></svg>);
}

/** Pregunta si se quiere instalar la PWA y enseña, paso a paso, cómo hacerlo en Chrome (Android) o Safari (iOS). */
export default function InstallGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [os, setOs] = useState<Os | null>(null);
  const [i, setI] = useState(0);
  useEffect(() => { if (open) { setOs(null); setI(0); } }, [open]);

  const steps = os === "ios" ? IOS : ANDROID;
  const s = steps[i]!;
  const last = i === steps.length - 1;
  const guess = guessOs();

  return (
    <Modal open={open} onClose={onClose} title="Instalar ColegasCo">
      {!os ? (
        <div className="tut">
          <img className="tut-big-logo" src={logos.colegasco} alt="" />
          <h3 className="tut-title">Ponla en tu pantalla de inicio</h3>
          <p className="tut-text" style={{ minHeight: 0 }}>Instala ColegasCo como una app: se abre a pantalla completa, sin barras del navegador, y funciona sin conexión. ¿En qué móvil quieres instalarla?</p>
          <div className="os-pick">
            <button type="button" onClick={() => setOs("android")}>🤖 Android <small>Chrome{guess === "android" ? " · tu móvil" : ""}</small></button>
            <button type="button" onClick={() => setOs("ios")}>🍎 iPhone / iPad <small>Safari{guess === "ios" ? " · tu móvil" : ""}</small></button>
          </div>
          <button type="button" className="link" onClick={onClose}>Saltar por ahora</button>
        </div>
      ) : (
        <div className="tut" style={{ ["--c" as string]: "#0136a3", ["--on" as string]: "#fff" }}>
          <div className="tut-stage install">
            <div className={`mk-phone ${os}`} key={`${os}${i}`}>{s.scene}</div>
          </div>
          <p className="tut-kicker">{os === "ios" ? "Safari · iPhone" : "Chrome · Android"} — paso {i + 1} de {steps.length}</p>
          <h3 className="tut-title">{s.title}</h3>
          <p className="tut-text">{s.text}</p>
          <div className="tut-dots" aria-hidden="true">{steps.map((st, n) => <span key={st.title} className={n === i ? "on" : ""} />)}</div>
          <div className="tut-nav">
            <button type="button" className="link" onClick={() => (i > 0 ? setI(i - 1) : setOs(null))}>Atrás</button>
            <button type="button" className="tut-next" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? "Terminar" : "Siguiente"}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
