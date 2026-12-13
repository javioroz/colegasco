import type { LDoc } from "../../db";

/** Orden manual: posición fraccional entre dos vecinos (como la cesta). */
export function positionBetween(before?: number, after?: number) {
  if (before !== undefined && after !== undefined) return (before + after) / 2;
  if (before !== undefined) return before + 1;
  if (after !== undefined) return after - 1;
  return Date.now();
}

export const byPosition = (a: LDoc<"activity">, b: LDoc<"activity">) =>
  (a.data.position ?? 0) - (b.data.position ?? 0) || a.id.localeCompare(b.id);

/** Posición para una actividad nueva en un día: con hora, antes de la primera que tenga una hora posterior; si no, al final. */
export function newActivityPosition(dayList: LDoc<"activity">[], time: string) {
  const list = [...dayList].sort(byPosition);
  const idx = time ? list.findIndex((a) => a.data.time && a.data.time > time) : -1;
  if (idx < 0) return positionBetween(list.at(-1)?.data.position);
  return positionBetween(list[idx - 1]?.data.position, list[idx]!.data.position);
}
