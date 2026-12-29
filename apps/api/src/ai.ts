import type { FastifyBaseLogger } from "fastify";
import { DEFAULT_LLM_ENDPOINT, DEFAULT_LLM_MODEL, type AiKind, type IncludedAiStatus } from "@colegasco/shared";
import { pool } from "./db.js";
import { LlmError, type LlmConfig } from "./llm.js";
import { decryptSecret } from "./secrets.js";

// IA de un grupo: su propia clave si la ha configurado; si no, la incluida en el servidor (.env), con un tope mensual por grupo.

export interface IncludedAi { cfg: LlmConfig; provider: "OpenAI" | "Claude"; limits: Record<AiKind, number> }

const limit = (raw: string | undefined, def: number) => {
  const v = raw?.trim();
  return v && /^\d+$/.test(v) ? Number(v) : def;
};

/** Lee la IA incluida de las variables de entorno. null = no configurada (sin clave o con un proveedor desconocido). */
export function includedAi(env: NodeJS.ProcessEnv = process.env): IncludedAi | null {
  const apiKey = env.AI_API_KEY?.trim();
  if (!apiKey) return null;
  const provider = env.AI_PROVIDER?.trim().toLowerCase() || "openai";
  const model = env.AI_MODEL?.trim();
  const limits = { favor: limit(env.AI_MONTHLY_FAVORS, 200), plan: limit(env.AI_MONTHLY_PLANS, 20) };
  if (provider === "openai") return { provider: "OpenAI", limits, cfg: { endpoint: DEFAULT_LLM_ENDPOINT, model: model || DEFAULT_LLM_MODEL, apiKey } };
  if (provider === "anthropic") return { provider: "Claude", limits, cfg: { provider: "anthropic", endpoint: "https://api.anthropic.com", model: model || "claude-haiku-5-5", apiKey } };
  return null;
}

/** Aviso de arranque si la configuración del .env no se puede usar (nunca incluye la clave). */
export function includedAiWarning(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.AI_API_KEY?.trim() && !includedAi(env) ? `AI_PROVIDER no válido (${env.AI_PROVIDER}): usa "openai" o "anthropic". La IA incluida queda desactivada.` : null;
}

const MONTH = "date_trunc('month', now() AT TIME ZONE 'UTC')::date";

/** Lo que se cuenta a los clientes de la IA incluida: proveedor, modelo y usos de este mes. */
export async function includedAiStatus(groupId: string): Promise<IncludedAiStatus | null> {
  const ai = includedAi();
  if (!ai) return null;
  const { rows } = await pool.query(`SELECT kind, count FROM ai_usage WHERE group_id = $1 AND month = ${MONTH}`, [groupId]);
  const used = (k: AiKind) => (rows.find((r) => r.kind === k)?.count as number | undefined) ?? 0;
  return {
    provider: ai.provider, model: ai.cfg.model,
    favors: { used: used("favor"), limit: ai.limits.favor }, plans: { used: used("plan"), limit: ai.limits.plan },
  };
}

/** Reserva un uso de forma atómica (dos peticiones a la vez no pueden pasarse del tope). Devuelve el mes reservado, o null si no quedan. */
export async function reserveUse(groupId: string, kind: AiKind, max: number): Promise<string | null> {
  if (max <= 0) return null;
  const { rows } = await pool.query(
    `INSERT INTO ai_usage AS u (group_id, month, kind, count) VALUES ($1, ${MONTH}, $2, 1)
     ON CONFLICT (group_id, month, kind) DO UPDATE SET count = u.count + 1 WHERE u.count < $3
     RETURNING month::text AS month`,
    [groupId, kind, max],
  );
  return (rows[0]?.month as string | undefined) ?? null;
}

/** Devuelve un uso reservado (la llamada a la IA falló). */
export async function releaseUse(groupId: string, kind: AiKind, month: string) {
  await pool.query("UPDATE ai_usage SET count = count - 1 WHERE group_id = $1 AND month = $2::date AND kind = $3 AND count > 0", [groupId, month, kind]);
}

export type AiResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

/** Ejecuta `call` con la IA que le corresponde al grupo. Los fallos vuelven como un mensaje apto para el usuario. */
export async function withGroupAi<T>(groupId: string, kind: AiKind, log: FastifyBaseLogger, call: (cfg: LlmConfig) => Promise<T>): Promise<AiResult<T>> {
  const own = (await pool.query("SELECT endpoint, model, api_key_enc FROM group_llm WHERE group_id = $1", [groupId])).rows[0];
  if (own) {
    const apiKey = decryptSecret(own.api_key_enc);
    if (!apiKey) return { ok: false, status: 400, error: "No se pudo descifrar la clave de la IA. El creador debe volver a guardarla." };
    try {
      return { ok: true, value: await call({ endpoint: own.endpoint, model: own.model, apiKey }) };
    } catch (e) {
      if (e instanceof LlmError) return { ok: false, status: 502, error: e.message };
      throw e;
    }
  }

  const ai = includedAi();
  if (!ai) return { ok: false, status: 400, error: "Este grupo no tiene la IA configurada" };
  const month = await reserveUse(groupId, kind, ai.limits[kind]);
  if (!month) return { ok: false, status: 429, error: "Este grupo ya ha usado toda la IA incluida de este mes." };
  try {
    return { ok: true, value: await call(ai.cfg) };
  } catch (e) {
    await releaseUse(groupId, kind, month);
    if (!(e instanceof LlmError)) throw e;
    // Un error de clave, modelo o cuota es del servidor: el grupo no puede arreglarlo, así que el detalle va al log
    if (e.status) {
      log.error({ status: e.status, provider: ai.provider, model: ai.cfg.model }, "IA incluida: error del proveedor");
      return { ok: false, status: 502, error: "La IA incluida no está disponible ahora mismo. Inténtalo más tarde." };
    }
    return { ok: false, status: 502, error: e.message };
  }
}
