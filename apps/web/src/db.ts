import Dexie, { type Table } from "dexie";
import { DEFAULT_LIST_TITLE } from "@colegasco/shared";
import type { Counter, CounterOp, Expense, Favor, Group, Item, List, Note, TripDoc, TripDocKind, TripDocOf } from "@colegasco/shared";

/** Item local: dirty=1 => hay cambios pendientes de enviar al servidor. */
export interface LocalItem extends Item {
  groupId: string;
  dirty: 0 | 1; // 0/1 (IndexedDB no indexa booleanos)
}
/** Lista local (NotasCo), con la misma semántica de `dirty`. */
export interface LocalList extends List {
  groupId: string;
  dirty: 0 | 1;
}
/** Nota local (NotasCo), con la misma semántica de `dirty`. */
export interface LocalNote extends Note {
  groupId: string;
  dirty: 0 | 1;
}
/** Gasto local (GastosCo), con la misma semántica de `dirty`. */
export interface LocalExpense extends Expense {
  groupId: string;
  dirty: 0 | 1;
}
/** Favor local (FavoresCo), con la misma semántica de `dirty`. */
export interface LocalFavor extends Favor {
  groupId: string;
  dirty: 0 | 1;
}
/** Documento de ViajesCo (viaje, tarea, idea, actividad, reserva), con la misma semántica de `dirty`. */
export type LocalTripDoc = TripDoc & { groupId: string; dirty: 0 | 1 };
export type LDoc<K extends TripDocKind> = TripDocOf<K> & { groupId: string; dirty: 0 | 1 };
/** Contador local (ContadoresCo), con la misma semántica de `dirty`. `values` es lo último que confirmó el servidor. */
export interface LocalCounter extends Counter {
  groupId: string;
  dirty: 0 | 1;
}
/** Pulsaciones de − / + aún sin confirmar. sent=1 => ya se intentó enviar y no se puede modificar (solo reintentar). */
export interface LocalCounterOp extends CounterOp {
  groupId: string;
  sent: 0 | 1;
}
/** Miembro cacheado para poder mostrar nombres sin conexión. `active=0` => ya no pertenece al grupo. */
export interface LocalMember {
  groupId: string;
  id: string;
  name: string;
  userId: string | null; // cuenta que lo ha reclamado
  role: "owner" | "member";
  active: 0 | 1;
}
export interface Meta {
  key: string; // p.ej. "cursor:<groupId>"
  value: number;
}

class ColegasCoDB extends Dexie {
  groups!: Table<Group, string>;
  items!: Table<LocalItem, string>;
  lists!: Table<LocalList, string>;
  expenses!: Table<LocalExpense, string>;
  favors!: Table<LocalFavor, string>;
  notes!: Table<LocalNote, string>;
  tripDocs!: Table<LocalTripDoc, string>;
  counters!: Table<LocalCounter, string>;
  counterOps!: Table<LocalCounterOp, string>;
  members!: Table<LocalMember, [string, string]>;
  meta!: Table<Meta, string>;
  constructor() {
    super("colegasco");
    const stores = { groups: "id, app", items: "id, groupId, [groupId+dirty]", meta: "key" };
    this.version(1).stores(stores);
    // v2: orden manual. Los items existentes toman su fecha como posición.
    this.version(2).stores(stores).upgrade((tx) =>
      tx.table("items").toCollection().modify((i) => { i.position ??= i.updatedAt; }));
    // v3: GastosCo
    this.version(3).stores({
      expenses: "id, groupId, [groupId+dirty]",
      members: "[groupId+id], groupId",
    });
    // v4: FavoresCo
    this.version(4).stores({ favors: "id, groupId, [groupId+dirty]" });
    // v5: los grupos ya no tienen app. Los datos locales de la versión anterior son incompatibles: se descartan.
    this.version(5).stores({ groups: "id" }).upgrade(async (tx) => {
      await Promise.all(["groups", "items", "expenses", "favors", "members", "meta"].map((t) => tx.table(t).clear()));
    });
    // v6: los miembros pasan a tener nombre propio y cuenta opcional; se vuelven a descargar.
    this.version(6).stores({}).upgrade((tx) => tx.table("members").clear());
    // v7: ViajesCo
    this.version(7).stores({ tripDocs: "id, groupId, kind, tripId, [groupId+dirty]" });
    // v8: notas de NotasCo
    this.version(8).stores({ notes: "id, groupId, [groupId+dirty]" });
    // v9: un favor lo hacen varias personas (madeBy pasa a lista) y ya no guarda a quién afecta
    this.version(9).stores({}).upgrade((tx) =>
      tx.table("favors").toCollection().modify((f) => {
        if (typeof f.madeBy === "string") f.madeBy = [f.madeBy];
        delete f.affected;
      }));
    // v10: ContadoresCo
    this.version(10).stores({ counters: "id, groupId, [groupId+dirty]", counterOps: "id, groupId, counterId" });
    // v11: varias listas por grupo. Los items que había pasan a la lista original (id = id del grupo), igual que en el
    // servidor (007_listas.sql); se crea también aquí para que se vean sin esperar a tener conexión.
    this.version(11).stores({ items: "id, groupId, listId, [groupId+dirty]", lists: "id, groupId, [groupId+dirty]" }).upgrade(async (tx) => {
      const used = new Set<string>();
      await tx.table("items").toCollection().modify((i) => { i.listId ??= i.groupId; if (!i.deleted) used.add(i.groupId); });
      await tx.table("lists").bulkPut([...used].map((groupId) =>
        ({ id: groupId, groupId, title: DEFAULT_LIST_TITLE, createdAt: 0, deleted: false, updatedAt: 0, dirty: 0 })));
    });
  }
}

export const db = new ColegasCoDB();

export async function clearLocalData() {
  await Promise.all([db.groups.clear(), db.items.clear(), db.lists.clear(), db.expenses.clear(), db.favors.clear(), db.notes.clear(), db.tripDocs.clear(), db.counters.clear(), db.counterOps.clear(), db.members.clear(), db.meta.clear()]);
}
