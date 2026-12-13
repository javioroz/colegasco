import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEFAULT_GROUP_EMOJI, GROUP_EMOJIS } from "../apps/registry";
import { logos } from "../assets/logos";
import { api } from "../api";
import { useAuth } from "../auth";
import EmojiPicker from "../components/EmojiPicker";
import Header from "../components/Header";
import { AddButton } from "../components/Dock";
import { HelpIcon } from "../components/icons";
import Modal from "../components/Modal";
import Tutorial, { markTutorialSeen, tutorialSeen } from "../components/Tutorial";
import InstallGuide, { isStandalone } from "../components/InstallGuide";
import UserMenu from "../components/UserMenu";
import { db } from "../db";
import { refreshGroups } from "../groups";
import { saveMembers } from "../members";

export default function GroupsPage() {
  const groups = useLiveQuery(() => db.groups.toArray(), []);

  const [modalOpen, setModalOpen] = useState(false);
  const [tab, setTab] = useState<"create" | "join">("create");
  const { session } = useAuth();
  const username = session?.user.username ?? "";
  const newPerson = (name = "") => ({ id: crypto.randomUUID(), name });
  const [people, setPeople] = useState(() => [newPerson(username)]);
  const [meId, setMeId] = useState(() => people[0]!.id);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(DEFAULT_GROUP_EMOJI);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const nav = useNavigate();
  // la primera vez que esta cuenta entra en este dispositivo se muestra el tutorial
  const [tutorialOpen, setTutorialOpen] = useState(() => !!session && !tutorialSeen(session.user.id));
  const [installOpen, setInstallOpen] = useState(false);
  function closeTutorial() { if (session) markTutorialSeen(session.user.id); setTutorialOpen(false); }

  useEffect(() => { refreshGroups().catch(() => {}); }, []); // sin red: se usa lo local

  function closeModal() { setModalOpen(false); setError(""); }
  function resetForm() {
    const first = newPerson(username);
    setName(""); setEmoji(DEFAULT_GROUP_EMOJI); setPeople([first]); setMeId(first.id);
  }
  const setPersonName = (id: string, n: string) => setPeople((ps) => ps.map((p) => (p.id === id ? { ...p, name: n } : p)));
  function removePerson(id: string) {
    const rest = people.filter((p) => p.id !== id);
    setPeople(rest);
    if (id === meId) setMeId(rest[0]!.id);
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const members = people.map((p) => ({ id: p.id, name: p.name.trim() })).filter((p) => p.name);
      if (!members.some((m) => m.id === meId)) return setError("Pon tu nombre en la persona marcada como «yo»");
      const g = await api.createGroup({ id: crypto.randomUUID(), name, emoji, members, meId });
      await db.groups.put(g);
      await saveMembers(g.id, members.map((m) => ({ ...m, userId: m.id === meId ? session!.user.id : null, role: m.id === meId ? "owner" as const : "member" as const })));
      resetForm(); setModalOpen(false);
      nav(`/g/${g.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
    }
  }

  function join(e: FormEvent) {
    e.preventDefault();
    const c = code.trim();
    setCode(""); setModalOpen(false);
    nav(`/join/${encodeURIComponent(c)}`);
  }

  return (
    <>
      <Header
        title={<span className="brand"><img src={logos.colegasco} alt="" />ColegasCo</span>}
        right={<UserMenu />}
      />
      <main className="with-fab">
        <h2>Mis grupos</h2>
        <ul className="cards">
          {groups?.map((g) => (
            <li key={g.id}>
              <Link to={`/g/${g.id}`} className="group-card">
                <span className="group-emoji">{g.emoji ?? DEFAULT_GROUP_EMOJI}</span>
                <span className="group-name">{g.name}</span>
              </Link>
            </li>
          ))}
          {groups?.length === 0 && <li className="muted">Aún no tienes grupos. Pulsa + para crear uno o unirte a uno.</li>}
        </ul>
      </main>

      <Tutorial open={tutorialOpen} onClose={closeTutorial} onFinish={() => { if (!isStandalone()) setInstallOpen(true); }} />
      <InstallGuide open={installOpen} onClose={() => setInstallOpen(false)} />

      <AddButton solo left label="Ver tutorial" icon={<HelpIcon />} onClick={() => setTutorialOpen(true)} />
      <AddButton solo label="Crear o unirse a un grupo" onClick={() => setModalOpen(true)} />

      <Modal open={modalOpen} onClose={closeModal} title="Añadir grupo">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "create"} className={tab === "create" ? "active" : ""} onClick={() => { setTab("create"); setError(""); }}>Crear</button>
          <button role="tab" aria-selected={tab === "join"} className={tab === "join" ? "active" : ""} onClick={() => { setTab("join"); setError(""); }}>Unirme</button>
        </div>

        {tab === "create" ? (
          <form onSubmit={create} className="stack">
            <EmojiPicker emojis={GROUP_EMOJIS} value={emoji} onChange={setEmoji} />
            <input placeholder="Nombre del grupo" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
            <fieldset className="people">
              <legend>Miembros · marca quién eres tú</legend>
              {people.map((p, i) => (
                <div key={p.id} className="person-row">
                  <input type="radio" name="me" checked={p.id === meId} onChange={() => setMeId(p.id)} aria-label="Soy yo" />
                  <input placeholder={`Nombre ${i + 1}`} value={p.name} onChange={(e) => setPersonName(p.id, e.target.value)} maxLength={40} required={p.id === meId} />
                  {people.length > 1 && <button type="button" className="danger small" aria-label="Quitar" onClick={() => removePerson(p.id)}>✕</button>}
                </div>
              ))}
              {people.length < 30 && <button type="button" onClick={() => setPeople([...people, newPerson()])}>+ Añadir persona</button>}
            </fieldset>
            <button>Crear grupo</button>
          </form>
        ) : (
          <form onSubmit={join} className="stack">
            <input placeholder="Código de invitación" value={code} onChange={(e) => setCode(e.target.value)} required autoCapitalize="characters" />
            <button>Unirme</button>
          </form>
        )}
        {error && <p className="error">{error}</p>}
      </Modal>
    </>
  );
}
