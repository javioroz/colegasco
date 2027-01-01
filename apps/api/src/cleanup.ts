import { SESSION_DAYS } from "./auth.js";
import { pool } from "./db.js";

/**
 * Cuánto se conserva una marca de borrado (borrado lógico) tras su última escritura en el servidor.
 *
 * Existen para que un dispositivo que estuvo sin conexión se entere de lo que se borró. Pero un dispositivo que
 * lleva más de SESSION_DAYS sin sincronizar tiene la sesión caducada, así que al volver tiene que iniciar sesión
 * y descarta sus datos locales (se vuelve a bajar todo desde cero): ya no necesita esas marcas. Se deja un
 * margen de 30 días por encima de eso.
 */
export const TOMBSTONE_DAYS = SESSION_DAYS + 30;

interface Rule {
  name: string;
  /** Tabla con alias (se usa igual en SELECT y DELETE). */
  table: string;
  where: string;
}

const tombstone = (table: string, alias: string, name: string): Rule => ({
  name, table: `${table} ${alias}`, where: `${alias}.deleted AND ${alias}.changed_at < now() - make_interval(days => ${TOMBSTONE_DAYS})`,
});

const RULES: Rule[] = [
  tombstone("items", "i", "items de cesta borrados"),
  tombstone("lists", "l", "listas borradas"),
  tombstone("notes", "n", "notas borradas"),
  tombstone("expenses", "e", "gastos borrados"),
  tombstone("favors", "f", "favores borrados"),
  tombstone("counters", "c", "contadores borrados"),
  // Ids de pulsaciones ya sumadas: solo sirven para no contar dos veces un reintento.
  { name: "pulsaciones de contadores antiguas", table: "counter_ops o", where: `o.created_at < now() - make_interval(days => ${TOMBSTONE_DAYS})` },
  { name: "usos de la IA incluida de hace más de un año", table: "ai_usage a", where: "a.month < now() - interval '13 months'" },
  tombstone("trip_docs", "d", "documentos de viajes borrados"),
  { name: "invitaciones de grupo caducadas", table: "invites i", where: "i.expires_at < now() - interval '7 days'" },
  { name: "invitaciones de plataforma sin usar y caducadas", table: "signup_invites s", where: "s.used_at IS NULL AND s.expires_at < now() - interval '30 days'" },
  { name: "sesiones caducadas", table: "sessions s", where: `s.last_used_at < now() - make_interval(days => ${SESSION_DAYS})` },
  { name: "enlaces de restablecimiento viejos", table: "password_resets r", where: "r.expires_at < now() - interval '1 day' OR r.used_at < now() - interval '1 day'" },
  {
    // Adjuntos que ninguna reserva (ni siquiera borrada) referencia, con 1 día de margen por si se subieron y aún no se guardó la reserva.
    // Los de reservas borradas se liberan solos cuando se purga su marca de borrado.
    name: "adjuntos de viajes huérfanos", table: "trip_files f",
    where: `f.created_at < now() - interval '1 day' AND NOT EXISTS (
      SELECT 1 FROM trip_docs d WHERE d.group_id = f.group_id AND d.kind = 'booking'
        AND d.data @> jsonb_build_object('attachments', jsonb_build_array(jsonb_build_object('id', f.id::text))))`,
  },
];

export interface CleanupResult { name: string; count: number }

/** Ejecuta la limpieza. Con `dryRun` solo cuenta lo que se borraría. */
export async function runCleanup(dryRun = false): Promise<CleanupResult[]> {
  const out: CleanupResult[] = [];
  for (const r of RULES) {
    const res = dryRun
      ? await pool.query(`SELECT count(*)::int AS n FROM ${r.table} WHERE ${r.where}`)
      : await pool.query(`WITH del AS (DELETE FROM ${r.table} WHERE ${r.where} RETURNING 1) SELECT count(*)::int AS n FROM del`);
    out.push({ name: r.name, count: res.rows[0].n });
  }
  return out;
}
