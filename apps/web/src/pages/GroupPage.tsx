import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { AppId } from "@colegasco/shared";
import { api } from "../api";
import { APPS, DEFAULT_GROUP_EMOJI } from "../apps/registry";
import { accentVars } from "../color";
import GroupSettings from "../components/GroupSettings";
import Header from "../components/Header";
import { AddButton, GroupSwitcher } from "../components/Dock";
import { BackIcon, PencilIcon, SettingsIcon } from "../components/icons";
import { db } from "../db";
import { refreshGroups } from "../groups";

/** Pantalla de un grupo: las apps disponibles + ajustes del grupo. */
export default function GroupPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const group = useLiveQuery(() => db.groups.get(id), [id]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const enabled = group?.apps ?? [];

  // Al abrir: refresca los grupos; si ya no existe (expulsado, borrado) vuelve al listado.
  useEffect(() => {
    refreshGroups()
      .then(async () => { if (!(await db.groups.get(id))) nav("/", { replace: true }); })
      .catch(() => {}); // sin red: se usa lo local
  }, [id, nav]);

  return (
    <>
      <Header
        left={<Link className="icon-btn" to="/" aria-label="Volver"><BackIcon /></Link>}
        title={group ? `${group.emoji ?? DEFAULT_GROUP_EMOJI} ${group.name}` : "…"}
        right={<button className="icon-btn" aria-label="Ajustes del grupo" onClick={() => setSettingsOpen(true)}><SettingsIcon /></button>}
      />
      <main>
        {group && enabled.length === 0 ? (
          <div className="welcome">
            <p>
              ¡Bienvenido al dashboard principal de tu grupo de {group.name}! Añade aplicaciones compartidas a tu grupo para gestionar
              tu lista de la compra, tus gastos, tus favores, tus viajes, tus contadores y mucho más.
            </p>
            <p className="muted">Pulsa el lápiz de abajo a la derecha para elegir las aplicaciones.</p>
          </div>
        ) : (
          <>
            <h2>Aplicaciones</h2>
            <div className="tiles">
              {APPS.filter((a) => enabled.includes(a.id)).map((app) => (
                <Link key={app.id} to={`/g/${id}/${app.id}`} className="tile" style={accentVars(app.color) as CSSProperties}>
                  <img className="tile-logo" src={app.logo} alt="" />
                  <span className="tile-name">{app.name}</span>
                  <span className="tile-tagline">{app.tagline}</span>
                  <span className="tile-meta">{!app.ready ? "Próximamente" : app.Badge ? <app.Badge groupId={id} /> : "Abrir"}</span>
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
      {group && (
        <>
          <div className="dock-spacer" />
          <GroupSwitcher currentId={id} />
          <AddButton solo label="Añadir o quitar aplicaciones" icon={<PencilIcon />}
            panel={(close) => <AppPicker groupId={id} name={group.name} emoji={group.emoji} enabled={enabled} onDone={close} />} />
        </>
      )}
      <GroupSettings groupId={id} open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

/** Lista de apps con casillas para activar/desactivar las del grupo (se muestra en el popover del lápiz). */
function AppPicker({ groupId, name, emoji, enabled, onDone }: { groupId: string; name: string; emoji: string; enabled: AppId[]; onDone: () => void }) {
  const [picked, setPicked] = useState<Set<AppId>>(new Set(enabled));
  const [error, setError] = useState("");

  async function save() {
    setError("");
    try {
      const apps = APPS.map((a) => a.id).filter((a) => picked.has(a)); // orden del registro
      const g = await api.updateGroup(groupId, { name, emoji, apps });
      await db.groups.update(groupId, { apps: g.apps });
      onDone();
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Necesitas conexión para guardar");
    }
  }

  return (
    <div className="stack">
      <ul className="check-list">
        {APPS.map((app) => (
          <li key={app.id}>
            <label>
              <input
                type="checkbox" checked={picked.has(app.id)}
                onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(app.id)) n.delete(app.id); else n.add(app.id); return n; })}
              />
              <img className="picker-logo" src={app.logo} alt="" />
              <span><strong>{app.name}</strong><br /><small className="muted">{app.tagline}{!app.ready && " · próximamente"}</small></span>
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="error">{error}</p>}
      <button onClick={save}>Guardar</button>
    </div>
  );
}
