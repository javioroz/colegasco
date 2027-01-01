import type { Group } from "@colegasco/shared";
import { api } from "./api";
import { db } from "./db";

/** Refresca la lista local de grupos (de todas las apps) desde el servidor. Lanza si no hay red. */
export async function refreshGroups() {
  const groups = await api.groups();
  await db.transaction("rw", [db.groups, db.items, db.lists, db.expenses, db.favors, db.tripDocs, db.counters, db.counterOps, db.members, db.meta], async () => {
    const keep = new Set(groups.map((g) => g.id));
    for (const g of await db.groups.toArray()) {
      if (!keep.has(g.id)) {
        await db.groups.delete(g.id);
        await db.items.where("groupId").equals(g.id).delete();
        await db.lists.where("groupId").equals(g.id).delete();
        await db.expenses.where("groupId").equals(g.id).delete();
        await db.favors.where("groupId").equals(g.id).delete();
        await db.tripDocs.where("groupId").equals(g.id).delete();
        await db.counters.where("groupId").equals(g.id).delete();
        await db.counterOps.where("groupId").equals(g.id).delete();
        await db.members.where("groupId").equals(g.id).delete();
        await db.meta.delete(`cursor:${g.id}`);
        await db.meta.delete(`lcursor:${g.id}`);
        await db.meta.delete(`xcursor:${g.id}`);
        await db.meta.delete(`fcursor:${g.id}`);
        await db.meta.delete(`tcursor:${g.id}`);
        await db.meta.delete(`ccursor:${g.id}`);
      }
    }
    await db.groups.bulkPut(groups);
  });
}

/** Mis grupos en el orden elegido; los recién creados (sin posición) van al final. */
export const sortGroups = <T extends Group>(groups: T[]) =>
  [...groups].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.name.localeCompare(b.name, "es"));
