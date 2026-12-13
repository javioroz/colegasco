import { tripDocSchema, type TripDocKind, type TripDocOf } from "@colegasco/shared";
import { api } from "../../api";
import { db, type LocalTripDoc } from "../../db";

interface Run { again: boolean; promise: Promise<void> }
const running = new Map<string, Run>();

/** Sincroniza los documentos de viajes de un grupo (push local + pull remoto). Mismo patrón que GastosCo. */
export function syncTrips(groupId: string): Promise<void> {
  const cur = running.get(groupId);
  if (cur) { cur.again = true; return cur.promise; }
  const run: Run = { again: false, promise: undefined as unknown as Promise<void> };
  run.promise = (async () => {
    try {
      do { run.again = false; await doSync(groupId); } while (run.again);
    } finally {
      running.delete(groupId);
    }
  })();
  running.set(groupId, run);
  return run.promise;
}

async function doSync(groupId: string) {
  const cursorKey = `tcursor:${groupId}`;
  const since = (await db.meta.get(cursorKey))?.value ?? 0;
  const dirty = await db.tripDocs.where("[groupId+dirty]").equals([groupId, 1]).toArray();
  const changes = dirty.map(({ groupId: _g, dirty: _d, ...d }) => d);

  const res = await api.syncTrips(groupId, { since, changes });

  await db.transaction("rw", db.tripDocs, db.meta, async () => {
    for (const remote of res.items) {
      const local = await db.tripDocs.get(remote.id);
      if (local && local.dirty === 1 && local.updatedAt > remote.updatedAt) continue; // editado durante el sync
      await db.tripDocs.put({ ...remote, groupId, dirty: 0 });
    }
    await db.meta.put({ key: cursorKey, value: res.cursor });
  });
}

// ---------- Mutaciones locales (offline-first) ----------
/** Crea un documento. Los datos se validan con el esquema compartido antes de guardarlos. */
export async function addDoc<K extends TripDocKind>(groupId: string, kind: K, tripId: string | null, data: TripDocOf<K>["data"], id = crypto.randomUUID()) {
  const doc = tripDocSchema.parse({ id, kind, tripId, data, deleted: false, updatedAt: Date.now() });
  await db.tripDocs.put({ ...doc, groupId, dirty: 1 } as LocalTripDoc);
  return id;
}

/** Cambia campos de `data` de un documento existente. */
export async function patchDoc(id: string, patch: Record<string, unknown>) {
  const cur = await db.tripDocs.get(id);
  if (!cur) return;
  const doc = tripDocSchema.parse({ ...stripLocal(cur), data: { ...cur.data, ...patch }, updatedAt: Date.now() });
  await db.tripDocs.put({ ...doc, groupId: cur.groupId, dirty: 1 } as LocalTripDoc);
}

export async function removeDoc(id: string) {
  await db.tripDocs.update(id, { deleted: true, updatedAt: Date.now(), dirty: 1 });
}

/** Borra un viaje y todo lo que contiene. */
export async function removeTrip(tripId: string) {
  const now = Date.now();
  await db.tripDocs.where("tripId").equals(tripId).modify({ deleted: true, updatedAt: now, dirty: 1 });
  await db.tripDocs.update(tripId, { deleted: true, updatedAt: now, dirty: 1 });
}

const stripLocal = ({ groupId: _g, dirty: _d, ...d }: LocalTripDoc) => d;
