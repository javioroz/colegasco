import { COUNTER_SYNC_MAX } from "@colegasco/shared";
import { api } from "../../api";
import { db, type LocalCounter } from "../../db";

interface Run { again: boolean; promise: Promise<void> }
const running = new Map<string, Run>();

/** Sincroniza los contadores de un grupo. Si ya hay una en curso, encadena otra pasada (igual que el resto de apps). */
export function syncCounters(groupId: string): Promise<void> {
  const cur = running.get(groupId);
  if (cur) { cur.again = true; return cur.promise; }
  const run: Run = { again: false, promise: undefined as unknown as Promise<void> };
  run.promise = (async () => {
    try { do { run.again = false; if (await doSync(groupId)) run.again = true; } while (run.again); }
    finally { running.delete(groupId); }
  })();
  running.set(groupId, run);
  return run.promise;
}

/** Una pasada. Devuelve true si quedaron pulsaciones por enviar (no cabían en una petición). */
async function doSync(groupId: string): Promise<boolean> {
  const cursorKey = `ccursor:${groupId}`;
  // Al marcarlas como enviadas dejan de admitir más pulsaciones: si se pierde la respuesta se reenvían tal cual,
  // con el mismo id, y el servidor no las suma dos veces.
  const { since, dirty, ops, more } = await db.transaction("rw", db.counters, db.counterOps, db.meta, async () => {
    const all = await db.counterOps.where("groupId").equals(groupId).toArray();
    const batch = all.slice(0, COUNTER_SYNC_MAX);
    await db.counterOps.bulkPut(batch.map((o) => ({ ...o, sent: 1 as const })));
    return {
      since: (await db.meta.get(cursorKey))?.value ?? 0,
      dirty: await db.counters.where("[groupId+dirty]").equals([groupId, 1]).toArray(),
      ops: batch, more: all.length > batch.length,
    };
  });

  const res = await api.syncCounters(groupId, {
    since,
    changes: dirty.map(({ groupId: _g, dirty: _d, values: _v, ...c }) => c),
    ops: ops.map(({ groupId: _g, sent: _s, ...o }) => o),
  });

  // Los valores confirmados y la retirada de las pulsaciones ya sumadas van juntos: el número no parpadea.
  await db.transaction("rw", db.counters, db.counterOps, db.meta, async () => {
    for (const remote of res.items) {
      const local = await db.counters.get(remote.id);
      if (local?.dirty === 1 && (local.updatedAt > remote.updatedAt || local.round > remote.round)) {
        // Editado o reiniciado mientras sincronizábamos: se conserva y se enviará en el próximo sync.
        const fields = local.updatedAt > remote.updatedAt ? local : remote;
        await db.counters.put({
          ...fields, groupId, dirty: 1,
          round: Math.max(local.round, remote.round), values: local.round > remote.round ? {} : remote.values,
        });
      } else await db.counters.put({ ...remote, groupId, dirty: 0 });
    }
    await db.counterOps.bulkDelete(ops.map((o) => o.id));
    await db.meta.put({ key: cursorKey, value: res.cursor });
  });
  return more;
}

// ---------- Mutaciones locales (offline-first) ----------
export type CounterInput = Pick<LocalCounter, "title" | "kind" | "members" | "initial" | "color">;

export const addCounter = (groupId: string, c: CounterInput) =>
  db.counters.add({ ...c, id: crypto.randomUUID(), groupId, round: 0, values: {}, createdAt: Date.now(), deleted: false, updatedAt: Date.now(), dirty: 1 });

export const updateCounter = (id: string, patch: Partial<Omit<CounterInput, "kind"> & { position: number; deleted: boolean }>) =>
  db.counters.where("id").equals(id).modify((c) => { Object.assign(c, patch, { updatedAt: Math.max(Date.now(), c.updatedAt + 1), dirty: 1 }); });

/** Vuelve al valor inicial: empieza otra partida. No toca `updatedAt`, para no pisar una edición de otra persona. */
export const resetCounter = (id: string) =>
  db.counters.where("id").equals(id).modify((c) => { c.round += 1; c.values = {}; c.dirty = 1; });

/** Suma `delta` al contador. Las pulsaciones seguidas se acumulan en un solo incremento hasta que se envían. */
export const tapCounter = (counterId: string, member: string, delta: number) =>
  db.transaction("rw", db.counters, db.counterOps, async () => {
    const c = await db.counters.get(counterId);
    if (!c || c.deleted) return;
    const open = await db.counterOps.where("counterId").equals(counterId)
      .filter((o) => o.sent === 0 && o.member === member && o.round === c.round).first();
    if (!open) await db.counterOps.add({ id: crypto.randomUUID(), groupId: c.groupId, counterId, member, delta, round: c.round, sent: 0 });
    else if (open.delta + delta === 0) await db.counterOps.delete(open.id);
    else await db.counterOps.update(open.id, { delta: open.delta + delta });
  });
