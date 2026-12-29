import { z } from "zod";

// ---------- Notificaciones push ----------
/** Tipos de aviso; coinciden con el id de la app en la que se añade algo. */
export const NOTIFY_KINDS = ["gastoco", "favorco", "cestaco"] as const;
export const notifyKindSchema = z.enum(NOTIFY_KINDS);
export type NotifyKind = z.infer<typeof notifyKindSchema>;

const base64url = z.string().regex(/^[A-Za-z0-9_-]+=*$/);
/** Lo que devuelve PushSubscription.toJSON() en el navegador. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: base64url.min(86).max(90), auth: base64url.min(22).max(24) }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

/** Preferencias de la cuenta (valen para todos sus dispositivos). */
export const notificationPrefsSchema = z.object({ off: z.array(notifyKindSchema).max(NOTIFY_KINDS.length) });
export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;

/** Contenido del aviso que recibe el service worker (apps/web/public/push-sw.js). */
export interface PushPayload {
  title: string;
  body: string;
  /** Ruta de la app que se abre al tocarlo. */
  url: string;
}
