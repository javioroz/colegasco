import { useEffect, useRef, useState, type FormEvent } from "react";
import { splitCents, splitExpense, splitWeighted, type SplitMode } from "@colegasco/shared";
import EmojiPicker from "../../components/EmojiPicker";
import ViewEditModal, { Detail } from "../../components/ViewEditModal";
import Modal from "../../components/Modal";
import type { LocalExpense, LocalMember } from "../../db";
import { compareNames } from "../../members";
import { eur, parseAmountToCents, todayISO } from "./format";
import { addExpense, updateExpense } from "./sync";

export const CATEGORIES = ["🍺", "🍕", "🛒", "🏠", "🚗", "✈️", "🛠️", "☕", "🎉", "🎟️", "💡", "🧹", "🐾", "💊", "🎁", "💰"];
export const DEFAULT_CATEGORY = "💰";

interface Props {
  /** null = cerrado; "new" = gasto nuevo; un gasto = edición */
  target: "new" | LocalExpense | null;
  groupId: string;
  me: string;
  members: LocalMember[]; // activos
  nameOf: (id: string) => string;
  onClose: () => void;
  /** Se llama tras guardar o eliminar (para forzar la sincronización). */
  onSaved: () => void;
}

export default function ExpenseModal({ target, onClose, ...rest }: Props) {
  if (!target) return null;
  if (target === "new") {
    return <Modal open onClose={onClose} title="Nuevo gasto"><ExpenseForm target={target} onClose={onClose} {...rest} /></Modal>;
  }
  return (
    <ViewEditModal key={target.id} viewTitle={target.description} editTitle="Editar gasto" onClose={onClose}
      onDelete={async () => { if (await removeExpense(target.id)) { onClose(); rest.onSaved(); } }}
      edit={(done) => <ExpenseForm target={target} onClose={onClose} onSubmitted={done} {...rest} />}>
      <ExpenseView expense={target} me={rest.me} nameOf={rest.nameOf} />
    </ViewEditModal>
  );
}

async function removeExpense(id: string) {
  if (!confirm("¿Eliminar este gasto?")) return false;
  await updateExpense(id, { deleted: true });
  return true;
}

const SPLIT_NAMES: Record<SplitMode, string> = { equal: "a partes iguales", shares: "por partes", amounts: "por importes" };

function ExpenseView({ expense: e, me, nameOf }: { expense: LocalExpense; me: string; nameOf: (id: string) => string }) {
  const who = (id: string) => `${nameOf(id)}${id === me ? " (tú)" : ""}`;
  const shares = [...splitExpense(e)].sort((a, b) => compareNames(nameOf(a[0]), nameOf(b[0])));
  return (
    <>
      <p className="detail-amount">{e.category || DEFAULT_CATEGORY} {eur(e.amountCents)}</p>
      <Detail label="Fecha">{new Date(e.date + "T00:00:00").toLocaleDateString("es-ES")}</Detail>
      <Detail label="Pagado por">{who(e.paidBy)}</Detail>
      <Detail label={`Dividido ${SPLIT_NAMES[e.split ?? "equal"]}`}>
        <ul className="detail-shares">{shares.map(([id, cents]) => <li key={id}><span>{who(id)}</span><span>{eur(cents)}</span></li>)}</ul>
      </Detail>
    </>
  );
}

function ExpenseForm({ target, groupId, me, members, nameOf, onClose, onSaved, onSubmitted }: Omit<Props, "target"> & { target: "new" | LocalExpense; onSubmitted?: () => void }) {
  const editing = target === "new" ? null : target;

  // Quién puede aparecer: miembros activos + (al editar) los ya referenciados que ya no están
  const candidates = [...members.map((m) => m.id)];
  if (!candidates.includes(me)) candidates.push(me);
  if (editing) for (const id of [editing.paidBy, ...editing.sharedBy]) if (!candidates.includes(id)) candidates.push(id);
  candidates.sort((a, b) => compareNames(nameOf(a), nameOf(b)));
  const active = new Set(members.map((m) => m.id)).add(me);
  const label = (id: string) => `${nameOf(id)}${id === me ? " (tú)" : ""}${active.has(id) ? "" : " (ex)"}`;

  const [description, setDescription] = useState(editing?.description ?? "");
  const [amountText, setAmountText] = useState(editing ? (editing.amountCents / 100).toFixed(2) : "");
  const [category, setCategory] = useState(editing?.category || DEFAULT_CATEGORY);
  const [showCats, setShowCats] = useState(false);
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [paidBy, setPaidBy] = useState(editing?.paidBy ?? me);
  const [sharedBy, setSharedBy] = useState<Set<string>>(new Set(editing?.sharedBy ?? candidates));
  const [split, setSplit] = useState<SplitMode>(editing?.split ?? "equal");
  // Partes por persona (modo "por partes"; por defecto 1)
  const [parts, setParts] = useState<Record<string, number>>(editing?.split === "shares" ? { ...editing.shares } : {});
  // Importes escritos a mano (modo "por importes"); lo que no se ha tocado se muestra como el reparto igualitario
  const [amountTexts, setAmountTexts] = useState<Record<string, string>>(
    editing?.split === "amounts" ? Object.fromEntries(Object.entries(editing.shares).map(([id, c]) => [id, (c / 100).toFixed(2)])) : {},
  );
  const [error, setError] = useState("");

  const amountCents = parseAmountToCents(amountText);
  const selected = candidates.filter((id) => sharedBy.has(id));
  const allSelected = sharedBy.size === candidates.length;
  const partsOf = (id: string) => parts[id] ?? 1;

  // Al cambiar el importe o las personas, los importes escritos a mano dejan de ser válidos: se recalculan
  const resetAmounts = () => setAmountTexts({});
  const prev = useRef({ amountCents, sharedBy });
  useEffect(() => {
    if (prev.current.amountCents !== amountCents || prev.current.sharedBy !== sharedBy) resetAmounts();
    prev.current = { amountCents, sharedBy };
  }, [amountCents, sharedBy]);

  const toggle = (id: string) =>
    setSharedBy((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSharedBy(allSelected ? new Set() : new Set(candidates));
  const setPart = (id: string, n: number) => setParts((p) => ({ ...p, [id]: Math.min(99, Math.max(1, n)) }));

  // Reparto sugerido según el modo (también es lo que se muestra en "por importes" hasta que se edita)
  const equalShares = amountCents ? splitCents(amountCents, selected) : new Map<string, number>();
  const sharesPreview = amountCents ? splitWeighted(amountCents, new Map(selected.map((id) => [id, partsOf(id)]))) : new Map<string, number>();
  const amountText_ = (id: string) => amountTexts[id] ?? (amountCents ? (equalShares.get(id)! / 100).toFixed(2) : "");
  const amountsCents = (): Record<string, number> | null => {
    const out: Record<string, number> = {};
    for (const id of selected) {
      const t = amountText_(id).trim();
      if (t === "") { out[id] = 0; continue; }
      const c = /^\d+([.,]\d{1,2})?$/.test(t) ? Math.round(parseFloat(t.replace(",", ".")) * 100) : NaN;
      if (Number.isNaN(c)) return null;
      out[id] = c;
    }
    return out;
  };
  const amountsSum = split === "amounts" ? Object.values(amountsCents() ?? {}).reduce((a, b) => a + b, 0) : 0;
  const preview = amountCents && sharedBy.size ? Math.ceil(amountCents / sharedBy.size) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!description.trim()) return setError("Escribe una descripción");
    if (!amountCents) return setError("Importe no válido (ej. 12,50)");
    if (sharedBy.size === 0) return setError("Elige al menos una persona para repartir");
    let shares: Record<string, number> = {};
    if (split === "shares") shares = Object.fromEntries(selected.map((id) => [id, partsOf(id)]));
    if (split === "amounts") {
      const a = amountsCents();
      if (!a) return setError("Algún importe no es válido (ej. 12,50)");
      const sum = Object.values(a).reduce((x, y) => x + y, 0);
      if (sum !== amountCents) {
        alert(`El importe total es: ${(amountCents / 100).toFixed(2)}€ y tus importes divididos suman: ${(sum / 100).toFixed(2)}€`);
        return;
      }
      shares = a;
    }
    const data = {
      description: description.trim(), amountCents, paidBy, category, date,
      sharedBy: selected, split, shares,
    };
    if (editing) await updateExpense(editing.id, data);
    else await addExpense(groupId, data);
    (onSubmitted ?? onClose)();
    onSaved();
  }

  async function remove() {
    if (!editing || !(await removeExpense(editing.id))) return;
    onClose();
    onSaved();
  }

  return (
    <form onSubmit={submit} className="stack">
      <div className="row" style={{ margin: 0 }}>
        <input placeholder="Descripción" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} required autoFocus />
        <button type="button" className="cat-btn" aria-label="Categoría" onClick={() => setShowCats((v) => !v)}>{category}</button>
      </div>
      {showCats && <EmojiPicker emojis={CATEGORIES} value={category} onChange={(c) => { setCategory(c); setShowCats(false); }} />}

      <div className="row" style={{ margin: 0 }}>
        <input inputMode="decimal" placeholder="Importe" value={amountText} onChange={(e) => setAmountText(e.target.value)} aria-label="Importe en euros" required />
        <span className="muted">€</span>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required aria-label="Fecha" />
      </div>

      <label className="field">
        <span>Pagado por</span>
        <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          {candidates.map((id) => <option key={id} value={id}>{label(id)}</option>)}
        </select>
      </label>

      <div className="field">
        <div className="row between" style={{ margin: 0 }}>
          <label className="select-all">
            <input
              type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Seleccionar todos"
              ref={(el) => { if (el) el.indeterminate = sharedBy.size > 0 && !allSelected; }}
            />
            <span>Dividir</span>
          </label>
          <select value={split} onChange={(e) => setSplit(e.target.value as SplitMode)} aria-label="Cómo dividir" className="split-mode">
            <option value="equal">A partes iguales</option>
            <option value="shares">Por partes</option>
            <option value="amounts">Por importes</option>
          </select>
        </div>
        <ul className="check-list">
          {candidates.map((id) => (
            <li key={id} className="split-row">
              <label>
                <input type="checkbox" checked={sharedBy.has(id)} onChange={() => toggle(id)} />
                <span>{label(id)}</span>
              </label>
              {split === "shares" && sharedBy.has(id) && (
                <span className="stepper">
                  <button type="button" className="icon-btn" aria-label="Menos" disabled={partsOf(id) <= 1} onClick={() => setPart(id, partsOf(id) - 1)}>−</button>
                  <span className="stepper-n">{partsOf(id)}</span>
                  <button type="button" className="icon-btn" aria-label="Más" onClick={() => setPart(id, partsOf(id) + 1)}>+</button>
                </span>
              )}
              {split === "amounts" && sharedBy.has(id) && (
                <span className="amount-box">
                  <input
                    inputMode="decimal" aria-label={`Importe de ${nameOf(id)}`} value={amountText_(id)}
                    onChange={(e) => setAmountTexts((t) => ({ ...t, [id]: e.target.value }))}
                  />
                  <span className="muted">€</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        {split === "equal" && preview && <p className="muted"><small>≈ {eur(preview)} por persona</small></p>}
        {split === "shares" && amountCents && selected.length > 0 && (
          <p className="muted"><small>{selected.map((id) => `${nameOf(id)}: ${eur(sharesPreview.get(id) ?? 0)}`).join(" · ")}</small></p>
        )}
        {split === "amounts" && amountCents && (
          <p className={amountsSum === amountCents ? "muted" : "error"}><small>Suman {eur(amountsSum)} de {eur(amountCents)}</small></p>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      <button>{editing ? "Guardar cambios" : "Añadir gasto"}</button>
      {editing && <button type="button" className="danger" onClick={remove}>Eliminar gasto</button>}
    </form>
  );
}
