import { api } from "../../api";
import { db } from "../../db";

interface Run { again: boolean; promise: Promise<void> }
const running = new Map<string, Run>();

/** Sincroniza las notas de un grupo (push + pull). Misma lógica de encadenado que `syncGroup`. */
export function syncNotes(groupId: string): Promise<void> {
  const cur = running.get(groupId);
  if (cur) { cur.again = true; return cur.promise; }
  const run: Run = { again: false, promise: undefined as unknown as Promise<void> };
  run.promise = (async () => {
    try { do { run.again = false; await doSync(groupId); } while (run.again); }
    finally { running.delete(groupId); }
  })();
  running.set(groupId, run);
  return run.promise;
}

async function doSync(groupId: string) {
  const cursorKey = `ncursor:${groupId}`;
  const since = (await db.meta.get(cursorKey))?.value ?? 0;
  const dirty = await db.notes.where("[groupId+dirty]").equals([groupId, 1]).toArray();
  const changes = dirty.map(({ groupId: _g, dirty: _d, ...n }) => n);

  const res = await api.syncNotes(groupId, { since, changes });

  await db.transaction("rw", db.notes, db.meta, async () => {
    for (const remote of res.items) {
      const local = await db.notes.get(remote.id);
      if (local && local.dirty === 1 && local.updatedAt > remote.updatedAt) continue;
      await db.notes.put({ ...remote, groupId, dirty: 0 });
    }
    await db.meta.put({ key: cursorKey, value: res.cursor });
  });
}

// ---------- Mutaciones locales (offline-first) ----------
export const addNote = (groupId: string, title: string, content: string) =>
  db.notes.add({
    id: crypto.randomUUID(), groupId, title: title.trim(), content,
    createdAt: Date.now(), deleted: false, updatedAt: Date.now(), dirty: 1,
  });

export const updateNote = (id: string, patch: { title?: string; content?: string; deleted?: boolean }) =>
  db.notes.update(id, { ...patch, updatedAt: Date.now(), dirty: 1 });
