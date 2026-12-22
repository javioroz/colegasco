import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "../../api";
import Dock from "../../components/Dock";
import { StarIcon, TrophyIcon } from "../../components/icons";
import { dateLabel } from "../../dates";
import SyncButton from "../../components/SyncButton";
import { db, type LocalFavor } from "../../db";
import { refreshMembers, useMe, compareNames, sortByName } from "../../members";
import type { GroupContentProps } from "../registry";
import FavorModal from "./FavorModal";
import RankingTab from "./RankingTab";
import { syncFavors } from "./sync";

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const cls = (n: number) => (n > 0 ? "score-pos" : n < 0 ? "score-neg" : "");

/** Tu puntuación total en un grupo (tarjeta del listado), desde datos locales. */
export function FavorBadge({ groupId }: { groupId: string }) {
  const me = useMe(groupId);
  const total = useLiveQuery(async () => {
    const fs = await db.favors.where("groupId").equals(groupId).filter((f) => !f.deleted && !!me && f.madeBy.includes(me)).toArray();
    return fs.reduce((s, f) => s + f.score, 0);
  }, [groupId, me]) ?? 0;
  return <span className={`badge ${total === 0 ? "zero" : total < 0 ? "neg" : ""}`} aria-label={`Tu puntuación: ${total}`}>{signed(total)}</span>;
}

type Tab = "favors" | "ranking";

export default function FavorContent({ group, onGone }: GroupContentProps) {
  const id = group.id;
  const me = useMe(id) ?? "";

  const favors = useLiveQuery(
    () => db.favors.where("groupId").equals(id).filter((f) => !f.deleted).toArray()
      .then((a) => a.sort((x, y) => y.date.localeCompare(x.date) || y.createdAt - x.createdAt)),
    [id],
  );
  const memberRows = useLiveQuery(() => db.members.where("groupId").equals(id).toArray(), [id]);
  const pending = useLiveQuery(() => db.favors.where("[groupId+dirty]").equals([id, 1]).count(), [id]);

  const [tab, setTab] = useState<Tab>("favors");
  const [modal, setModal] = useState<"new" | LocalFavor | null>(null);
  const [status, setStatus] = useState<"idle" | "syncing" | "offline" | "error">("idle");

  const members = useMemo(() => sortByName((memberRows ?? []).filter((m) => m.active === 1)), [memberRows]);
  const names = useMemo(() => {
    return new Map((memberRows ?? []).map((x) => [x.id, x.name]));
  }, [memberRows]);
  const nameOf = useCallback((uid: string) => names.get(uid) ?? "Ex-miembro", [names]);

  const sync = useCallback(async () => {
    setStatus("syncing");
    try {
      await Promise.all([syncFavors(id), refreshMembers(id)]);
      setStatus("idle");
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 404) return onGone();
        setStatus("error");
      } else setStatus("offline");
    }
  }, [id, onGone]);

  // Sincroniza al abrir el grupo y al recuperar conexión
  useEffect(() => {
    void sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [sync]);

  // Favores agrupados por día (ya vienen ordenados)
  const byDay = useMemo(() => {
    const out: { date: string; items: LocalFavor[] }[] = [];
    for (const f of favors ?? []) {
      if (out.at(-1)?.date === f.date) out.at(-1)!.items.push(f);
      else out.push({ date: f.date, items: [f] });
    }
    return out;
  }, [favors]);


  return (
    <>
      <SyncButton status={status} pending={pending ?? 0} onClick={sync} />

      {tab === "favors" ? (
        <>
          {byDay.map((day) => (
            <section key={day.date}>
              <h3 className="section-title">{dateLabel(day.date)}</h3>
              <ul className="cards">
                {day.items.map((f) => (
                  <li key={f.id}>
                    <button className="fav-card" onClick={() => setModal(f)}>
                      <span className="fav-top">
                        <span className="fav-desc">🌟 {f.description}</span>
                        <span className={`fav-score ${cls(f.score)}`}>{signed(f.score)}</span>
                      </span>
                      <span className="fav-detail">
                        Hecho por {[...f.madeBy].sort((a, b) => compareNames(nameOf(a), nameOf(b))).map((id) => nameOf(id) + (id === me ? " (tú)" : "")).join(", ")}
                      </span>
                      {f.ai && f.aiComment && <span className="ai-note">🤖 {f.aiComment}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {favors?.length === 0 && <p className="muted center">Aún no hay favores. Pulsa + para registrar el primero.</p>}
        </>
      ) : (
        <RankingTab favors={favors ?? []} members={members} me={me} nameOf={nameOf} />
      )}

      <Dock<Tab>
        value={tab} onChange={setTab}
        tabs={[
          { id: "favors", label: "Favores", icon: <StarIcon /> },
          { id: "ranking", label: "Ranking", icon: <TrophyIcon /> },
        ]}
        add={{ label: "Añadir favor", onClick: () => setModal("new") }}
      />

      <FavorModal target={modal && modal !== "new" ? favors?.find((f) => f.id === modal.id) ?? modal : modal} groupId={id} me={me} members={members} nameOf={nameOf} onClose={() => setModal(null)} onSaved={() => { setTab("favors"); void sync(); }} />
    </>
  );
}
