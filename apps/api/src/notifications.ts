import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { notificationPrefsSchema, pushSubscriptionSchema, type NotificationPrefs, type NotifyKind, type PushPayload } from "@colegasco/shared";
import { bearer, sha256 } from "./auth.js";
import { pool } from "./db.js";
import { assertSafeUrl, safePost, UnsafeUrlError } from "./netguard.js";
import { expensesText, favorsText, itemsText, type AddedExpense, type AddedFavor, type AddedItem } from "./notifyText.js";

/**
 * Notificaciones push: cuando alguien añade un gasto, un favor o algo a una lista, se avisa al resto del grupo.
 *
 * Se espera un poco antes de enviar para juntar lo que una persona añade seguido en un único aviso (las listas
 * se rellenan de uno en uno). El texto se lee de la base de datos al enviar: lo que se corrige o se borra
 * en ese margen sale ya corregido. La espera es en memoria: si la API se reinicia justo entonces, ese aviso se pierde.
 */
const DELAY_MS: Record<NotifyKind, number> = { gastoco: 5_000, favorco: 5_000, cestaco: 20_000 };
const MAX_WAIT_MS = 120_000;
const MAX_BODY = 400; // caracteres: los servicios push rechazan mensajes de más de 4 KB
/** Cuánto guarda el servicio push un aviso si el móvil está apagado o sin conexión. */
const TTL_SECONDS = 24 * 3600;

let vapid: { subject: string; publicKey: string; privateKey: string } | null = null;

/** Carga las claves VAPID o las crea la primera vez. Llamar tras las migraciones. */
export async function initPush() {
  const k = generateVAPIDKeys();
  await pool.query("INSERT INTO push_vapid (public_key, private_key) VALUES ($1, $2) ON CONFLICT DO NOTHING", [k.publicKey, k.privateKey]);
  const { rows } = await pool.query("SELECT public_key, private_key FROM push_vapid");
  // Los servicios push exigen un contacto del responsable del servidor (una URL https o un correo)
  vapid = { subject: `https://${process.env.DOMAIN || "colegasco.com"}`, publicKey: rows[0].public_key, privateKey: rows[0].private_key };
}

interface Pending { ids: Set<string>; since: number; timer: NodeJS.Timeout }
const pending = new Map<string, Pending>();

/** Programa el aviso de lo que `userId` acaba de añadir al grupo. No espera ni lanza errores. */
export function notifyAdded(log: FastifyBaseLogger, kind: NotifyKind, groupId: string, userId: string, ids: string[]) {
  if (!ids.length) return;
  const key = `${kind}:${groupId}:${userId}`;
  const cur = pending.get(key);
  if (cur) clearTimeout(cur.timer);
  const since = cur?.since ?? Date.now();
  const all = cur?.ids ?? new Set<string>();
  for (const id of ids) all.add(id);
  const wait = Math.max(0, Math.min(DELAY_MS[kind], since + MAX_WAIT_MS - Date.now()));
  const timer = setTimeout(() => {
    pending.delete(key);
    send(log, kind, groupId, userId, [...all]).catch((err) => log.error({ err }, "no se pudo enviar la notificación"));
  }, wait);
  timer.unref();
  pending.set(key, { ids: all, since, timer });
}

async function send(log: FastifyBaseLogger, kind: NotifyKind, groupId: string, userId: string, ids: string[]) {
  // Resto de cuentas del grupo con algún dispositivo activado, salvo quien silenció este tipo o archivó el grupo
  const { rows: subs } = await pool.query(
    `SELECT s.endpoint, s.p256dh, s.auth FROM push_subscriptions s
     JOIN memberships m ON m.user_id = s.user_id AND m.group_id = $1
     JOIN users u ON u.id = s.user_id
     WHERE s.user_id <> $2 AND NOT m.archived AND NOT ($3 = ANY(u.notify_off))`,
    [groupId, userId, kind],
  );
  if (!subs.length) return;

  const group = (await pool.query("SELECT name, emoji FROM groups WHERE id = $1", [groupId])).rows[0];
  if (!group) return;
  const members = (await pool.query("SELECT id, name, user_id FROM memberships WHERE group_id = $1", [groupId])).rows as { id: string; name: string; user_id: string | null }[];
  const author = members.find((m) => m.user_id === userId);
  if (!author) return; // salió del grupo entretanto
  const names = new Map(members.map((m) => [m.id, m.name]));

  const text = await describe(kind, groupId, ids, author, names);
  if (!text) return; // ya lo ha borrado
  const chars = [...text];
  const body = chars.length > MAX_BODY ? `${chars.slice(0, MAX_BODY).join("")}…` : text;
  const payload = JSON.stringify({ title: `${group.emoji} ${group.name}`, body, url: `/g/${groupId}/${kind}` } satisfies PushPayload);
  await Promise.all(subs.map((s) => push(log, s, payload)));
}

async function describe(kind: NotifyKind, groupId: string, ids: string[], author: { id: string; name: string }, names: Map<string, string>) {
  if (kind === "gastoco") {
    const { rows } = await pool.query(
      `SELECT description, amount_cents AS "amountCents", category, paid_by AS "paidBy", shared_by AS "sharedBy"
       FROM expenses WHERE group_id = $1 AND id = ANY($2::uuid[]) AND NOT deleted ORDER BY created_at`, [groupId, ids]);
    return expensesText(author.name, rows as AddedExpense[], names);
  }
  if (kind === "favorco") {
    const { rows } = await pool.query(
      `SELECT description, score, made_by AS "madeBy"
       FROM favors WHERE group_id = $1 AND id = ANY($2::uuid[]) AND NOT deleted ORDER BY created_at`, [groupId, ids]);
    return favorsText(author, rows as AddedFavor[], names);
  }
  const { rows } = await pool.query(
    `SELECT i.name, i.quantity, l.title AS list FROM items i JOIN lists l ON l.group_id = i.group_id AND l.id = i.list_id
     WHERE i.group_id = $1 AND i.id = ANY($2::uuid[]) AND NOT i.deleted AND NOT i.checked AND NOT l.deleted
     ORDER BY l.created_at, l.id, i.position`, [groupId, ids]);
  return itemsText(author.name, rows as AddedItem[]);
}

async function push(log: FastifyBaseLogger, sub: { endpoint: string; p256dh: string; auth: string }, payload: string) {
  const host = URL.canParse(sub.endpoint) ? new URL(sub.endpoint).host : "?"; // el endpoint completo es secreto: no va al log
  try {
    const r = generateRequestDetails({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
      vapidDetails: vapid!, TTL: TTL_SECONDS,
    });
    // safePost y no el sendNotification de web-push: el endpoint lo envía el cliente, así que hay que protegerse del SSRF
    const res = await safePost(sub.endpoint, r.headers as Record<string, string>, r.body, { timeoutMs: 10_000 });
    if (res.status === 404 || res.status === 410) {
      // el navegador dio de baja la suscripción (app desinstalada, permiso retirado…)
      await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1", [sub.endpoint]);
    } else if (res.status >= 300) {
      log.warn({ host, status: res.status, body: res.text.slice(0, 300) }, "el servicio push rechazó la notificación");
    }
  } catch (e) {
    log.warn({ host, error: (e as Error).message }, "no se pudo contactar con el servicio push");
  }
}

/** Rutas de las notificaciones. Se registran dentro del ámbito autenticado (req.user disponible). */
export async function notificationRoutes(app: FastifyInstance) {
  app.get("/push/key", async () => ({ publicKey: vapid!.publicKey }));

  // Activar en este dispositivo (idempotente: la app lo repite al abrirse por si el navegador cambió la suscripción)
  app.put("/me/push", async (req, reply) => {
    const { endpoint, keys } = pushSubscriptionSchema.parse(req.body);
    try { assertSafeUrl(endpoint); } catch (e) {
      if (e instanceof UnsafeUrlError) return reply.code(400).send({ error: "suscripción push no válida" });
      throw e;
    }
    const session = sha256(bearer(req)!);
    // El mismo navegador con otra sesión: el dispositivo pasa a la sesión actual
    await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND session_hash <> $2", [endpoint, session]);
    await pool.query(
      `INSERT INTO push_subscriptions (session_hash, user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (session_hash) DO UPDATE SET endpoint = EXCLUDED.endpoint, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [session, req.user.id, endpoint, keys.p256dh, keys.auth],
    );
    return { ok: true };
  });

  app.delete("/me/push", async (req) => {
    await pool.query("DELETE FROM push_subscriptions WHERE session_hash = $1", [sha256(bearer(req)!)]);
    return { ok: true };
  });

  app.get("/me/notifications", async (req) => {
    const { rows } = await pool.query("SELECT notify_off AS off FROM users WHERE id = $1", [req.user.id]);
    return rows[0] as NotificationPrefs;
  });

  app.put("/me/notifications", async (req) => {
    const { off } = notificationPrefsSchema.parse(req.body);
    await pool.query("UPDATE users SET notify_off = $2 WHERE id = $1", [req.user.id, [...new Set(off)]]);
    return { off } satisfies NotificationPrefs;
  });
}
