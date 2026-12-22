import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { InvitePreview } from "@colegasco/shared";
import { api } from "../api";
import Header from "../components/Header";
import { BackIcon } from "../components/icons";
import { db } from "../db";
import { refreshMembers } from "../members";
import { sortByName } from "../members";

/** Unirse con un código: eliges quién eres entre las personas del grupo (o te añades con un nombre nuevo). */
export default function JoinPage() {
  const { code = "" } = useParams();
  const nav = useNavigate();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [choice, setChoice] = useState<string>(""); // id de miembro, o "new"
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function enter(g: InvitePreview["group"]) {
    await db.groups.put(g);
    await refreshMembers(g.id).catch(() => {});
    nav(`/g/${g.id}`, { replace: true });
  }

  useEffect(() => {
    let cancelled = false;
    api.invitePreview(code)
      .then(async (p) => {
        if (cancelled) return;
        if (p.alreadyMember) return enter(p.group);
        setPreview(p);
        setChoice(p.members.find((m) => !m.claimed)?.id ?? "new");
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "error"));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  async function join(e: FormEvent) {
    e.preventDefault();
    if (!preview) return;
    setError(""); setBusy(true);
    try {
      const g = await api.join(code, choice === "new" ? { name: newName } : { memberId: choice });
      await enter(g);
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
      // puede que alguien haya elegido esa persona mientras tanto: recarga la lista
      api.invitePreview(code).then((p) => { setPreview(p); if (p.members.find((m) => m.id === choice)?.claimed) setChoice("new"); }).catch(() => {});
    } finally { setBusy(false); }
  }

  return (
    <>
      <Header left={<Link className="icon-btn" to="/" aria-label="Volver"><BackIcon /></Link>} title="Unirse" />
      <main>
        {!preview && (error ? <p className="error">{error}</p> : <p>Cargando…</p>)}
        {preview && (
          <form onSubmit={join} className="stack">
            <h2>{preview.group.emoji} {preview.group.name}</h2>
            <p>¿Quién eres?</p>
            <ul className="list">
              {sortByName(preview.members).map((m) => (
                <li key={m.id}>
                  <label className={m.claimed ? "muted" : ""}>
                    <input type="radio" name="who" disabled={m.claimed} checked={choice === m.id} onChange={() => setChoice(m.id)} />
                    <span>{m.name}{m.claimed && " (ya elegido)"}</span>
                  </label>
                </li>
              ))}
              <li>
                <label>
                  <input type="radio" name="who" checked={choice === "new"} onChange={() => setChoice("new")} />
                  <span>Ninguno, soy otra persona</span>
                </label>
              </li>
            </ul>
            {choice === "new" && <input placeholder="Tu nombre en el grupo" value={newName} onChange={(e) => setNewName(e.target.value)} required maxLength={40} />}
            <button disabled={busy}>Unirme</button>
            {error && <p className="error">{error}</p>}
          </form>
        )}
      </main>
    </>
  );
}
