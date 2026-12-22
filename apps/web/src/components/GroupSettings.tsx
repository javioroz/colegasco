import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { Member } from "@colegasco/shared";
import { api } from "../api";
import { useAuth } from "../auth";
import { db } from "../db";
import { APPS, DEFAULT_GROUP_EMOJI, GROUP_EMOJIS } from "../apps/registry";
import Drawer from "./Drawer";
import EmojiPicker from "./EmojiPicker";
import { sortByName } from "../members";

export default function GroupSettings({ groupId, open, onClose }: { groupId: string; open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const { session } = useAuth();
  const group = useLiveQuery(() => db.groups.get(groupId), [groupId]);

  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(DEFAULT_GROUP_EMOJI);
  const [saveMsg, setSaveMsg] = useState("");
  const [members, setMembers] = useState<Member[] | null>(null);
  const [membersError, setMembersError] = useState(false);
  const [resetLink, setResetLink] = useState<{ name: string; url: string } | null>(null);
  const [resetCopied, setResetCopied] = useState(false);
  const [newMember, setNewMember] = useState("");
  const [memberError, setMemberError] = useState("");
  const [invite, setInvite] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [copied, setCopied] = useState(false);

  const loadMembers = useCallback(() => {
    setMembersError(false);
    api.members(groupId).then(setMembers).catch(() => setMembersError(true));
  }, [groupId]);

  // Al abrir: precarga el formulario con los valores actuales y refresca miembros (si hay red)
  useEffect(() => {
    if (!open) return;
    setSaveMsg("");
    loadMembers();
    void db.groups.get(groupId).then((g) => { if (g) { setName(g.name); setEmoji(g.emoji ?? DEFAULT_GROUP_EMOJI); } });
  }, [open, groupId, loadMembers, DEFAULT_GROUP_EMOJI]);

  const isOwner = members?.some((m) => m.userId === session?.user.id && m.role === "owner") ?? false;

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaveMsg("");
    try {
      const g = await api.updateGroup(groupId, { name, emoji });
      await db.groups.update(groupId, { name: g.name, emoji: g.emoji });
      setSaveMsg("Guardado");
    } catch (err) {
      setSaveMsg(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Necesitas conexión para guardar");
    }
  }

  async function removeMember(m: Member) {
    if (!confirm(`¿Quitar a ${m.name} del grupo?`)) return;
    try { await api.removeMember(groupId, m.id); loadMembers(); }
    catch (err) { alert(err instanceof Error ? err.message : "Necesitas conexión"); }
  }

  async function addMember(e: FormEvent) {
    e.preventDefault();
    setMemberError("");
    try { await api.addMember(groupId, { id: crypto.randomUUID(), name: newMember }); setNewMember(""); loadMembers(); }
    catch (err) { setMemberError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Necesitas conexión"); }
  }

  async function resetPassword(m: Member) {
    if (!confirm(`¿Generar un enlace para restablecer la contraseña de ${m.name}? Se cerrarán sus sesiones al usarlo.`)) return;
    setMemberError(""); setResetCopied(false);
    try {
      const { code } = await api.resetMemberPassword(groupId, m.id);
      setResetLink({ name: m.name, url: `${location.origin}/reset/${code}` });
    } catch (err) { setMemberError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Necesitas conexión"); }
  }
  async function shareReset() {
    if (!resetLink) return;
    if (navigator.share) { try { await navigator.share({ title: "Restablecer contraseña de ColegasCo", url: resetLink.url }); return; } catch { /* cancelado */ } }
    await navigator.clipboard?.writeText(resetLink.url);
    setResetCopied(true);
  }

  async function createInvite() {
    setInviteError(""); setCopied(false);
    try {
      const { code } = await api.createInvite(groupId);
      setInvite(`${location.origin}/join/${code}`);
    } catch { setInviteError("Necesitas conexión para invitar"); }
  }

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title: `Únete a mi grupo «${group?.name ?? ""}» en ColegasCo`, url: invite }); return; } catch { /* cancelado */ }
    }
    await navigator.clipboard?.writeText(invite);
    setCopied(true);
  }

  async function leave() {
    if (!confirm(`¿Salir del grupo?`)) return;
    try { await api.leaveGroup(groupId); await db.groups.delete(groupId); nav("/"); }
    catch { alert("Necesitas conexión para salir"); }
  }

  return (
    <Drawer open={open} onClose={onClose} title={`Ajustes del grupo`}>
      <section>
        <h3>Grupo</h3>
        <form onSubmit={save} className="stack">
          <EmojiPicker emojis={GROUP_EMOJIS} value={emoji} onChange={setEmoji} />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre" required maxLength={60} />
          <button disabled={!group || (name.trim() === group.name && emoji === (group.emoji ?? DEFAULT_GROUP_EMOJI))}>Guardar</button>
          {saveMsg && <p className={saveMsg === "Guardado" ? "muted" : "error"}>{saveMsg}</p>}
        </form>
      </section>

      <section>
        <h3>Invitar</h3>
        {invite ? (
          <>
            <code>{invite}</code>
            <p className="muted"><small>Caduca en 7 días.</small></p>
            <button onClick={share}>{copied ? "¡Copiado!" : typeof navigator.share === "function" ? "Compartir" : "Copiar enlace"}</button>
          </>
        ) : (
          <button onClick={createInvite}>Generar enlace de invitación</button>
        )}
        {inviteError && <p className="error">{inviteError}</p>}
      </section>

      <section>
        <h3>Miembros</h3>
        {membersError && <p className="muted">No se pudo cargar (¿sin conexión?).</p>}
        {!members && !membersError && <p className="muted">Cargando…</p>}
        <ul className="list">
          {members && sortByName(members).map((m) => (
            <li key={m.id}>
              <span>{m.name} {m.role === "owner" && "👑"}{!m.userId && <small className="muted"> · sin cuenta</small>}</span>
              {isOwner && m.userId !== session?.user.id && (
                <span className="row" style={{ margin: 0 }}>
                  {m.userId && <button className="small" onClick={() => resetPassword(m)}>Restablecer contraseña</button>}
                  <button className="danger small" onClick={() => removeMember(m)}>Quitar</button>
                </span>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={addMember} className="person-row">
          <input placeholder="Añadir persona" value={newMember} onChange={(e) => setNewMember(e.target.value)} maxLength={40} required />
          <button>Añadir</button>
        </form>
        {memberError && <p className="error">{memberError}</p>}
        {resetLink && (
          <div className="card">
            <p style={{ margin: 0 }}>Enlace para que <strong>{resetLink.name}</strong> elija una contraseña nueva:</p>
            <code>{resetLink.url}</code>
            <p className="muted" style={{ margin: 0 }}><small>Un solo uso; caduca en 1 hora. Pásaselo solo a esa persona: con él se puede entrar en su cuenta.</small></p>
            <button onClick={shareReset}>{resetCopied ? "¡Copiado!" : typeof navigator.share === "function" ? "Compartir" : "Copiar enlace"}</button>
          </div>
        )}
      </section>

      {APPS.map((a) => a.Settings && <a.Settings key={a.id} groupId={groupId} open={open} isOwner={isOwner} />)}

      <section>
        <button className="danger" onClick={leave}>Salir del grupo</button>
      </section>
    </Drawer>
  );
}
