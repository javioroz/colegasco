import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useMemo } from "react";
import { api } from "./api";
import { useAuth } from "./auth";
import { db } from "./db";

/** Cachea los miembros del grupo (nombres sin conexión). Los que ya no están quedan como inactivos. */
export async function refreshMembers(groupId: string) {
  const list = await api.members(groupId);
  await saveMembers(groupId, list);
}

export async function saveMembers(groupId: string, list: { id: string; name: string; userId: string | null; role: "owner" | "member" }[]) {
  await db.transaction("rw", db.members, async () => {
    const current = new Set(list.map((m) => m.id));
    await db.members.where("groupId").equals(groupId).modify((m) => { if (!current.has(m.id)) m.active = 0; });
    await db.members.bulkPut(list.map((m) => ({ groupId, id: m.id, name: m.name, userId: m.userId, role: m.role, active: 1 as const })));
  });
}

/** Id de miembro (en este grupo) de la cuenta actual, o undefined si aún no se conoce. */
export function useMe(groupId: string): string | undefined {
  const { session } = useAuth();
  const uid = session?.user.id;
  return useLiveQuery(
    async () => (await db.members.where("groupId").equals(groupId).filter((m) => m.active === 1 && m.userId === uid).first())?.id,
    [groupId, uid],
  );
}

/** Orden alfabético por el nombre en el grupo (sin distinguir tildes ni mayúsculas: Álvaro va antes que Asensio). */
export const compareNames = new Intl.Collator("es", { sensitivity: "base", numeric: true }).compare;
export const sortByName = <T extends { name: string }>(list: T[]) => [...list].sort((a, b) => compareNames(a.name, b.name));

/** Miembros activos del grupo (por orden alfabético) + función para obtener el nombre (también de ex-miembros). */
export function useGroupMembers(groupId: string) {
  const rows = useLiveQuery(() => db.members.where("groupId").equals(groupId).toArray(), [groupId]);
  const members = useMemo(() => sortByName((rows ?? []).filter((m) => m.active === 1)), [rows]);
  const names = useMemo(() => new Map((rows ?? []).map((m) => [m.id, m.name])), [rows]);
  const nameOf = useCallback((id: string) => names.get(id) ?? "Ex-miembro", [names]);
  return { members, nameOf };
}
