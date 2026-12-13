import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import AppTheme from "../apps/AppLayout";
import { HeroModeCtx } from "../components/HeroMode";
import { SyncSlotCtx } from "../components/SyncButton";
import { DEFAULT_GROUP_EMOJI, getApp } from "../apps/registry";
import Header from "../components/Header";
import { BackIcon } from "../components/icons";
import { db } from "../db";
import { refreshGroups } from "../groups";
import { refreshMembers, useMe } from "../members";

/** Una app (cesta, gastos…) dentro de un grupo: /g/:id/:appId */
export default function AppPage() {
  const { id = "", appId, subId } = useParams();
  const app = getApp(appId);
  const nav = useNavigate();
  const group = useLiveQuery(() => db.groups.get(id), [id]);
  const me = useMe(id);
  const [hero, setHero] = useState(false);
  const [syncSlot, setSyncSlot] = useState<HTMLElement | null>(null);
  const [membersFailed, setMembersFailed] = useState(false);

  useEffect(() => {
    refreshGroups()
      .then(async () => { if (!(await db.groups.get(id))) nav("/", { replace: true }); })
      .catch(() => {}); // sin red: se usa lo local
    refreshMembers(id).catch(() => setMembersFailed(true));
  }, [id, nav]);

  if (!app) return <Navigate to={`/g/${id}`} replace />;

  return (
    <AppTheme app={app}>
      <Header
        className={hero ? "hero-mode" : ""}
        // dentro de un elemento de la app (p. ej. un viaje) atrás vuelve a la lista de esa app
        left={<Link className="icon-btn" to={subId ? `/g/${id}/${app.id}` : `/g/${id}`} aria-label={subId ? `Volver a ${app.name}` : "Volver al grupo"}><BackIcon /></Link>}
        title={group ? `${group.emoji ?? DEFAULT_GROUP_EMOJI} ${group.name}` : "…"}
        right={<span ref={setSyncSlot} className="sync-slot" />}
      />
      <SyncSlotCtx.Provider value={syncSlot}>
      <HeroModeCtx.Provider value={setHero}>
      <main>
        {group && !me && <p className="muted">{membersFailed ? "Necesitas conexión la primera vez para cargar los miembros del grupo." : "Cargando miembros…"}</p>}
        {group && me && <app.Content group={group} subId={subId} onGone={() => { void db.groups.delete(id); nav("/", { replace: true }); }} />}
      </main>
      </HeroModeCtx.Provider>
      </SyncSlotCtx.Provider>
    </AppTheme>
  );
}
