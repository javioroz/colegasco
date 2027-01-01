import { api } from "../../api";
import { db, type LocalItem, type LocalList } from "../../db";

interface Run { again: boolean; promise: Promise<void> }
const running = new Map<string, Run>();

/**
 * Sincroniza las listas de un grupo y sus items (push de cambios locales + pull de remotos). No hay dos a la vez,
 * pero si se pide una mientras otra está en curso, se encadena una segunda pasada: la primera pudo
 * empezar antes de guardar el último cambio local. La promesa devuelta incluye esa segunda pasada.
 */
export function syncGroup(groupId: string): Promise<void> {
  const cur = running.get(groupId);
  if (cur) { cur.again = true; return cur.promise; }
  const run: Run = { again: false, promise: undefined as unknown as Promise<void> };
  run.promise = (async () => {
    try {
      // Las listas después: el servidor puede recuperar o crear alguna al recibir los items
      do { run.again = false; await syncItems(groupId); await syncLists(groupId); } while (run.again);
    } finally {
      running.delete(groupId);
    }
  })();
  running.set(groupId, run);
  return run.promise;
}

async function syncItems(groupId: string) {
  const cursorKey = `cursor:${groupId}`;
  const since = (await db.meta.get(cursorKey))?.value ?? 0;
  const dirty = await db.items.where("[groupId+dirty]").equals([groupId, 1]).toArray();
  const changes = dirty.map(({ groupId: _g, dirty: _d, ...item }) => item);

  const res = await api.sync(groupId, { since, changes });

  await db.transaction("rw", db.items, db.meta, async () => {
    for (const remote of res.items) {
      const local = await db.items.get(remote.id);
      // Si el usuario lo editó mientras sincronizábamos, se conserva y se enviará en el próximo sync.
      if (local && local.dirty === 1 && local.updatedAt > remote.updatedAt) continue;
      await db.items.put({ ...remote, groupId, dirty: 0 });
    }
    await db.meta.put({ key: cursorKey, value: res.cursor });
  });
}

async function syncLists(groupId: string) {
  const cursorKey = `lcursor:${groupId}`;
  const since = (await db.meta.get(cursorKey))?.value ?? 0;
  const dirty = await db.lists.where("[groupId+dirty]").equals([groupId, 1]).toArray();
  const changes = dirty.map(({ groupId: _g, dirty: _d, ...l }) => l);

  const res = await api.syncLists(groupId, { since, changes });

  await db.transaction("rw", db.lists, db.meta, async () => {
    for (const remote of res.items) {
      const local = await db.lists.get(remote.id);
      if (local && local.dirty === 1 && local.updatedAt > remote.updatedAt) continue;
      await db.lists.put({ ...remote, groupId, dirty: 0 });
    }
    await db.meta.put({ key: cursorKey, value: res.cursor });
  });
}

// ---------- Mutaciones locales (offline-first) ----------
const now = () => Date.now();

export const addItem = ({ id: listId, groupId }: LocalList, name: string, quantity = "") =>
  db.items.add({
    id: crypto.randomUUID(), groupId, listId, name: name.trim(), quantity: quantity.trim(),
    checked: false, deleted: false, updatedAt: now(), position: now(), dirty: 1,
  });

export const updateItem = (id: string, patch: Partial<Pick<LocalItem, "name" | "quantity" | "checked" | "deleted" | "position">>) =>
  db.items.update(id, { ...patch, updatedAt: now(), dirty: 1 });

/** Crea una lista y devuelve su id. */
export const addList = (groupId: string, title: string) =>
  db.lists.add({ id: crypto.randomUUID(), groupId, title: title.trim(), createdAt: now(), deleted: false, updatedAt: now(), dirty: 1 });

export const renameList = (id: string, title: string) =>
  db.lists.update(id, { title: title.trim(), updatedAt: now(), dirty: 1 });

/** Borra la lista y todo lo que contiene. */
export const deleteList = (id: string) =>
  db.transaction("rw", db.lists, db.items, async () => {
    await db.items.where("listId").equals(id).filter((i) => !i.deleted).modify({ deleted: true, updatedAt: now(), dirty: 1 });
    await db.lists.update(id, { deleted: true, updatedAt: now(), dirty: 1 });
  });
