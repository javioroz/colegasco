import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { applyCounterOps, counterSyncRequestSchema, type Counter, type CounterOp, type CounterSyncResponse } from "@colegasco/shared";
import { requireMember } from "./auth.js";
import { pool } from "./db.js";

const idParam = z.object({ id: z.string().uuid() });

/** Rutas de ContadoresCo. Se registran dentro del ámbito autenticado (req.user disponible). */
export async function contadorcoRoutes(app: FastifyInstance) {
  app.post("/groups/:id/counters/sync", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { since, changes, ops } = counterSyncRequestSchema.parse(req.body);
    if (!(await requireMember(req, reply, id))) return;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`counters:${id}`]);

      // 1. Fichas. LWW por updated_at, salvo `round`, que solo crece: así ni una edición hecha sin conexión deshace
      //    un reinicio, ni un reinicio pisa una edición. Al avanzar de partida los valores se vacían.
      for (const c of changes) {
        await client.query(
          `INSERT INTO counters AS t (id, group_id, title, kind, members, initial, round, created_at, deleted, updated_at, color, position)
           VALUES ($1,$2,$3,$4,$5::uuid[],$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (id) DO UPDATE SET
             title   = CASE WHEN t.updated_at < EXCLUDED.updated_at THEN EXCLUDED.title   ELSE t.title   END,
             members = CASE WHEN t.updated_at < EXCLUDED.updated_at THEN EXCLUDED.members ELSE t.members END,
             initial = CASE WHEN t.updated_at < EXCLUDED.updated_at THEN EXCLUDED.initial ELSE t.initial END,
             deleted = CASE WHEN t.updated_at < EXCLUDED.updated_at THEN EXCLUDED.deleted ELSE t.deleted END,
             color    = CASE WHEN t.updated_at < EXCLUDED.updated_at THEN COALESCE(EXCLUDED.color, t.color)       ELSE t.color    END,
             position = CASE WHEN t.updated_at < EXCLUDED.updated_at THEN COALESCE(EXCLUDED.position, t.position) ELSE t.position END,
             "values" = CASE WHEN t.round < EXCLUDED.round THEN '{}'::jsonb ELSE t."values" END,
             round = GREATEST(t.round, EXCLUDED.round), updated_at = GREATEST(t.updated_at, EXCLUDED.updated_at),
             seq = nextval('counters_seq'), changed_at = now()
           WHERE t.group_id = EXCLUDED.group_id AND (t.updated_at < EXCLUDED.updated_at OR t.round < EXCLUDED.round)`,
          [c.id, id, c.title, c.kind, c.members, c.initial, c.round, c.createdAt, c.deleted, c.updatedAt, c.color ?? null, c.position ?? null],
        );
      }

      // 2. Pulsaciones: solo las que no se hubieran sumado ya.
      if (ops.length) {
        const fresh = new Set((await client.query(
          "INSERT INTO counter_ops (id, group_id) SELECT unnest($1::uuid[]), $2 ON CONFLICT (id) DO NOTHING RETURNING id",
          [ops.map((o) => o.id), id],
        )).rows.map((r) => r.id as string));
        const byCounter = new Map<string, CounterOp[]>();
        for (const o of ops) if (fresh.delete(o.id)) byCounter.set(o.counterId, [...(byCounter.get(o.counterId) ?? []), o]);
        const { rows } = await client.query(
          `SELECT id, kind, round, "values" FROM counters WHERE group_id = $1 AND id = ANY($2::uuid[]) AND NOT deleted`, [id, [...byCounter.keys()]]);
        for (const c of rows as Pick<Counter, "id" | "kind" | "round" | "values">[]) {
          await client.query(
            `UPDATE counters SET "values" = $2, seq = nextval('counters_seq'), changed_at = now() WHERE id = $1`,
            [c.id, JSON.stringify(applyCounterOps(c, byCounter.get(c.id)!))],
          );
        }
      }

      const { rows } = await client.query(
        `SELECT id, title, kind, members, initial, round, "values", created_at AS "createdAt", deleted, updated_at AS "updatedAt", color, position, seq
         FROM counters WHERE group_id = $1 AND (seq > $2 OR id = ANY($3::uuid[])) ORDER BY seq`,
        [id, since, [...changes.map((c) => c.id), ...ops.map((o) => o.counterId)]],
      );
      await client.query("COMMIT");
      const cursor = rows.reduce((m, r) => Math.max(m, r.seq as number), since);
      const items: Counter[] = rows.map(({ seq: _seq, ...c }) => c);
      const res: CounterSyncResponse = { items, cursor };
      return res;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });
}
