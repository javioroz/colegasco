import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { DEFAULT_LIST_TITLE, listSyncRequestSchema, noteSyncRequestSchema, type List, type ListSyncResponse, type Note, type NoteSyncResponse } from "@colegasco/shared";
import { requireMember } from "./auth.js";
import { pool } from "./db.js";

const idParam = z.object({ id: z.string().uuid() });

const lockLists = (client: pg.PoolClient, groupId: string) =>
  client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`lists:${groupId}`]);

/**
 * Garantiza que se vean las listas en las que se acaba de apuntar algo, dentro de la transacción que guarda los items:
 * recupera las que otra persona borró entretanto (si no, lo apuntado se perdería sin avisar) y crea la original
 * del grupo si un cliente antiguo, que no conoce las listas, añade algo en un grupo que no la tiene.
 */
export async function ensureLists(client: pg.PoolClient, groupId: string, listIds: string[]) {
  await lockLists(client, groupId);
  await client.query(
    `UPDATE lists SET deleted = false, updated_at = updated_at + 1, seq = nextval('lists_seq'), changed_at = now()
     WHERE group_id = $1 AND id = ANY($2::uuid[]) AND deleted`, [groupId, listIds]);
  if (listIds.includes(groupId)) {
    await client.query(
      "INSERT INTO lists (id, group_id, title, created_at, updated_at) VALUES ($1, $1, $2, 0, 0) ON CONFLICT DO NOTHING", [groupId, DEFAULT_LIST_TITLE]);
  }
}

/** Rutas de las listas y las notas de NotasCo. Se registran dentro del ámbito autenticado (req.user disponible). */
export async function notascoRoutes(app: FastifyInstance) {
  // Los items de las listas se sincronizan aparte (/groups/:id/sync, en routes.ts)
  app.post("/groups/:id/lists/sync", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { since, changes } = listSyncRequestSchema.parse(req.body);
    if (!(await requireMember(req, reply, id))) return;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockLists(client, id);
      for (const c of changes) {
        await client.query(
          `INSERT INTO lists (id, group_id, title, created_at, deleted, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (group_id, id) DO UPDATE SET
             title = EXCLUDED.title, deleted = EXCLUDED.deleted, updated_at = EXCLUDED.updated_at,
             seq = nextval('lists_seq'), changed_at = now()
           WHERE lists.updated_at < EXCLUDED.updated_at`,
          [c.id, id, c.title, c.createdAt, c.deleted, c.updatedAt],
        );
      }
      const { rows } = await client.query(
        `SELECT id, title, created_at AS "createdAt", deleted, updated_at AS "updatedAt", seq
         FROM lists WHERE group_id = $1 AND (seq > $2 OR id = ANY($3::uuid[])) ORDER BY seq`,
        [id, since, changes.map((c) => c.id)],
      );
      await client.query("COMMIT");
      const cursor = rows.reduce((m, r) => Math.max(m, r.seq as number), since);
      const items: List[] = rows.map(({ seq: _seq, ...l }) => l);
      const res: ListSyncResponse = { items, cursor };
      return res;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });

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
