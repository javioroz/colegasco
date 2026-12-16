import { useState, type ReactNode } from "react";
import Modal from "./Modal";
import { CoffeeIcon, GithubIcon, BitcoinIcon, PaypalIcon } from "./icons";

const REPO_URL = "https://github.com/javioroz/colegasco";

/** Direcciones de Bitcoin; vacío = no se muestra. Lightning acepta una Lightning Address (usuario@dominio) o una factura LNURL. */
const BITCOIN = { onchain: "bc1qtygqt6j23qme8zp9ldj6t55fjyjgpv9c3gdqlg", lightning: "richelephant2@primal.net" };

/** Rellena `value` para activar cada caja de donación; vacío = "Próximamente". */
const DONATIONS: { id: string; name: string; hint: string; value: string; kind: "link" | "copy"; icon: ReactNode }[] = [
  { id: "bmc", name: "Buy Me a Coffee", hint: "Invítanos a un café", value: "https://www.buymeacoffee.com/piratasLab", kind: "link", icon: <CoffeeIcon /> },
  { id: "paypal", name: "PayPal", hint: "Aporta lo que quieras", value: "https://www.paypal.com/donate/?hosted_button_id=CBZL8E65FPLF4", kind: "link", icon: <PaypalIcon /> },
];

/** Información sobre ColegasCo y el equipo ColegasLab, repositorio y donaciones. */
export default function AboutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState("");
  const [btcOpen, setBtcOpen] = useState(false);
  const btcRows = [
    { id: "btc-ln", label: "Lightning", value: BITCOIN.lightning },
    { id: "btc-chain", label: "On-chain", value: BITCOIN.onchain },
  ].filter((r) => r.value);

  async function copy(id: string, value: string) {
    await navigator.clipboard?.writeText(value);
    setCopied(id);
    setTimeout(() => setCopied(""), 2000);
  }

  return (
    <Modal open={open} onClose={onClose} title="About ColegasCo">
      <p style={{ margin: 0 }}>
        <strong>ColegasCo</strong> es una colección de apps para organizarte con tus colegas: gastos, viajes, compras, notas y favores.
        Está hecha por <strong>ColegasLab</strong>, un pequeño equipo que la desarrolla como proyecto de código abierto.
      </p>

      <a className="about-box" href={REPO_URL} target="_blank" rel="noopener noreferrer">
        <GithubIcon />
        <span><strong>Repositorio en GitHub</strong><small className="muted">Código, issues y contribuciones</small></span>
      </a>

      <h3 style={{ margin: ".5rem 0 0" }}>Apoya el proyecto</h3>
      <p className="muted" style={{ margin: 0 }}><small>ColegasCo es gratis. Si te resulta útil, puedes ayudarnos a mantenerla.</small></p>

      {DONATIONS.map((d) => {
        const body = (
          <>
            {d.icon}
            <span>
              <strong>{d.name}</strong>
              <small className="muted">
                {!d.value ? "Próximamente" : d.kind === "copy" ? <code className="about-addr">{d.value}</code> : d.hint}
              </small>
            </span>
            {d.value && d.kind === "copy" && <span className="about-action">{copied === d.id ? "¡Copiado!" : "Copiar"}</span>}
          </>
        );
        if (!d.value) return <div key={d.id} className="about-box disabled">{body}</div>;
        if (d.kind === "copy") return <button key={d.id} className="about-box" onClick={() => copy(d.id, d.value)}>{body}</button>;
        return <a key={d.id} className="about-box" href={d.value} target="_blank" rel="noopener noreferrer">{body}</a>;
      })}

      {btcRows.length === 0 ? (
        <div className="about-box disabled"><BitcoinIcon /><span><strong>Bitcoin y Lightning</strong><small className="muted">Próximamente</small></span></div>
      ) : (
        <>
          <button className="about-box" aria-expanded={btcOpen} onClick={() => setBtcOpen((o) => !o)}>
            <BitcoinIcon />
            <span><strong>Bitcoin y Lightning</strong><small className="muted">{btcOpen ? "Toca una dirección para copiarla" : "Ver direcciones"}</small></span>
          </button>
          {btcOpen && btcRows.map((r) => (
            <button key={r.id} className="about-box" onClick={() => copy(r.id, r.value)}>
              <span>
                <strong>{r.label}</strong>
                <small className="muted"><code className="about-addr">{r.value}</code></small>
              </span>
              <span className="about-action">{copied === r.id ? "¡Copiado!" : "Copiar"}</span>
            </button>
          ))}
        </>
      )}
    </Modal>
  );
}
