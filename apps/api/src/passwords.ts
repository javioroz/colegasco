import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { changePasswordSchema, resetPasswordSchema, type AuthResponse, type PasswordResetLink } from "@colegasco/shared";
import { bearer, createSession, hashPassword, requireMember, sha256, verifyPassword } from "./auth.js";
import { newInviteCode } from "./codes.js";
import { pool } from "./db.js";

export const RESET_TTL_MS = 3600 * 1000; // el enlace caduca en 1 hora
const INVALID = "enlace inválido o caducado";

/** Crea un enlace de restablecimiento para un usuario (invalida los anteriores sin usar). */
export async function createPasswordReset(userId: string, createdBy: string | null, ttlMs = RESET_TTL_MS) {
  const code = newInviteCode(16);
  await pool.query("DELETE FROM password_resets WHERE user_id = $1 AND used_at IS NULL", [userId]);
  await pool.query(
    "INSERT INTO password_resets (code_hash, user_id, created_by, expires_at) VALUES ($1, $2, $3, now() + make_interval(secs => $4::int))",
    [sha256(code), userId, createdBy, Math.round(ttlMs / 1000)],
  );
  return { code, expiresAt: Date.now() + ttlMs };
}

const codeParam = z.object({ code: z.string().trim().toUpperCase().min(8).max(64) });
const ipLimit = { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } };

/** Rutas sin sesión: abrir un enlace de restablecimiento. */
export async function publicPasswordRoutes(app: FastifyInstance) {
  // ¿De quién es el enlace? (para decir "nueva contraseña para ana")
  app.get("/auth/reset/:code", ipLimit, async (req, reply) => {
    const { code } = codeParam.parse(req.params);
    const { rows } = await pool.query(
      `SELECT u.username FROM password_resets r JOIN users u ON u.id = r.user_id
       WHERE r.code_hash = $1 AND r.used_at IS NULL AND r.expires_at > now()`,
      [sha256(code)],
    );
    if (!rows[0]) return reply.code(404).send({ error: INVALID });
    return { username: rows[0].username as string };
  });

  app.post("/auth/reset", ipLimit, async (req, reply) => {
    const { code, password } = resetPasswordSchema.parse(req.body);
    const hash = await hashPassword(password);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // se bloquea la fila: un solo uso aunque lleguen dos peticiones a la vez
      const r = await client.query(
        `SELECT r.user_id, u.username FROM password_resets r JOIN users u ON u.id = r.user_id
         WHERE r.code_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() FOR UPDATE OF r`,
        [sha256(code)],
      );
      const row = r.rows[0];
      if (!row) { await client.query("ROLLBACK"); return reply.code(404).send({ error: INVALID }); }
      await client.query("UPDATE users SET password_hash = $2 WHERE id = $1", [row.user_id, hash]);
      await client.query("UPDATE password_resets SET used_at = now() WHERE code_hash = $1", [sha256(code)]);
      await client.query("DELETE FROM sessions WHERE user_id = $1", [row.user_id]); // cierra todas las sesiones anteriores
      await client.query("COMMIT");
      const res: AuthResponse = { token: await createSession(row.user_id), user: { id: row.user_id, username: row.username } };
      return res;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });
}

const perSession = (max: number, timeWindow: string) => ({
  config: { rateLimit: { max, timeWindow, keyGenerator: (req: FastifyRequest) => bearer(req) ?? req.ip } },
});

/** Rutas con sesión: cambiar la propia contraseña y generar el enlace de otro miembro (solo el creador del grupo). */
export async function privatePasswordRoutes(app: FastifyInstance) {
  app.post("/me/password", perSession(10, "15 minutes"), async (req, reply) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    const { rows } = await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.user.id]);
    if (!rows[0] || !(await verifyPassword(currentPassword, rows[0].password_hash)))
      return reply.code(403).send({ error: "la contraseña actual no es correcta" });
    await pool.query("UPDATE users SET password_hash = $2 WHERE id = $1", [req.user.id, await hashPassword(newPassword)]);
    // el resto de dispositivos tienen que volver a entrar; esta sesión se mantiene
    await pool.query("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2", [req.user.id, sha256(bearer(req)!)]);
    return { ok: true };
  });

  app.post("/groups/:id/members/:memberId/reset-password", perSession(10, "1 hour"), async (req, reply) => {
    const { id, memberId } = z.object({ id: z.string().uuid(), memberId: z.string().uuid() }).parse(req.params);
    if (!(await requireMember(req, reply, id))) return;
    const me = await pool.query("SELECT role FROM memberships WHERE group_id=$1 AND user_id=$2", [id, req.user.id]);
    if (me.rows[0]?.role !== "owner") return reply.code(403).send({ error: "solo el creador del grupo puede restablecer contraseñas" });
    const target = await pool.query(
      "SELECT m.user_id, u.username FROM memberships m LEFT JOIN users u ON u.id = m.user_id WHERE m.group_id=$1 AND m.id=$2",
      [id, memberId],
    );
    const t = target.rows[0];
    if (!t) return reply.code(404).send({ error: "miembro no encontrado" });
    if (!t.user_id) return reply.code(400).send({ error: "esa persona aún no tiene cuenta" });
    if (t.user_id === req.user.id) return reply.code(400).send({ error: "para cambiar tu contraseña usa el menú de usuario" });
    const { code, expiresAt } = await createPasswordReset(t.user_id, req.user.id);
    const res: PasswordResetLink = { code, expiresAt, username: t.username };
    return res;
  });
}
