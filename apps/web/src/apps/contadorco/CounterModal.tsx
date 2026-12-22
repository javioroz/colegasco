import { COUNTER_COLORS, type CounterColor } from "@colegasco/shared";
import { useState, type FormEvent } from "react";
import Modal from "../../components/Modal";
import type { LocalCounter, LocalMember } from "../../db";
import { compareNames } from "../../members";
import { addCounter, updateCounter } from "./sync";

const COLOR_NAMES: Record<CounterColor, string> = {
  default: "Predeterminado", lila: "Lila", indigo: "Índigo", celeste: "Celeste", menta: "Menta",
  lima: "Lima", ambar: "Ámbar", melocoton: "Melocotón", rosa: "Rosa",
};

interface Props {
  /** null = cerrado; "new" = contador nuevo; un contador = edición */
  target: "new" | LocalCounter | null;
  groupId: string;
  me: string;
  members: LocalMember[]; // activos
  nameOf: (id: string) => string;
  onClose: () => void;
  /** Se llama tras guardar o eliminar (para forzar la sincronización). */
  onSaved: () => void;
}

export default function CounterModal({ target, onClose, ...rest }: Props) {
  return (
    <Modal open={target !== null} onClose={onClose} title={target === "new" ? "Nuevo contador" : "Editar contador"}>
      {target && <CounterForm key={target === "new" ? "new" : target.id} target={target} onClose={onClose} {...rest} />}
    </Modal>
  );
}

function CounterForm({ target, groupId, me, members, nameOf, onClose, onSaved }: Omit<Props, "target"> & { target: "new" | LocalCounter }) {
  const editing = target === "new" ? null : target;
  const active = members.map((m) => m.id);
  // Al editar, también quienes ya cuentan aunque hayan dejado el grupo
  const candidates = [...active, ...(editing?.members ?? []).filter((id) => !active.includes(id))]
    .sort((a, b) => compareNames(nameOf(a), nameOf(b)));

  const [title, setTitle] = useState(editing?.title ?? "");
  const [kind, setKind] = useState<LocalCounter["kind"]>(editing?.kind ?? "single");
  const [picked, setPicked] = useState<string[]>(editing?.members.length ? editing.members : active);
  const [initial, setInitial] = useState(String(editing?.initial ?? 0));
  const [color, setColor] = useState<CounterColor>(editing?.color ?? "default");
  const [error, setError] = useState("");

  const toggle = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : candidates.filter((c) => c === id || cur.includes(c))));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Ponle un título");
    const start = Number(initial);
    if (initial.trim() === "" || !Number.isInteger(start) || Math.abs(start) > 1_000_000) return setError("El valor inicial debe ser un número entero");
    if (kind === "members" && picked.length === 0) return setError("Elige al menos a una persona");
    // Todos marcados = "todo el grupo" (lista vacía): quien entre después aparece solo
    const everyone = picked.length === active.length && active.every((id) => picked.includes(id));
    const data = { title: title.trim(), initial: start, color, members: kind === "members" && !everyone ? picked : [] };
    if (editing) await updateCounter(editing.id, data);
    else await addCounter(groupId, { ...data, kind });
    onClose();
    onSaved();
  }

  async function remove() {
    if (!editing || !confirm("¿Eliminar este contador?")) return;
    await updateCounter(editing.id, { deleted: true });
    onClose();
    onSaved();
  }

  return (
    <form onSubmit={submit} className="stack">
      <input placeholder="¿Qué contáis? (p. ej. «Rondas de cerveza»)" aria-label="Título" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required autoFocus />

      {!editing && (
        <div className="tabs" role="group" aria-label="Tipo de contador">
          <button type="button" className={kind === "single" ? "active" : ""} aria-pressed={kind === "single"} onClick={() => setKind("single")}>Simple</button>
          <button type="button" className={kind === "members" ? "active" : ""} aria-pressed={kind === "members"} onClick={() => setKind("members")}>Por persona</button>
        </div>
      )}

      {kind === "members" && (
        <div className="field">
          <span>Personas</span>
          <ul className="check-list">
            {candidates.map((id) => (
              <li key={id}><label>
                <input type="checkbox" checked={picked.includes(id)} onChange={() => toggle(id)} />
                <span>{nameOf(id)}{id === me ? " (tú)" : ""}{active.includes(id) ? "" : " (ex)"}</span>
              </label></li>
            ))}
          </ul>
        </div>
      )}

      <label className="field">
        <span>Valor inicial</span>
        <input type="number" step={1} value={initial} onChange={(e) => setInitial(e.target.value)} required />
        <small className="muted">{editing ? "Al cambiarlo, el número actual se desplaza lo mismo." : "Desde dónde se empieza y a dónde se vuelve al reiniciar (p. ej. 20 vidas)."}</small>
      </label>

      <div className="field">
        <span>Color de la tarjeta</span>
        <div className="color-picker" role="group" aria-label="Color de la tarjeta">
          {COUNTER_COLORS.map((c) => (
            <button key={c} type="button" className={`color-opt${color === c ? " selected" : ""}`} data-color={c}
              aria-label={COLOR_NAMES[c]} title={COLOR_NAMES[c]} aria-pressed={color === c} onClick={() => setColor(c)} />
          ))}
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      <button>{editing ? "Guardar cambios" : "Crear contador"}</button>
      {editing && <button type="button" className="danger" onClick={remove}>Eliminar contador</button>}
    </form>
  );
}
