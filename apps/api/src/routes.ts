import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  archiveGroupSchema, groupsOrderSchema, createGroupSchema,
  joinGroupSchema,
  newMemberSchema,
  type InvitePreview,
  type Member,
  updateGroupSchema,
  credentialsSchema,
  registerSchema,
  syncRequestSchema,
  expenseSyncRequestSchema,
  type AuthResponse,
  type Expense,
  type ExpenseSyncResponse,
  type Group,
  type SignupInvite,
  type Item,
  type SyncResponse,
} from "@colegasco/shared";
import { bearer, createSession, destroySession, hashPassword, requireMember, requireUser, verifyPassword } from "./auth.js";
import { newInviteCode } from "./codes.js";
import { contadorcoRoutes } from "./contadorco.js";
import { favorcoRoutes } from "./favorco.js";
import { notificationRoutes, notifyAdded } from "./notifications.js";
import { ensureLists, notascoRoutes } from "./notasco.js";
import { viajecoRoutes } from "./viajeco.js";
import { privatePasswordRoutes, publicPasswordRoutes } from "./passwords.js";
import { pool } from "./db.js";

const uuidParam = z.object({ id: z.string().uuid() });
const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;
const MAX_OPEN_SIGNUP_INVITES = 5; // invitaciones de plataforma sin usar que puede tener un usuario a la vez
const INVALID_INVITE = "código de invitación inválido o caducado";

export async function routes(app: FastifyInstance) {
  // ---------- Auth ----------
  // Registro: solo con invitación. Límite por IP para frenar el abuso / la adivinación de códigos.
  app.post("/auth/register", { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } }, async (req, reply) => {
    const { username, password, inviteCode } = registerSchema.parse(req.body);

    // Comprobación barata antes de gastar CPU en el hash de la contraseña
    const probe = await pool.query(
      `SELECT 1 FROM signup_invites WHERE code = $1 AND used_at IS NULL AND expires_at > now()
       UNION ALL SELECT 1 FROM invites WHERE code = $1 AND expires_at > now()`,
      [inviteCode],
    );
    if (!probe.rowCount) return reply.code(403).send({ error: INVALID_INVITE });

    const hash = await hashPassword(password);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      // 1) ¿invitación de plataforma? (se bloquea la fila: un solo uso aunque lleguen dos registros a la vez)
      let invitedBy: string | null = null;
      let group: Group | null = null;
      const platform = await client.query(
        "SELECT created_by FROM signup_invites WHERE code = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE",
        [inviteCode],
      );
      if (platform.rows[0]) {
        invitedBy = platform.rows[0].created_by;
      } else {
        // 2) ¿enlace de invitación a un grupo? también permite crear cuenta y entra directamente al grupo
        const gi = await client.query(
          `SELECT g.id, g.name, g.emoji, g.apps, i.created_by
           FROM invites i JOIN groups g ON g.id = i.group_id WHERE i.code = $1 AND i.expires_at > now()`,
          [inviteCode],
        );
        if (!gi.rows[0]) { await client.query("ROLLBACK"); return reply.code(403).send({ error: INVALID_INVITE }); }
        const { created_by, ...g } = gi.rows[0];
        invitedBy = created_by;
        group = g;
      }

      const created = await client.query(
        `INSERT INTO users (username, password_hash, invited_by) VALUES ($1, $2, $3)
         ON CONFLICT (username) DO NOTHING RETURNING id, username`,
        [username, hash, invitedBy],
      );
      const user = created.rows[0];
      if (!user) { await client.query("ROLLBACK"); return reply.code(409).send({ error: "el usuario ya existe" }); }

      // Con un enlace de grupo solo se crea la cuenta: quién eres en el grupo se elige después (/join/CÓDIGO)
      if (!group) await client.query("UPDATE signup_invites SET used_by = $2, used_at = now() WHERE code = $1", [inviteCode, user.id]);

      await client.query("COMMIT");
      const res: AuthResponse = { token: await createSession(user.id), user, ...(group && { group }) };
      return res;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });

  app.post("/auth/login", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (req, reply) => {
    const { username, password } = credentialsSchema.parse(req.body);
    const { rows } = await pool.query("SELECT id, username, password_hash FROM users WHERE username = $1", [username]);
    const u = rows[0];
    if (!u || !(await verifyPassword(password, u.password_hash)))
      return reply.code(401).send({ error: "credenciales incorrectas" });
    const res: AuthResponse = { token: await createSession(u.id), user: { id: u.id, username: u.username } };
    return res;
  });

  await app.register(publicPasswordRoutes); // enlaces de restablecimiento de contraseña

  app.post("/auth/logout", async (req) => {
    const t = bearer(req);
    if (t) await destroySession(t);
    return { ok: true };
  });

  app.register(async (priv) => {
    priv.addHook("preHandler", requireUser);
    await priv.register(notascoRoutes); // NotasCo: listas y notas markdown
    await priv.register(favorcoRoutes); // FavoresCo: favores + configuración de IA
    await priv.register(privatePasswordRoutes); // cambiar contraseña / restablecer la de un miembro
    await priv.register(viajecoRoutes); // ViajesCo: viajes + adjuntos
    await priv.register(contadorcoRoutes); // ContadoresCo: contadores compartidos
    await priv.register(notificationRoutes); // notificaciones push

    priv.get("/me", async (req) => req.user);

    // ---------- Invitaciones de plataforma (para que otra persona cree cuenta) ----------
    priv.get("/signup-invites", async (req) => {
      const { rows } = await pool.query(
        `SELECT s.code, (extract(epoch FROM s.expires_at) * 1000)::bigint AS "expiresAt", u.username AS "usedBy"
         FROM signup_invites s LEFT JOIN users u ON u.id = s.used_by
         WHERE s.created_by = $1 ORDER BY s.created_at DESC LIMIT 20`,
        [req.user.id],
      );
      return rows as SignupInvite[];
    });

    priv.post("/signup-invites", async (req, reply) => {
      const open = await pool.query(
        "SELECT count(*)::int AS n FROM signup_invites WHERE created_by = $1 AND used_at IS NULL AND expires_at > now()",
        [req.user.id],
      );
      if (open.rows[0].n >= MAX_OPEN_SIGNUP_INVITES)
        return reply.code(400).send({ error: `Ya tienes ${MAX_OPEN_SIGNUP_INVITES} invitaciones sin usar. Espera a que se usen o caduquen.` });
      const code = newInviteCode(10);
      const expiresAt = Date.now() + INVITE_TTL_MS;
      await pool.query("INSERT INTO signup_invites (code, created_by, expires_at) VALUES ($1, $2, to_timestamp($3/1000.0))", [code, req.user.id, expiresAt]);
      const res: SignupInvite = { code, expiresAt, usedBy: null };
      return res;
    });

    // ---------- Grupos ----------
    priv.get("/groups", async (req) => {
      const { rows } = await pool.query(
        `SELECT g.id, g.name, g.emoji, g.apps, m.archived FROM groups g JOIN memberships m ON m.group_id = g.id
         WHERE m.user_id = $1 ORDER BY m.position NULLS LAST, g.created_at`,
        [req.user.id],
      );
      return rows.map((g, position) => ({ ...g, position }));
    });

    // Orden y archivado: solo afectan a mi listado
    priv.put("/me/groups-order", async (req) => {
      const { ids } = groupsOrderSchema.parse(req.body);
      await pool.query(
        `UPDATE memberships m SET position = o.n FROM unnest($2::uuid[]) WITH ORDINALITY AS o(group_id, n)
         WHERE m.group_id = o.group_id AND m.user_id = $1`,
        [req.user.id, ids],
      );
      return { ok: true };
    });

    priv.put("/groups/:id/archived", async (req, reply) => {
      const { id } = uuidParam.parse(req.params);
      const { archived } = archiveGroupSchema.parse(req.body);
      if (!(await requireMember(req, reply, id))) return;
      await pool.query("UPDATE memberships SET archived = $3 WHERE group_id = $1 AND user_id = $2", [id, req.user.id, archived]);
      return { ok: true };
    });

    priv.post("/groups", async (req, reply) => {
      const { id, name, emoji, members, meId } = createGroupSchema.parse(req.body);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const ins = await client.query("INSERT INTO groups (id, name, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [id, name, emoji]);
        if (ins.rowCount === 0) {
          // reintento idempotente: solo ok si ya soy miembro
          const m = await client.query("SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2", [id, req.user.id]);
          await client.query("ROLLBACK");
          if (!m.rowCount) return reply.code(409).send({ error: "id en uso" });
          const cur = await pool.query("SELECT apps FROM groups WHERE id=$1", [id]);
          return { id, name, emoji, apps: cur.rows[0]?.apps ?? [] };
        }
        for (const m of members) {
          await client.query(
            "INSERT INTO memberships (id, group_id, user_id, name, role) VALUES ($1, $2, $3, $4, $5)",
            [m.id, id, m.id === meId ? req.user.id : null, m.name, m.id === meId ? "owner" : "member"],
          );
        }
        await client.query("COMMIT");
        return { id, name, emoji, apps: [] };
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    });

    priv.get("/groups/:id/members", async (req, reply) => {
      const { id } = uuidParam.parse(req.params);
      if (!(await requireMember(req, reply, id))) return;
      const { rows } = await pool.query(
        `SELECT id, name, user_id AS "userId", role FROM memberships WHERE group_id = $1 ORDER BY joined_at, name`,
        [id],
      );
      return rows as Member[];
    });

    // Añadir una persona al grupo (cualquier miembro)
    priv.post("/groups/:id/members", async (req, reply) => {
      const { id } = uuidParam.parse(req.params);
      const { id: memberId, name } = newMemberSchema.parse(req.body);
      if (!(await requireMember(req, reply, id))) return;
      try {
        await pool.query("INSERT INTO memberships (id, group_id, user_id, name) VALUES ($1,$2,NULL,$3) ON CONFLICT (id) DO NOTHING", [memberId, id, name]);
      } catch (e) {
        if ((e as { code?: string }).code === "23505") return reply.code(409).send({ error: "ya hay alguien con ese nombre en el grupo" });
        throw e;
      }
      const res: Member = { id: memberId, name, userId: null, role: "member" };
      return res;
    });

    // Renombrar / cambiar emoji (cualquier miembro)
    priv.patch("/groups/:id", async (req, reply) => {
      const { id } = uuidParam.parse(req.params);
      const { name, emoji, apps } = updateGroupSchema.parse(req.body);
      if (!(await requireMember(req, reply, id))) return;
      const { rows } = await pool.query(
        "UPDATE groups SET name=$2, emoji=$3, apps=COALESCE($4::text[], apps) WHERE id=$1 RETURNING apps",
        [id, name, emoji, apps ? [...new Set(apps)] : null],
      );
      return { id, name, emoji, apps: rows[0].apps };
    });

    // Expulsar a un miembro (solo el creador)
    priv.delete("/groups/:id/members/:memberId", async (req, reply) => {
      const { id, memberId } = z.object({ id: z.string().uuid(), memberId: z.string().uuid() }).parse(req.params);
      if (!(await requireMember(req, reply, id))) return;
      const me = await pool.query("SELECT role FROM memberships WHERE group_id=$1 AND user_id=$2", [id, req.user.id]);
      if (me.rows[0]?.role !== "owner") return reply.code(403).send({ error: "solo el creador puede quitar miembros" });
      const target = await pool.query("SELECT user_id FROM memberships WHERE group_id=$1 AND id=$2", [id, memberId]);
      if (!target.rowCount) return reply.code(404).send({ error: "miembro no encontrado" });
      if (target.rows[0].user_id === req.user.id) return reply.code(400).send({ error: "usa 'salir del grupo' para abandonarlo" });
      // Una cuenta se desvincula (la persona y su historial se quedan, sin reclamar); una persona sin cuenta se borra
      if (target.rows[0].user_id) await pool.query("UPDATE memberships SET user_id = NULL, position = NULL, archived = false WHERE group_id=$1 AND id=$2", [id, memberId]);
      else await pool.query("DELETE FROM memberships WHERE group_id=$1 AND id=$2", [id, memberId]);
      return { ok: true };
    });

    priv.delete("/groups/:id/membership", async (req, reply) => {
      const { id } = uuidParam.parse(req.params);
      if (!(await requireMember(req, reply, id))) return;
      // Tu persona se queda en el grupo (con su historial) y otra cuenta podrá reclamarla
      await pool.query("UPDATE memberships SET user_id = NULL, role = 'member', position = NULL, archived = false WHERE group_id=$1 AND user_id=$2", [id, req.user.id]);
      // si se fue el creador, la cuenta más antigua pasa a ser creador
      await pool.query(
        `UPDATE memberships SET role='owner'
         WHERE id = (SELECT id FROM memberships WHERE group_id=$1 AND user_id IS NOT NULL ORDER BY joined_at, id LIMIT 1)
           AND NOT EXISTS (SELECT 1 FROM memberships WHERE group_id=$1 AND role='owner')`,
        [id],
      );
      // sin ninguna cuenta en el grupo -> se elimina
      await pool.query(
        "DELETE FROM groups g WHERE g.id=$1 AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.group_id=g.id AND m.user_id IS NOT NULL)",
        [id],
      );
      return { ok: true };
    });

    // ---------- Invitaciones ----------
    priv.post("/groups/:id/invites", async (req, reply) => {
      const { id } = uuidParam.parse(req.params);
      if (!(await requireMember(req, reply, id))) return;
      const code = newInviteCode();
      const expiresAt = Date.now() + INVITE_TTL_MS;
      await pool.query("INSERT INTO invites (code, group_id, created_by, expires_at) VALUES ($1,$2,$3,to_timestamp($4/1000.0))", [
        code,
        id,
        req.user.id,
        expiresAt,
      ]);
      return { code, expiresAt };
    });

    const codeParam = z.object({ code: z.string().trim().toUpperCase().min(4).max(32) });
    async function inviteGroup(code: string) {
      const { rows } = await pool.query(
        `SELECT g.id, g.name, g.emoji, g.apps FROM invites i JOIN groups g ON g.id = i.group_id
         WHERE i.code = $1 AND i.expires_at > now()`,
        [code],
      );
      return rows[0] as Group | undefined;
    }

    // Vista previa de la invitación: grupo y personas entre las que elegir quién eres
    priv.get("/invites/:code", async (req, reply) => {
      const { code } = codeParam.parse(req.params);
      const group = await inviteGroup(code);
      if (!group) return reply.code(404).send({ error: "invitación inválida o caducada" });
      const { rows } = await pool.query(
        `SELECT id, name, user_id IS NOT NULL AS claimed, user_id = $2 AS mine FROM memberships WHERE group_id = $1 ORDER BY joined_at, name`,
        [group.id, req.user.id],
      );
      const res: InvitePreview = {
        group,
        members: rows.map((r) => ({ id: r.id, name: r.name, claimed: r.claimed })),
        alreadyMember: rows.some((r) => r.mine),
      };
      return res;
    });

    priv.post("/invites/:code/join", async (req, reply) => {
      const { code } = codeParam.parse(req.params);
      const choice = joinGroupSchema.parse(req.body ?? {});
      const group = await inviteGroup(code);
      if (!group) return reply.code(404).send({ error: "invitación inválida o caducada" });
      const already = await pool.query("SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2", [group.id, req.user.id]);
      if (already.rowCount) return group;
      try {
        if ("memberId" in choice) {
          const upd = await pool.query(
            "UPDATE memberships SET user_id=$3 WHERE id=$1 AND group_id=$2 AND user_id IS NULL",
            [choice.memberId, group.id, req.user.id],
          );
          if (!upd.rowCount) return reply.code(409).send({ error: "esa persona ya ha sido elegida por otra cuenta" });
        } else {
          await pool.query(
            "INSERT INTO memberships (id, group_id, user_id, name) VALUES (gen_random_uuid(), $1, $2, $3)",
            [group.id, req.user.id, choice.name],
          );
        }
      } catch (e) {
        if ((e as { code?: string }).code === "23505") return reply.code(409).send({ error: "ya hay alguien con ese nombre en el grupo" });
        throw e;
      }
      return group;
    });

    // ---------- Sincronización de items ----------
    priv.post("/groups/:id/sync", async (req, reply) => {
      const { id } = uuidParam.parse(req.params);
      const { since, changes } = syncRequestSchema.parse(req.body);
      if (!(await requireMember(req, reply, id))) return;

      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // Serializa los sync del mismo grupo: así el orden de `seq` coincide con el de commit
        // y ningún cliente se salta cambios con un cursor.
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [id]);

        const usedLists = new Set<string>(); // listas con algo pendiente nuevo o modificado
        const added: string[] = []; // nuevos de verdad (no ediciones ni reintentos): se avisa de ellos al grupo
        for (const c of changes) {
          // LWW: solo gana si es más reciente. Un item no puede cambiar de grupo.
          const { rows: saved } = await client.query(
            `INSERT INTO items (id, group_id, name, quantity, checked, deleted, updated_at, position, list_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7, COALESCE($8::float8, $7::bigint::float8), COALESCE($9::uuid, $2::uuid))
             ON CONFLICT (id) DO UPDATE SET
               name = EXCLUDED.name, quantity = EXCLUDED.quantity, checked = EXCLUDED.checked,
               deleted = EXCLUDED.deleted, updated_at = EXCLUDED.updated_at,
               position = COALESCE($8::float8, items.position), list_id = COALESCE($9::uuid, items.list_id), seq = nextval('items_seq'), changed_at = now()
             WHERE items.group_id = EXCLUDED.group_id AND items.updated_at < EXCLUDED.updated_at
             RETURNING (xmax = 0) AS created, list_id AS "listId"`,
            [c.id, id, c.name, c.quantity, c.checked, c.deleted, c.updatedAt, c.position ?? null, c.listId ?? null],
          );
          if (!saved[0] || c.deleted || c.checked) continue;
          usedLists.add(saved[0].listId);
          if (saved[0].created) added.push(c.id);
        }
        if (usedLists.size) await ensureLists(client, id, [...usedLists]);

        // Cambios nuevos + versión ganadora de lo enviado (para que el cliente limpie su estado "sucio")
        const { rows } = await client.query(
          `SELECT id, list_id AS "listId", name, quantity, checked, deleted, updated_at AS "updatedAt", position, seq
           FROM items WHERE group_id = $1 AND (seq > $2 OR id = ANY($3::uuid[])) ORDER BY seq`,
          [id, since, changes.map((c) => c.id)],
        );
        await client.query("COMMIT");
        notifyAdded(req.log, "cestaco", id, req.user.id, added);

        const cursor = rows.reduce((m, r) => Math.max(m, r.seq as number), since);
        const items: Item[] = rows.map(({ seq: _seq, ...item }) => item);
        const res: SyncResponse = { items, cursor };
        return res;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    });

    // ---------- GastosCo: sincronización de gastos ----------
    priv.post("/groups/:id/expenses/sync", async (req, reply) => {
      const { id } = uuidParam.parse(req.params);
      const { since, changes } = expenseSyncRequestSchema.parse(req.body);
      if (!(await requireMember(req, reply, id))) return;

      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`expenses:${id}`]);

        const added: string[] = []; // nuevos de verdad (no ediciones ni reintentos): se avisa de ellos al grupo
        for (const c of changes) {
          // LWW: solo gana si es más reciente. Un gasto no puede cambiar de grupo ni de fecha de creación.
          const { rows: saved } = await client.query(
            `INSERT INTO expenses (id, group_id, description, amount_cents, paid_by, shared_by, category, date, created_at, deleted, updated_at, split, shares)
             VALUES ($1,$2,$3,$4,$5,$6::uuid[],$7,$8,$9,$10,$11,$12,$13::jsonb)
             ON CONFLICT (id) DO UPDATE SET
               description = EXCLUDED.description, amount_cents = EXCLUDED.amount_cents, paid_by = EXCLUDED.paid_by,
               shared_by = EXCLUDED.shared_by, split = EXCLUDED.split, shares = EXCLUDED.shares, category = EXCLUDED.category, date = EXCLUDED.date,
               deleted = EXCLUDED.deleted, updated_at = EXCLUDED.updated_at, seq = nextval('expenses_seq'), changed_at = now()
             WHERE expenses.group_id = EXCLUDED.group_id AND expenses.updated_at < EXCLUDED.updated_at
             RETURNING (xmax = 0) AS created`,
            [c.id, id, c.description, c.amountCents, c.paidBy, c.sharedBy, c.category, c.date, c.createdAt, c.deleted, c.updatedAt, c.split, JSON.stringify(c.shares)],
          );
          if (saved[0]?.created && !c.deleted) added.push(c.id);
        }

        const { rows } = await client.query(
          `SELECT id, description, amount_cents AS "amountCents", paid_by AS "paidBy", shared_by AS "sharedBy",
                  split, shares, category, date, created_at AS "createdAt", deleted, updated_at AS "updatedAt", seq
           FROM expenses WHERE group_id = $1 AND (seq > $2 OR id = ANY($3::uuid[])) ORDER BY seq`,
          [id, since, changes.map((c) => c.id)],
        );
        await client.query("COMMIT");
        notifyAdded(req.log, "gastoco", id, req.user.id, added);

        const cursor = rows.reduce((m, r) => Math.max(m, r.seq as number), since);
        const items: Expense[] = rows.map(({ seq: _seq, ...e }) => e);
        const res: ExpenseSyncResponse = { items, cursor };
        return res;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    });
  });
}
