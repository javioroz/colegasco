import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { noteSyncRequestSchema, type Note, type NoteSyncResponse } from "@colegasco/shared";
import { requireMember } from "./auth.js";
import { pool } from "./db.js";

const idParam = z.object({ id: z.string().uuid() });

/** Rutas de las notas de NotasCo. Se registran dentro del ámbito autenticado (req.user disponible). */
export async function notascoRoutes(app: FastifyInstance) {
  app.post("/groups/:id/notes/sync", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { since, changes } = noteSyncRequestSchema.parse(req.body);
    if (!(await requireMember(req, reply, id))) return;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`notes:${id}`]);
      for (const c of changes) {
        // LWW: solo gana si es más reciente. Una nota no puede cambiar de grupo.
        await client.query(
          `INSERT INTO notes (id, group_id, title, content, created_at, deleted, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title, content = EXCLUDED.content, deleted = EXCLUDED.deleted, updated_at = EXCLUDED.updated_at,
             seq = nextval('notes_seq'), changed_at = now()
           WHERE notes.group_id = EXCLUDED.group_id AND notes.updated_at < EXCLUDED.updated_at`,
          [c.id, id, c.title, c.content, c.createdAt, c.deleted, c.updatedAt],
        );
      }
      const { rows } = await client.query(
        `SELECT id, title, content, created_at AS "createdAt", deleted, updated_at AS "updatedAt", seq
         FROM notes WHERE group_id = $1 AND (seq > $2 OR id = ANY($3::uuid[])) ORDER BY seq`,
        [id, since, changes.map((c) => c.id)],
      );
      await client.query("COMMIT");
      const cursor = rows.reduce((m, r) => Math.max(m, r.seq as number), since);
      const items: Note[] = rows.map(({ seq: _seq, ...n }) => n);
      const res: NoteSyncResponse = { items, cursor };
      return res;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });
}
