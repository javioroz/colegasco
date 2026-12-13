import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { tripDays } from "@colegasco/shared";
import { ApiError } from "../../api";
import { AddButton, AppSwitcher } from "../../components/Dock";
import SyncButton from "../../components/SyncButton";
import { db, type LDoc } from "../../db";
import { refreshMembers } from "../../members";
import type { GroupContentProps } from "../registry";
import { fmtRange } from "./format";
import TripDetail from "./TripDetail";
import ImportModal from "./ImportModal";
import TripModal from "./TripModal";
import { syncTrips } from "./sync";
import { useTrips } from "./useTrips";

/** Nº de viajes del grupo (ficha de la app), desde datos locales. */
export function ViajeBadge({ groupId }: { groupId: string }) {
  const n = useLiveQuery(() => db.tripDocs.where("groupId").equals(groupId).filter((d) => d.kind === "trip" && !d.deleted).count(), [groupId]) ?? 0;
  return <span className={`badge ${n === 0 ? "zero" : ""}`} aria-label={`${n} viajes`}>{n} {n === 1 ? "viaje" : "viajes"}</span>;
}

export type TripSync = ReturnType<typeof useTripSync>;

function useTripSync(groupId: string, onGone: () => void) {
  const [status, setStatus] = useState<"idle" | "syncing" | "offline" | "error">("idle");
  const pending = useLiveQuery(() => db.tripDocs.where("[groupId+dirty]").equals([groupId, 1]).count(), [groupId]);

  const sync = useCallback(async () => {
    setStatus("syncing");
    try {
      await Promise.all([syncTrips(groupId), refreshMembers(groupId)]);
      setStatus("idle");
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 404) return onGone();
        setStatus("error");
      } else setStatus("offline");
    }
  }, [groupId, onGone]);

  useEffect(() => {
    void sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [sync]);

  return { status, pending: pending ?? 0, sync };
}

export default function ViajeContent({ group, onGone, subId }: GroupContentProps) {
  const id = group.id;
  const ts = useTripSync(id, onGone);
  const { docs, trips } = useTrips(id);
  const [modal, setModal] = useState<"new" | null>(null);
  const [importing, setImporting] = useState(false);
  const nav = useNavigate();
  const trip = subId ? trips.find((t) => t.id === subId) : undefined;

  return (
    <>
      <SyncButton status={ts.status} pending={ts.pending} onClick={ts.sync} />

      {subId ? (
        trip && docs
          ? <TripDetail groupId={id} trip={trip} docs={docs} ts={ts} />
          : docs && <p className="muted">Viaje no encontrado. <Link to={`/g/${id}/viajeco`}>Volver a los viajes</Link></p>
      ) : (
        <>
          <h2>Mis viajes</h2>
          <ul className="cards">
            {trips.map((t) => <TripCard key={t.id} groupId={id} trip={t} />)}
            {docs && trips.length === 0 && <li className="muted">Aún no hay viajes. Pulsa + para planear el primero.</li>}
          </ul>
          <div className="dock-spacer" />
          <AppSwitcher solo />
          <AddButton solo label="Añadir viaje" menu={[
            { label: "Crear viaje nuevo", onClick: () => setModal("new") },
            { label: "Importar viaje desde un archivo", onClick: () => setImporting(true) },
          ]} />
          <ImportModal open={importing} groupId={id} onClose={() => setImporting(false)}
            onImported={(tid) => { setImporting(false); void ts.sync(); nav(`/g/${id}/viajeco/${tid}`); }} />
          <TripModal target={modal} groupId={id} onClose={() => setModal(null)} onSaved={() => void ts.sync()} />
        </>
      )}
    </>
  );
}

function TripCard({ groupId, trip }: { groupId: string; trip: LDoc<"trip"> }) {
  const d = trip.data;
  const n = tripDays(d.startDate, d.endDate);
  return (
    <li>
      <Link to={`/g/${groupId}/viajeco/${trip.id}`} className={`group-card ${d.cover ? "has-cover" : ""}`}
        style={d.cover ? { backgroundImage: `linear-gradient(90deg, rgb(0 0 0 / .65), rgb(0 0 0 / .2)), url("${d.cover.url}")` } : undefined}>
        <span className="group-emoji">{d.emoji}</span>
        <span className="exp-main">
          <span className="group-name">{d.name}</span>
          <span className="exp-detail">{fmtRange(d.startDate, d.endDate)}</span>
        </span>
        <span className="badge">{n} {n === 1 ? "día" : "días"}</span>
      </Link>
    </li>
  );
}
