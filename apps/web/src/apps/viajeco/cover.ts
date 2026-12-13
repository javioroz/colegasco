import type { TripPhoto } from "@colegasco/shared";
import { api } from "../../api";
import { patchDoc } from "./sync";

/** Guarda una foto como portada del viaje (y avisa a Unsplash de que se usa, como exigen sus condiciones). */
export async function setCover(groupId: string, tripId: string, p: TripPhoto) {
  void api.trackTripPhoto(groupId, p.downloadLocation).catch(() => {});
  await patchDoc(tripId, { cover: { url: p.url, author: p.author, authorUrl: p.authorUrl } });
}

/** Busca una foto con el nombre del viaje y usa la primera como portada. Silencioso si no hay conexión o no está configurado. */
export async function autoCover(groupId: string, tripId: string, name: string): Promise<boolean> {
  try {
    const first = (await api.tripPhotos(groupId, name))[0];
    if (!first) return false;
    await setCover(groupId, tripId, first);
    return true;
  } catch {
    return false;
  }
}
