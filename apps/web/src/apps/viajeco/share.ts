import { TRIP_EXPORT_FORMAT, tripDays, type TripExport } from "@colegasco/shared";
import type { LDoc } from "../../db";

/** Itinerario exportable: viaje + ideas pendientes + actividades. Sin tareas ni reservas. */
export function buildExport(trip: LDoc<"trip">, ideas: LDoc<"idea">[], activities: LDoc<"activity">[]): TripExport {
  const t = trip.data;
  return {
    format: TRIP_EXPORT_FORMAT,
    version: 1,
    trip: { emoji: t.emoji, name: t.name, description: t.description, days: tripDays(t.startDate, t.endDate) },
    dayTitles: Object.entries(t.dayTitles ?? {})
      .map(([day, title]) => ({ dayIndex: tripDays(t.startDate, day) - 1, title }))
      .filter(({ dayIndex }) => dayIndex >= 0 && dayIndex < tripDays(t.startDate, t.endDate))
      .sort((x, y) => x.dayIndex - y.dayIndex),
    ideas: ideas.map((i) => ({ title: i.data.title, description: i.data.description, location: i.data.location, lat: i.data.lat ?? null, lng: i.data.lng ?? null })),
    activities: activities
      .map((a) => ({ a, dayIndex: tripDays(t.startDate, a.data.day) - 1 }))
      .filter(({ dayIndex }) => dayIndex >= 0 && dayIndex < tripDays(t.startDate, t.endDate)) // las "fuera de fechas" no se exportan
      .sort((x, y) => x.dayIndex - y.dayIndex || (x.a.data.position ?? 0) - (y.a.data.position ?? 0))
      .map(({ a, dayIndex }) => ({
        dayIndex, time: a.data.time, title: a.data.title, description: a.data.description, location: a.data.location,
        lat: a.data.lat ?? null, lng: a.data.lng ?? null, position: a.data.position ?? 0,
      })),
  };
}

const fileName = (name: string) => `${name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "viaje"}.colegasco.json`;
const makeFile = (data: TripExport) => new File([JSON.stringify(data, null, 2)], fileName(data.trip.name), { type: "application/json" });

export function downloadExport(data: TripExport) {
  const file = makeFile(data);
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Abre el menú de compartir del sistema con el archivo (móvil). Devuelve false si no está disponible. */
export async function shareExport(data: TripExport): Promise<boolean> {
  const file = makeFile(data);
  if (!navigator.canShare?.({ files: [file] })) return false;
  try { await navigator.share({ files: [file], title: data.trip.name }); } catch { /* cancelado */ }
  return true;
}
