import { z } from "zod";

// ---------- ContadoresCo: contadores compartidos + sincronización ----------
// La ficha del contador (título, tipo, valor inicial…) sigue el esquema de siempre: LWW por `updatedAt` y borrado lógico.
// El valor NO: si fuese LWW, dos personas pulsando + a la vez contarían como una. Cada pulsación viaja como un
// incremento (`CounterOp`) con id propio; el servidor los suma y descarta los que ya había aplicado (reintentos).

/** Clave de `values` y `member` de los incrementos en un contador simple. */
export const SINGLE = "";
export const MAX_COUNTER_VALUE = 1_000_000_000;
const MAX_DELTA = 1_000_000;

/** Colores de tarjeta. "default" = el del tema (blanco en claro, gris oscuro en oscuro). */
export const COUNTER_COLORS = ["default", "lila", "indigo", "celeste", "menta", "lima", "ambar", "melocoton", "rosa"] as const;
export type CounterColor = (typeof COUNTER_COLORS)[number];

export const counterSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(100),
  /** "single": un número común; "members": un número por persona. No cambia tras crearlo. */
  kind: z.enum(["single", "members"]),
  /** Personas que cuentan (solo "members"). Vacío = todos los miembros del grupo, también los que entren después. */
  members: z.array(z.string().uuid()).max(100).refine((a) => new Set(a).size === a.length, "duplicados"),
  /** Valor de partida, y al que se vuelve al reiniciar. */
  initial: z.number().int().min(-MAX_DELTA).max(MAX_DELTA),
  /** Partida actual: reiniciar es pasar a la siguiente. Solo crece, así que reiniciar dos veces a la vez cuenta como una. */
  round: z.number().int().min(0).max(MAX_COUNTER_VALUE),
  createdAt: z.number().int().nonnegative(),
  // `color` y `position` opcionales: clientes antiguos (PWA en caché) no los envían y se conservan los del servidor.
  color: z.enum(COUNTER_COLORS).nullish(),
  /** Orden manual de las tarjetas. Sin él, se usa `createdAt`. */
  position: z.number().finite().nullish(),
  deleted: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
});
/** Suma acumulada en la partida actual, por persona (o en `SINGLE`), sin contar `initial`. */
export type CounterValues = Record<string, number>;
export type Counter = z.infer<typeof counterSchema> & { values: CounterValues };

export const counterOpSchema = z.object({
  id: z.string().uuid(),
  counterId: z.string().uuid(),
  member: z.union([z.string().uuid(), z.literal(SINGLE)]),
  delta: z.number().int().min(-MAX_DELTA).max(MAX_DELTA),
  /** Partida en la que se pulsó: si entretanto se reinició el contador, el incremento se ignora. */
  round: z.number().int().min(0).max(MAX_COUNTER_VALUE),
});
export type CounterOp = z.infer<typeof counterOpSchema>;

export const COUNTER_SYNC_MAX = 500;
export const counterSyncRequestSchema = z.object({
  since: z.number().int().nonnegative(),
  changes: z.array(counterSchema).max(COUNTER_SYNC_MAX),
  ops: z.array(counterOpSchema).max(COUNTER_SYNC_MAX),
});
export type CounterSyncRequest = z.infer<typeof counterSyncRequestSchema>;
export interface CounterSyncResponse {
  items: Counter[];
  cursor: number;
}

type CounterState = Pick<Counter, "id" | "kind" | "round" | "values">;

/** Suma los incrementos que corresponden a la partida actual del contador. Devuelve un objeto nuevo. */
export function applyCounterOps(c: CounterState, ops: Omit<CounterOp, "id">[]): CounterValues {
  const values = { ...c.values };
  for (const op of ops) {
    if (op.counterId !== c.id || op.round !== c.round || (op.member === SINGLE) !== (c.kind === "single")) continue;
    const next = (values[op.member] ?? 0) + op.delta;
    values[op.member] = Math.max(-MAX_COUNTER_VALUE, Math.min(MAX_COUNTER_VALUE, next));
  }
  return values;
}

/** Personas que van en cabeza: el valor más alto, siempre que no estén todos empatados. */
export function counterLeaders(scores: { id: string; value: number }[]): Set<string> {
  const max = Math.max(...scores.map((s) => s.value));
  const top = scores.filter((s) => s.value === max);
  return new Set(top.length < scores.length ? top.map((s) => s.id) : []);
}
