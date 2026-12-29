import { useEffect, useState, type FormEvent } from "react";
import type { LlmConfigStatus } from "@colegasco/shared";
import { api } from "../../api";
import ViewEditModal, { Detail } from "../../components/ViewEditModal";
import Modal from "../../components/Modal";
import { compareNames } from "../../members";
import type { LocalFavor, LocalMember } from "../../db";
import { todayISO } from "../../dates";
import { addFavor, updateFavor } from "./sync";

interface Props {
  /** null = cerrado; "new" = favor nuevo; un favor = edición */
  target: "new" | LocalFavor | null;
  groupId: string;
  me: string;
  members: LocalMember[]; // activos
  nameOf: (id: string) => string;
  onClose: () => void;
  /** Se llama tras guardar o eliminar (para forzar la sincronización). */
  onSaved: () => void;
}

export default function FavorModal({ target, onClose, ...rest }: Props) {
  if (!target) return null;
  if (target === "new") {
    return <Modal open onClose={onClose} title="Nuevo favor"><FavorForm target={target} onClose={onClose} {...rest} /></Modal>;
  }
  return (
    <ViewEditModal key={target.id} viewTitle="Favor" editTitle="Editar favor" onClose={onClose}
      onDelete={async () => { if (await removeFavor(target.id)) { onClose(); rest.onSaved(); } }}
      edit={(done) => <FavorForm target={target} onClose={onClose} onSubmitted={done} {...rest} />}>
      <FavorView favor={target} me={rest.me} nameOf={rest.nameOf} />
    </ViewEditModal>
  );
}

async function removeFavor(id: string) {
  if (!confirm("¿Eliminar este favor?")) return false;
  await updateFavor(id, { deleted: true });
  return true;
}

function FavorView({ favor: f, me, nameOf }: { favor: LocalFavor; me: string; nameOf: (id: string) => string }) {
  const makers = [...f.madeBy].sort((a, b) => compareNames(nameOf(a), nameOf(b))).map((id) => nameOf(id) + (id === me ? " (tú)" : ""));
  return (
    <>
      <Detail label="Descripción">{f.description}</Detail>
      <Detail label="Hecho por">{makers.join(", ")}</Detail>
      <Detail label="Fecha">{new Date(f.date + "T00:00:00").toLocaleDateString("es-ES")}</Detail>
      <Detail label="Puntuación"><strong className={f.score > 0 ? "score-pos" : f.score < 0 ? "score-neg" : ""}>{signed(f.score)}</strong>{f.ai && " · puntuado por IA"}</Detail>
      {f.ai && f.aiComment && <span className="ai-note">🤖 {f.aiComment}</span>}
    </>
  );
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

function FavorForm({ target, groupId, me, members, nameOf, onClose, onSaved, onSubmitted }: Omit<Props, "target"> & { target: "new" | LocalFavor } & { onSubmitted?: () => void }) {
  const editing = target === "new" ? null : target;

  // Quién puede aparecer: miembros activos + (al editar) los ya referenciados que ya no están
  const candidates = members.map((m) => m.id);
  if (!candidates.includes(me)) candidates.push(me);
  if (editing) for (const id of editing.madeBy) if (!candidates.includes(id)) candidates.push(id);
  candidates.sort((a, b) => compareNames(nameOf(a), nameOf(b)));
  const active = new Set(members.map((m) => m.id)).add(me);
  const label = (id: string) => `${nameOf(id)}${id === me ? " (tú)" : ""}${active.has(id) ? "" : " (ex)"}`;

  const [description, setDescription] = useState(editing?.description ?? "");
  // Quién lo hizo: por defecto el creador; se pueden marcar varias personas
  const [makers, setMakers] = useState<string[]>(editing?.madeBy ?? [me]);
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [useAI, setUseAI] = useState(editing?.ai ?? false);
  const [score, setScore] = useState(editing?.score ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [llm, setLlm] = useState<LlmConfigStatus | "offline" | null>(null);

  useEffect(() => {
    api.llmConfig(groupId)
      .then((s) => { setLlm(s); if (!editing && s.available && s.configured) setUseAI(true); }) // favor nuevo: IA activada por defecto si está configurada
      .catch(() => setLlm("offline"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);
  // IA incluida: nadie del grupo la ha configurado, así que se dice qué se envía; y si se agota el tope, se puntúa a mano
  const included = llm !== null && llm !== "offline" && !llm.ownKey ? llm.included ?? null : null;
  const spent = !!included && included.favors.used >= included.favors.limit;
  const aiHint = llm === null ? "Comprobando…" : llm === "offline" ? "Sin conexión: no se puede puntuar con IA ahora."
    : !llm.available ? "El servidor no tiene activada la puntuación con IA."
    : !llm.configured ? "El creador del grupo debe configurar la IA en Ajustes."
    : spent ? "El grupo ya ha usado toda la IA incluida de este mes."
    : included ? `Se envían a ${included.provider} este favor, el nombre del grupo, quién lo hizo y sus últimos favores.` : "";
  const aiReady = llm !== null && llm !== "offline" && llm.configured && !spent;

  const toggleMaker = (id: string) => setMakers((cur) =>
    cur.includes(id) ? (cur.length > 1 ? cur.filter((x) => x !== id) : cur) : candidates.filter((c) => c === id || cur.includes(c)));
  const makersLabel = candidates.filter((c) => makers.includes(c)).map(label).join(", ");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!description.trim()) return setError("Describe el favor");

    if (makers.length === 0) return setError("Elige quién hizo el favor");
    let data = { description: description.trim(), madeBy: makers, date, score, ai: false, aiComment: "", nickname: "" };
    if (useAI) {
      // Si ya estaba puntuado por la IA y no cambia nada relevante, se conserva su puntuación (no se gasta otra llamada)
      const unchanged = editing?.ai && editing.description === data.description && sameSet(editing.madeBy, makers);
      if (unchanged && editing) data = { ...data, score: editing.score, ai: true, aiComment: editing.aiComment, nickname: editing.nickname };
      else {
        setBusy(true);
        try {
          const ev = await api.evaluateFavor(groupId, { description: data.description, madeBy: makers, date });
          data = { ...data, score: ev.score, ai: true, aiComment: ev.comment, nickname: ev.nickname };
        } catch (err) {
          setBusy(false);
          const m = err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Sin conexión: no se puede puntuar con IA ahora.";
          return setError(`${m} Puedes reintentar, o desactivar la IA y poner la puntuación a mano.`);
        }
        setBusy(false);
      }
    }
    if (editing) await updateFavor(editing.id, data);
    else await addFavor(groupId, data);
    (onSubmitted ?? onClose)();
    onSaved();
  }

  async function remove() {
    if (!editing || !(await removeFavor(editing.id))) return;
    onClose();
    onSaved();
  }

  return (
    <form onSubmit={submit} className="stack">
      <textarea placeholder="¿Qué favor ha hecho? (p. ej. «Arregló el grifo del baño»)" value={description}
        onChange={(e) => setDescription(e.target.value)} maxLength={300} rows={2} required autoFocus />

      <div className="field">
        <span>Hecho por</span>
        <details className="dropdown">
          <summary>{makersLabel}</summary>
          <ul className="check-list">
            {candidates.map((id) => (
              <li key={id}><label>
                <input type="checkbox" checked={makers.includes(id)} onChange={() => toggleMaker(id)} />
                <span>{label(id)}</span>
              </label></li>
            ))}
          </ul>
        </details>
      </div>

      <label className="field">
        <span>Fecha</span>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>

      <label className={`switch-row ${aiReady ? "" : "disabled"}`}>
        <span>🤖 Puntuar con IA{aiHint && <small className="muted"><br />{aiHint}</small>}</span>
        <input type="checkbox" role="switch" checked={useAI && aiReady} disabled={!aiReady} onChange={(e) => setUseAI(e.target.checked)} />
      </label>

      {!(useAI && aiReady) && (
        <div className="field">
          <span>Puntuación manual</span>
          <div className="score-pick">
            <input type="range" min={-10} max={10} step={1} value={score} onChange={(e) => setScore(Number(e.target.value))} aria-label="Puntuación de -10 a +10" />
            <output className={score > 0 ? "score-pos" : score < 0 ? "score-neg" : ""}>{signed(score)}</output>
          </div>
        </div>
      )}
      {editing?.ai && useAI && aiReady && (
        <p className="muted"><small>Puntuación actual de la IA: <strong>{signed(editing.score)}</strong>. Solo se vuelve a puntuar si cambias el favor o quién lo hizo.</small></p>
      )}

      {error && <p className="error">{error}</p>}
      <button disabled={busy}>{busy ? "🤖 Evaluando con IA…" : editing ? "Guardar cambios" : "Añadir favor"}</button>
      {editing && <button type="button" className="danger" disabled={busy} onClick={remove}>Eliminar favor</button>}
    </form>
  );
}
