import { api, ApiError, isNetworkError } from "./api";
import { isStandalone } from "./components/InstallGuide";

/** Recuerda que se activaron en este dispositivo, para renovar la suscripción si el navegador la pierde. */
const ENABLED_KEY = "colegasco:push";

export type PushStatus =
  | "on" | "off"
  | "denied" // bloqueadas en los ajustes del navegador
  | "install" // iPhone/iPad: solo con la app instalada
  | "unsupported";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function currentSubscription() {
  const reg = await navigator.serviceWorker?.getRegistration();
  return (await reg?.pushManager?.getSubscription()) ?? null;
}

export async function pushStatus(): Promise<PushStatus> {
  if (!supported()) return isIos() && !isStandalone() ? "install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" && localStorage.getItem(ENABLED_KEY) && (await currentSubscription()) ? "on" : "off";
}

const toBytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sameKey = (a: ArrayBuffer | null, b: Uint8Array) => {
  const x = a && new Uint8Array(a);
  return !!x && x.length === b.length && x.every((v, i) => v === b[i]);
};

/** Suscribe este dispositivo (o reutiliza su suscripción) y la guarda en el servidor. */
async function subscribe() {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error("La app aún se está preparando. Recarga la página e inténtalo de nuevo.");
  const key = toBytes((await api.pushKey()).publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = sub.toJSON();
  await api.savePush({ endpoint: endpoint!, keys: { p256dh: keys!.p256dh!, auth: keys!.auth! } });
}

/** Activar en este dispositivo. Hay que llamarla desde un toque del usuario (el navegador pide permiso). */
export async function enablePush(): Promise<PushStatus> {
  if ((await Notification.requestPermission()) !== "granted") return pushStatus();
  await subscribe();
  localStorage.setItem(ENABLED_KEY, "1");
  return "on";
}

/** Desactivar en este dispositivo. Es una decisión suya: no se le vuelve a proponer. */
export async function disablePush(userId: string) {
  markPushAsked(userId);
  await api.deletePush();
  await forgetPush();
}

/** Baja local, sin avisar al servidor (al cerrar sesión ya la borra él). Nunca falla. */
export async function forgetPush() {
  localStorage.removeItem(ENABLED_KEY);
  try { await (await currentSubscription())?.unsubscribe(); } catch { /* sin soporte o sin red */ }
}

/** Al abrir la app: el navegador puede haber cambiado o perdido la suscripción. */
export async function refreshPush() {
  if (!localStorage.getItem(ENABLED_KEY) || !supported() || Notification.permission !== "granted") return;
  try { await subscribe(); } catch { /* sin red: se reintenta la próxima vez */ }
}

// ---------- Propuesta de activarlas al entrar ----------
// Por usuario y dispositivo. No se marca al activarlas: cerrar sesión las quita, y al volver a entrar hay que proponerlas de nuevo.
const askedKey = (userId: string) => `colegasco:push-asked:${userId}`;
export const markPushAsked = (userId: string) => { try { localStorage.setItem(askedKey(userId), "1"); } catch { /* sin almacenamiento */ } };

/** true si se pueden activar aquí y no ha dicho ya que no. Espera al service worker, que hace falta para suscribirse. */
export async function shouldOfferPush(userId: string) {
  if (!supported() || localStorage.getItem(askedKey(userId))) return false;
  await navigator.serviceWorker.ready;
  return (await pushStatus()) === "off";
}

export function pushErrorText(e: unknown) {
  if (!navigator.onLine || (e instanceof TypeError && isNetworkError(e))) return "Necesitas conexión para cambiar las notificaciones";
  return e instanceof ApiError ? e.message : `No se han podido activar. ${e instanceof Error ? e.message : ""}`;
}
