import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { FILE_MIMES, MAX_FILE_BYTES, tripExportSchema, tripSyncRequestSchema, type TripDoc, type TripPhoto, type TripSyncResponse } from "@colegasco/shared";
import { bearer, requireMember } from "./auth.js";
import { pool } from "./db.js";
import { LlmError, planTrip } from "./llm.js";
import { decryptSecret } from "./secrets.js";

const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY;
const UTM = "utm_source=colegasco&utm_medium=referral";
const photoCache = new Map<string, { at: number; photos: TripPhoto[] }>();
const PHOTO_TTL_MS = 6 * 3600 * 1000; // la API gratuita de Unsplash solo permite 50 peticiones/hora

const idParam = z.object({ id: z.string().uuid() });

/** Rutas de ViajesCo. Se registran dentro del ámbito autenticado (req.user disponible). */
export async function viajecoRoutes(app: FastifyInstance) {
  // ---------- Sincronización de documentos del viaje ----------
  app.post("/groups/:id/trips/sync", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { since, changes } = tripSyncRequestSchema.parse(req.body);
    if (!(await requireMember(req, reply, id))) return;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`trips:${id}`]);

      for (const c of changes) {
        // LWW; un documento no puede cambiar de grupo ni de tipo
        await client.query(
          `INSERT INTO trip_docs (id, group_id, kind, trip_id, data, deleted, updated_at)
           VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)
           ON CONFLICT (id) DO UPDATE SET
             trip_id = EXCLUDED.trip_id, data = EXCLUDED.data, deleted = EXCLUDED.deleted,
             updated_at = EXCLUDED.updated_at, seq = nextval('trip_docs_seq'), changed_at = now()
           WHERE trip_docs.group_id = EXCLUDED.group_id AND trip_docs.kind = EXCLUDED.kind AND trip_docs.updated_at < EXCLUDED.updated_at`,
          [c.id, id, c.kind, c.tripId, JSON.stringify(c.data), c.deleted, c.updatedAt],
        );
      }

      const { rows } = await client.query(
        `SELECT id, kind, trip_id AS "tripId", data, deleted, updated_at AS "updatedAt", seq
         FROM trip_docs WHERE group_id = $1 AND (seq > $2 OR id = ANY($3::uuid[])) ORDER BY seq`,
        [id, since, changes.map((c) => c.id)],
      );
      await client.query("COMMIT");

      const cursor = rows.reduce((m, r) => Math.max(m, r.seq as number), since);
      const items = rows.map(({ seq: _seq, ...d }) => d) as TripDoc[];
      const res: TripSyncResponse = { items, cursor };
      return res;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });

  // ---------- Auto-completar el itinerario con la IA del grupo ----------
  // Devuelve solo lo que hay que añadir; el cliente lo crea con el mismo sync local-first que el resto.
  // Límite por sesión: cada llamada gasta la cuota de la API del creador del grupo.
  app.post("/groups/:id/trips/plan", {
    config: { rateLimit: { max: 10, timeWindow: "1 hour", keyGenerator: (req: import("fastify").FastifyRequest) => bearer(req) ?? req.ip } },
    bodyLimit: 1_000_000,
  }, async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const trip = tripExportSchema.parse(req.body);
    if (!(await requireMember(req, reply, id))) return;

    const cfgRow = (await pool.query("SELECT endpoint, model, api_key_enc FROM group_llm WHERE group_id = $1", [id])).rows[0];
    if (!cfgRow) return reply.code(400).send({ error: "Este grupo no tiene la IA configurada" });
    const apiKey = decryptSecret(cfgRow.api_key_enc);
    if (!apiKey) return reply.code(400).send({ error: "No se pudo descifrar la clave de la IA. El creador debe volver a guardarla." });

    try {
      return await planTrip({ endpoint: cfgRow.endpoint, model: cfgRow.model, apiKey }, trip);
    } catch (e) {
      if (e instanceof LlmError) return reply.code(502).send({ error: e.message });
      throw e;
    }
  });

  // ---------- Fotos de portada (Unsplash) ----------
  // La clave vive solo en el servidor. El cliente recibe URLs de images.unsplash.com y las enlaza directamente.
  app.get("/groups/:id/trip-photos", {
    config: { rateLimit: { max: 30, timeWindow: "1 hour", keyGenerator: (req: import("fastify").FastifyRequest) => bearer(req) ?? req.ip } },
  }, async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { q } = z.object({ q: z.string().trim().min(1).max(100) }).parse(req.query);
    if (!(await requireMember(req, reply, id))) return;
    if (!UNSPLASH_KEY) return reply.code(503).send({ error: "Las fotos de portada no están configuradas en este servidor" });

    const key = q.toLowerCase();
    const hit = photoCache.get(key);
    if (hit && Date.now() - hit.at < PHOTO_TTL_MS) return hit.photos;

    const res = await fetch(
      `https://api.unsplash.com/search/photos?per_page=9&orientation=landscape&content_filter=high&query=${encodeURIComponent(q)}`,
      { headers: { Authorization: `Client-ID ${UNSPLASH_KEY}`, "Accept-Version": "v1" }, signal: AbortSignal.timeout(8000) },
    ).catch((e: unknown) => { req.log.error({ err: e instanceof Error ? { message: e.message, cause: String((e as { cause?: unknown }).cause ?? "") } : e }, "Unsplash: sin respuesta"); return null; });
    if (!res?.ok) {
      if (res) req.log.error({ status: res.status, body: (await res.text().catch(() => "")).slice(0, 300) }, "Unsplash: respuesta de error");
      return reply.code(502).send({ error: res?.status === 403 ? "Se ha agotado el límite de búsquedas de fotos; inténtalo más tarde" : res?.status === 401 ? "La clave de Unsplash del servidor no es válida" : "No se pudo buscar fotos" });
    }
    const body = (await res.json()) as { results: { id: string; urls: { small: string; regular: string }; user: { name: string; links: { html: string } }; links: { download_location: string } }[] };
    const photos: TripPhoto[] = body.results.map((r) => ({
      id: r.id, thumb: r.urls.small, url: r.urls.regular, author: r.user.name,
      authorUrl: `${r.user.links.html}?${UTM}`, downloadLocation: r.links.download_location,
    }));
    if (photoCache.size > 200) photoCache.clear();
    photoCache.set(key, { at: Date.now(), photos });
    return photos;
  });

  // Unsplash exige avisar cuando una foto se usa de verdad (descarga/selección)
  app.post("/groups/:id/trip-photos/track", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { downloadLocation } = z.object({ downloadLocation: z.string().max(300).regex(/^https:\/\/api\.unsplash\.com\/photos\/[\w-]+\/download(\?[\w=&.%-]*)?$/) }).parse(req.body);
    if (!(await requireMember(req, reply, id))) return;
    if (UNSPLASH_KEY) await fetch(downloadLocation, { headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` }, signal: AbortSignal.timeout(8000) }).catch(() => {});
    return { ok: true };
  });

  // ---------- Adjuntos ----------
  // Cuerpo binario crudo; nombre y tipo van en la query.
  app.addContentTypeParser(
    [...FILE_MIMES],
    { parseAs: "buffer", bodyLimit: MAX_FILE_BYTES },
    (_req, body, done) => done(null, body),
  );

  app.post("/groups/:id/trip-files", { bodyLimit: MAX_FILE_BYTES }, async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { name } = z.object({ name: z.string().trim().min(1).max(200) }).parse(req.query);
    if (!(await requireMember(req, reply, id))) return;
    const mime = (req.headers["content-type"] ?? "").split(";")[0]!.trim();
    const body = req.body;
    if (!(FILE_MIMES as readonly string[]).includes(mime) || !Buffer.isBuffer(body) || body.length === 0)
      return reply.code(415).send({ error: "solo se admiten PDF e imágenes" });
    if (body.length > MAX_FILE_BYTES) return reply.code(413).send({ error: "el archivo supera 5 MB" });
    const fileId = randomUUID();
    await pool.query(
      "INSERT INTO trip_files (id, group_id, name, mime, size, data, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [fileId, id, name, mime, body.length, body, req.user.id],
    );
    return { id: fileId, name, mime, size: body.length };
  });

  app.get("/groups/:id/trip-files/:fileId", async (req, reply) => {
    const { id, fileId } = z.object({ id: z.string().uuid(), fileId: z.string().uuid() }).parse(req.params);
    if (!(await requireMember(req, reply, id))) return;
    const { rows } = await pool.query("SELECT mime, data FROM trip_files WHERE id=$1 AND group_id=$2", [fileId, id]);
    if (!rows[0]) return reply.code(404).send({ error: "archivo no encontrado" });
    return reply
      .header("Content-Type", rows[0].mime)
      .header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "private, max-age=3600")
      .send(rows[0].data);
  });
}
