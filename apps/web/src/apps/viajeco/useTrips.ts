import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { db, type LDoc, type LocalTripDoc } from "../../db";

export function useTrips(groupId: string) {
  const docs = useLiveQuery(() => db.tripDocs.where("groupId").equals(groupId).filter((d) => !d.deleted).toArray(), [groupId]);
  return useMemo(() => {
    const trips = (docs ?? []).filter((d): d is LDoc<"trip"> => d.kind === "trip")
      .sort((a, b) => a.data.startDate.localeCompare(b.data.startDate) || a.id.localeCompare(b.id));
    return { docs, trips };
  }, [docs]);
}

export function tripContents(docs: LocalTripDoc[], tripId: string) {
  const mine = docs.filter((d) => d.tripId === tripId);
  return {
    tasks: mine.filter((d): d is LDoc<"task"> => d.kind === "task"),
    ideas: mine.filter((d): d is LDoc<"idea"> => d.kind === "idea"),
    activities: mine.filter((d): d is LDoc<"activity"> => d.kind === "activity"),
    bookings: mine.filter((d): d is LDoc<"booking"> => d.kind === "booking"),
  };
}
