import { APPS } from "../apps/registry";
import { logos } from "../assets/logos";

const FEATURES = [
  { icon: "📴", title: "Funciona sin conexión", text: "Instálala como app en el móvil. Apunta sin cobertura y se sincroniza sola al volver." },
  { icon: "👥", title: "Grupos a tu medida", text: "Casa, amigos, viaje… Cada grupo tiene sus propios datos y se comparte con un enlace." },
  { icon: "🎨", title: "Cada grupo, su estilo", text: "Elige emoji y color de acento para reconocer tus grupos de un vistazo." },
  { icon: "🔒", title: "Solo por invitación", text: "Sin anuncios ni desconocidos: únicamente entra quien tú invitas." },
];

const DETAILS: Record<string, string[]> = {
  cestaco: ["Listas compartidas: súper, frutería, tareas…", "Notas con markdown", "Todos ven lo que falta"],
  gastoco: ["Reparte gastos entre quienes quieras", "Saldos claros de quién debe a quién", "Salda con el mínimo de pagos"],
  favorco: ["Registra favores con puntos de −10 a +10", "Ranking de amistad del grupo", "Sorteo justo de la próxima tarea"],
  viajeco: ["Itinerario día a día", "Reservas con códigos y adjuntos", "Ideas, tareas y portada con foto"],
  contadorco: ["Cuenta rondas, vidas o lo que sea", "Un marcador por persona o común", "Todos pueden sumar a la vez"],
};

export default function Landing({ onJoin }: { onJoin: () => void }) {
  return (
    <div className="landing">
      <section className="lp-hero">
        <span className="lp-pill">✨ Para compañeros de piso y amigos</span>
        <h2>Todo lo que compartís, <span>en un solo sitio</span></h2>
        <p>
          ColegasCo reúne en una sola cuenta las pequeñas apps del día a día en grupo: la compra, los gastos,
          los favores, los viajes y los contadores. Sin discusiones, sin hojas de cálculo, sin perder el hilo del chat.
        </p>
        <div className="lp-hero-logos" aria-hidden="true">
          {APPS.map((a, i) => <img key={a.id} src={a.logo} alt="" style={{ animationDelay: `${i * 0.4}s` }} />)}
        </div>
      </section>

      <section className="lp-section">
        <h3 className="lp-h">Cinco apps, una cuenta</h3>
        <div className="lp-apps">
          {APPS.map((a) => (
            <article key={a.id} className="lp-app" style={{ ["--c" as string]: a.color }}>
              <img src={a.logo} alt="" />
              <div>
                <h4>{a.name}</h4>
                <p className="lp-tag">{a.tagline}</p>
                <ul>{(DETAILS[a.id] ?? []).map((d) => <li key={d}>{d}</li>)}</ul>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section">
        <h3 className="lp-h">Pensada para el día a día</h3>
        <div className="lp-features">
          {FEATURES.map((f) => (
            <div key={f.title} className="lp-feature">
              <span className="lp-ico">{f.icon}</span>
              <h4>{f.title}</h4>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="lp-section">
        <h3 className="lp-h">Empezar es muy fácil</h3>
        <ol className="lp-steps">
          <li><b>Consigue una invitación</b><span>Pídesela a alguien que ya use ColegasCo.</span></li>
          <li><b>Crea tu grupo</b><span>O únete al de tus colegas con su enlace.</span></li>
          <li><b>Usad las apps juntos</b><span>Todo se actualiza para todos, en cualquier dispositivo.</span></li>
        </ol>
      </section>

      <section className="lp-cta">
        <img src={logos.colegasco} alt="" />
        <h3>¿Te han invitado?</h3>
        <p>Crea tu cuenta en un minuto y empieza a compartir.</p>
        <button type="button" onClick={onJoin}>Crear cuenta con invitación</button>
      </section>
    </div>
  );
}
