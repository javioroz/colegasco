import { z } from "zod";

// ViajesCo: viajes de un grupo. Todo (viaje, tareas, ideas, actividades y reservas) viaja como un
// "documento" genérico con el mismo esquema de sincronización que items/gastos/favores:
// LWW por `updatedAt`, borrado lógico y cursor `seq` del servidor.

export const TASK_LABELS = ["Transporte", "Alojamiento", "Reserva", "Visado", "Documento", "Actividad", "Otros"] as const;
export type TaskLabel = (typeof TASK_LABELS)[number];

export const BOOKING_TYPES = ["transporte", "alojamiento", "otros"] as const;
export type BookingType = (typeof BOOKING_TYPES)[number];

export const MAX_TRIP_DAYS = 120;
export const MAX_ATTACHMENTS = 5;
export const MAX_DAY_TITLE = 80;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const FILE_MIMES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"] as const;

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeStr = z.string().regex(/^(\d{2}:\d{2})?$/); // "" = sin hora
const dateTimeStr = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

/** Nº de días (inclusive) entre dos fechas YYYY-MM-DD. */
export function tripDays(start: string, end: string): number {
  const [y1, m1, d1] = start.split("-").map(Number);
  const [y2, m2, d2] = end.split("-").map(Number);
  return Math.round((Date.UTC(y2!, m2! - 1, d2!) - Date.UTC(y1!, m1! - 1, d1!)) / 86_400_000) + 1;
}

/** Lista de fechas YYYY-MM-DD del viaje. */
export function tripDates(start: string, end: string): string[] {
  const n = tripDays(start, end);
  const [y, m, d] = start.split("-").map(Number);
  return Array.from({ length: Math.max(0, n) }, (_, i) => new Date(Date.UTC(y!, m! - 1, d! + i)).toISOString().slice(0, 10));
}

/** Foto de portada de un viaje (Unsplash). La atribución al autor es obligatoria según sus condiciones. */
export const coverSchema = z.object({
  url: z.string().max(600).startsWith("https://images.unsplash.com/"),
  author: z.string().trim().max(100),
  authorUrl: z.string().max(300).startsWith("https://unsplash.com/"),
});
export type Cover = z.infer<typeof coverSchema>;

/** Resultado de una búsqueda de fotos (lo devuelve el servidor, que es quien tiene la clave de Unsplash). */
export interface TripPhoto extends Cover {
  id: string;
  thumb: string;
  /** Endpoint de Unsplash que hay que "tocar" cuando se elige la foto (sus condiciones lo exigen). */
  downloadLocation: string;
}

export const tripDataSchema = z
  .object({
    emoji: z.string().trim().min(1).max(16),
    name: z.string().trim().min(1).max(80),
    startDate: dateStr,
    endDate: dateStr,
    description: z.string().trim().max(2000),
    cover: coverSchema.nullable().default(null),
    /** Título opcional de cada día del itinerario ("Día de vuelo", "Día de playa"...), por fecha YYYY-MM-DD. */
    dayTitles: z.record(dateStr, z.string().trim().min(1).max(MAX_DAY_TITLE)).default({}),
  })
  .refine((t) => t.endDate >= t.startDate, { message: "la fecha de fin no puede ser anterior a la de inicio" })
  .refine((t) => tripDays(t.startDate, t.endDate) <= MAX_TRIP_DAYS, { message: `un viaje no puede durar más de ${MAX_TRIP_DAYS} días` })
  .refine((t) => Object.keys(t.dayTitles).length <= MAX_TRIP_DAYS * 2, { message: "demasiados títulos de día" });

export const taskDataSchema = z.object({
  title: z.string().trim().min(1).max(200),
  done: z.boolean(),
  /** id de miembro responsable */
  assignee: z.string().uuid().nullable(),
  label: z.enum(TASK_LABELS).nullable(),
  position: z.number().finite(),
});

const coord = (lim: number) => z.number().finite().min(-lim).max(lim).nullable().default(null);

export const ideaDataSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000),
  location: z.string().trim().max(200),
  /** Coordenadas de la ubicación elegida en el buscador (null = solo texto, sin mapa). */
  lat: coord(90),
  lng: coord(180),
});

export const activityDataSchema = z.object({
  day: dateStr,
  time: timeStr,
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000),
  location: z.string().trim().max(200),
  lat: coord(90),
  lng: coord(180),
  /** Orden manual dentro del día (menor = antes). */
  position: z.number().finite().default(0),
  /** idea de la que viene: mientras exista la actividad, la idea no se muestra en la lista de ideas */
  ideaId: z.string().uuid().nullable(),
});

export const attachmentSchema = z.object({
  id: z.string().uuid(),
  name: z.string().max(200),
  mime: z.enum(FILE_MIMES),
  size: z.number().int().nonnegative().max(MAX_FILE_BYTES),
});
export type Attachment = z.infer<typeof attachmentSchema>;

export const bookingDataSchema = z
  .object({
    type: z.enum(BOOKING_TYPES),
    title: z.string().trim().min(1).max(200),
    start: dateTimeStr,
    end: dateTimeStr,
    code: z.string().trim().max(100),
    provider: z.string().trim().max(200),
    description: z.string().trim().max(2000),
    attachments: z.array(attachmentSchema).max(MAX_ATTACHMENTS),
  })
  .refine((b) => b.end >= b.start, { message: "la fecha final no puede ser anterior a la inicial" });

const base = {
  id: z.string().uuid(),
  /** viaje al que pertenece (null en el propio viaje) */
  tripId: z.string().uuid().nullable(),
  deleted: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
};

export const tripDocSchema = z.discriminatedUnion("kind", [
  z.object({ ...base, kind: z.literal("trip"), data: tripDataSchema }),
  z.object({ ...base, kind: z.literal("task"), data: taskDataSchema }),
  z.object({ ...base, kind: z.literal("idea"), data: ideaDataSchema }),
  z.object({ ...base, kind: z.literal("activity"), data: activityDataSchema }),
  z.object({ ...base, kind: z.literal("booking"), data: bookingDataSchema }),
]);
export type TripDoc = z.infer<typeof tripDocSchema>;
export type TripDocKind = TripDoc["kind"];
export type TripDocOf<K extends TripDocKind> = Extract<TripDoc, { kind: K }>;
export type TripData = TripDocOf<"trip">["data"];
export type TaskData = TripDocOf<"task">["data"];
export type IdeaData = TripDocOf<"idea">["data"];
export type ActivityData = TripDocOf<"activity">["data"];
export type BookingData = TripDocOf<"booking">["data"];

export const tripSyncRequestSchema = z.object({
  since: z.number().int().nonnegative(),
  changes: z.array(tripDocSchema).max(500),
});
export type TripSyncRequest = z.infer<typeof tripSyncRequestSchema>;
export interface TripSyncResponse {
  items: TripDoc[];
  cursor: number;
}

/** Suma `n` días a una fecha YYYY-MM-DD. */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

// ---------- Exportar / importar el itinerario de un viaje ----------
// Solo viaje, ideas y actividades (no tareas ni reservas). Los días van relativos al inicio para poder
// importarlo con otras fechas. Sin ids de miembros ni de archivos: no revela nada del grupo de origen.
export const TRIP_EXPORT_FORMAT = "colegasco-trip";
/** Nombre que tenía el formato antes del cambio de marca: se sigue aceptando al importar. */
export const LEGACY_TRIP_EXPORT_FORMAT = "coperoco-trip";
export const tripExportSchema = z.object({
  format: z.enum([TRIP_EXPORT_FORMAT, LEGACY_TRIP_EXPORT_FORMAT]),
  version: z.literal(1),
  trip: z.object({
    emoji: z.string().trim().min(1).max(16),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(2000),
    /** nº de días del viaje */
    days: z.number().int().min(1).max(MAX_TRIP_DAYS),
  }),
  ideas: z.array(ideaDataSchema).max(500),
  /** Títulos de los días (opcional: los archivos antiguos no lo traen). */
  dayTitles: z
    .array(z.object({ dayIndex: z.number().int().min(0).max(MAX_TRIP_DAYS - 1), title: z.string().trim().min(1).max(MAX_DAY_TITLE) }))
    .max(MAX_TRIP_DAYS)
    .default([]),
  activities: z.array(activityDataSchema.omit({ day: true, ideaId: true }).extend({ dayIndex: z.number().int().min(0).max(MAX_TRIP_DAYS - 1) })).max(2000),
});
export type TripExport = z.infer<typeof tripExportSchema>;

// ---------- Auto-completar el itinerario con IA ----------
// El cliente envía el itinerario actual (mismo formato que la exportación) y recibe SOLO lo que hay que añadir.
export const MAX_PLAN_ACTIVITIES = 400;
export const MAX_PLAN_IDEAS = 30;
export const planActivitySchema = activityDataSchema
  .pick({ time: true, title: true, description: true, location: true, lat: true, lng: true })
  .extend({ dayIndex: z.number().int().min(0).max(MAX_TRIP_DAYS - 1) });
export const planIdeaSchema = ideaDataSchema.pick({ title: true, description: true, location: true, lat: true, lng: true });
export const planDayTitleSchema = z.object({ dayIndex: z.number().int().min(0).max(MAX_TRIP_DAYS - 1), title: z.string().trim().min(1).max(MAX_DAY_TITLE) });
export const tripPlanSchema = z.object({
  activities: z.array(planActivitySchema).max(MAX_PLAN_ACTIVITIES),
  ideas: z.array(planIdeaSchema).max(MAX_PLAN_IDEAS),
  /** Títulos propuestos solo para los días que no tenían uno. */
  dayTitles: z.array(planDayTitleSchema).max(MAX_TRIP_DAYS),
});
export type TripPlan = z.infer<typeof tripPlanSchema>;
