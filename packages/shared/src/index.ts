import { z } from "zod";

// ---------- Auth ----------
export const credentialsSchema = z.object({
  username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(8).max(200),
});
export type Credentials = z.infer<typeof credentialsSchema>;

/** Registro: solo con una invitación (de plataforma o de un grupo). */
export const registerSchema = credentialsSchema.extend({
  inviteCode: z.string().trim().toUpperCase().min(4).max(32),
});
export type RegisterInput = z.infer<typeof registerSchema>;

/** Restablecer contraseña con un enlace de un solo uso. */
export const resetPasswordSchema = z.object({
  code: z.string().trim().toUpperCase().min(8).max(64),
  password: credentialsSchema.shape.password,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
/** Cambiar la propia contraseña (estando dentro). */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: credentialsSchema.shape.password,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
/** Enlace de restablecimiento que genera el creador de un grupo para un miembro. */
export interface PasswordResetLink {
  code: string;
  expiresAt: number;
  username: string;
}

/** Invitación de plataforma creada por un usuario. */
export interface SignupInvite {
  code: string;
  expiresAt: number;
  /** nombre de quien la usó, o null si sigue disponible */
  usedBy: string | null;
}

export interface User {
  id: string;
  username: string;
}
export interface AuthResponse {
  token: string;
  user: User;
  /** Presente si te registraste con el enlace de invitación a un grupo: ya eres miembro. */
  group?: Group;
}

// ---------- Aplicaciones de la plataforma ----------
export const APP_IDS = ["cestaco", "gastoco", "favorco", "viajeco", "contadorco"] as const;
export const appIdSchema = z.enum(APP_IDS);
export type AppId = z.infer<typeof appIdSchema>;

// ---------- Grupos (cada grupo tiene todas las apps: cesta, gastos, favores, viajes, contadores) ----------
export const memberNameSchema = z.string().trim().min(1).max(40);
export const newMemberSchema = z.object({
  id: z.string().uuid(), // generado en cliente
  name: memberNameSchema,
});
export const createGroupSchema = z
  .object({
    id: z.string().uuid(), // generado en cliente
    name: z.string().trim().min(1).max(60),
    emoji: z.string().trim().min(1).max(16),
    /** Personas del grupo (incluida quien lo crea). */
    members: z.array(newMemberSchema).min(1).max(30),
    /** Cuál de `members` es quien crea el grupo. */
    meId: z.string().uuid(),
  })
  .refine((g) => g.members.some((m) => m.id === g.meId), { message: "meId debe ser uno de los miembros" })
  .refine((g) => new Set(g.members.map((m) => m.name.toLowerCase())).size === g.members.length, { message: "hay nombres repetidos" });
export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export const updateGroupSchema = z.object({
  name: z.string().trim().min(1).max(60),
  emoji: z.string().trim().min(1).max(16),
  /** Apps que se muestran en el panel del grupo (si no se envía, no cambia). */
  apps: z.array(appIdSchema).max(APP_IDS.length).optional(),
});
/** Orden de mis grupos en la página principal (todos sus ids, ya ordenados). */
export const groupsOrderSchema = z.object({ ids: z.array(z.string().uuid()).max(500) });
export const archiveGroupSchema = z.object({ archived: z.boolean() });
/** Al unirse con una invitación: elegir quién eres entre los miembros sin reclamar, o añadirte con un nombre nuevo. */
export const joinGroupSchema = z.union([
  z.object({ memberId: z.string().uuid() }),
  z.object({ name: memberNameSchema }),
]);
export type JoinGroupInput = z.infer<typeof joinGroupSchema>;
export interface InvitePreview {
  group: Group;
  members: { id: string; name: string; claimed: boolean }[];
  /** Ya perteneces al grupo: no hay que elegir. */
  alreadyMember: boolean;
}
export interface Group {
  id: string;
  name: string;
  emoji: string;
  /** Apps activadas en el panel del grupo. */
  apps: AppId[];
  /** Personales de cada usuario: orden en la página principal (sin él, al final) y si lo tiene archivado. */
  position?: number;
  archived?: boolean;
}
export interface Member {
  id: string;
  name: string;
  /** Cuenta que lo ha reclamado; null = persona sin cuenta todavía. */
  userId: string | null;
  role: "owner" | "member";
}
export interface Invite {
  code: string;
  expiresAt: number;
}

// ---------- Items + sincronización ----------
// Resolución de conflictos: last-write-wins por `updatedAt` (ms, reloj del cliente).
// Los borrados son lógicos (`deleted`) para poder propagarse a otros dispositivos.
export const itemSchema = z.object({
  id: z.string().uuid(),
  /** Lista a la que pertenece. */
  listId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  quantity: z.string().max(50),
  checked: z.boolean(),
  deleted: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
  /** Orden manual (menor = antes). */
  position: z.number().finite(),
});
export type Item = z.infer<typeof itemSchema>;

export const syncRequestSchema = z.object({
  /** Último cursor recibido del servidor para este grupo (0 la primera vez). */
  since: z.number().int().nonnegative(),
  /** Cambios locales pendientes de enviar. */
  // `position` y `listId` opcionales: clientes antiguos (PWA en caché) no los envían y se conservan los del servidor.
  changes: z.array(itemSchema.extend({ position: z.number().finite().optional(), listId: z.string().uuid().optional() })).max(500),
});
export type SyncRequest = z.infer<typeof syncRequestSchema>;

export interface SyncResponse {
  /** Items modificados desde `since` + versión ganadora de los items enviados. */
  items: Item[];
  /** Nuevo cursor a guardar. */
  cursor: number;
}

// ---------- NotasCo: listas (supermercado, frutería, tareas…) + sincronización ----------
// Mismo esquema que los items. La lista original de un grupo (de cuando solo había una) tiene como id el del grupo.
export const DEFAULT_LIST_TITLE = "Lista de la compra";

export const listSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(100),
  createdAt: z.number().int().nonnegative(),
  deleted: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
});
export type List = z.infer<typeof listSchema>;

export const listSyncRequestSchema = z.object({
  since: z.number().int().nonnegative(),
  changes: z.array(listSchema).max(500),
});
export type ListSyncRequest = z.infer<typeof listSyncRequestSchema>;
export interface ListSyncResponse {
  items: List[];
  cursor: number;
}
export * from "./gastoco.js";

// ---------- NotasCo: notas (markdown) + sincronización ----------
// Mismo esquema que los items: LWW por `updatedAt`, borrado lógico, cursor `seq` del servidor.
export const noteSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  /** Contenido en markdown */
  content: z.string().max(50_000),
  createdAt: z.number().int().nonnegative(),
  deleted: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
});
export type Note = z.infer<typeof noteSchema>;

export const noteSyncRequestSchema = z.object({
  since: z.number().int().nonnegative(),
  changes: z.array(noteSchema).max(500),
});
export type NoteSyncRequest = z.infer<typeof noteSyncRequestSchema>;
export interface NoteSyncResponse {
  items: Note[];
  cursor: number;
}

// ---------- GastosCo: gastos + sincronización ----------
// Mismo esquema que los items de CestaCo: LWW por `updatedAt`, borrado lógico, cursor `seq` del servidor.
export const expenseSchema = z.object({
  id: z.string().uuid(),
  description: z.string().trim().min(1).max(200),
  /** Importe en céntimos (entero > 0). */
  amountCents: z.number().int().positive().max(1_000_000_000),
  /** id de usuario que pagó */
  paidBy: z.string().uuid(),
  /** ids de usuario entre los que se reparte (a partes iguales) */
  sharedBy: z.array(z.string().uuid()).min(1).max(100).refine((a) => new Set(a).size === a.length, "duplicados"),
  /** Modo de reparto. */
  split: z.enum(["equal", "shares", "amounts"]).default("equal"),
  /** "shares": partes (enteros ≥ 1) por persona; "amounts": céntimos por persona (suman `amountCents`). */
  shares: z.record(z.string().uuid(), z.number().int().min(0).max(1_000_000_000)).default({}),
  category: z.string().max(16),
  /** Día del gasto, YYYY-MM-DD */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  createdAt: z.number().int().nonnegative(),
  deleted: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
}).refine(
  (e) => e.split !== "amounts" || (Object.values(e.shares).reduce((a, b) => a + b, 0) === e.amountCents && Object.keys(e.shares).every((id) => e.sharedBy.includes(id))),
  { message: "los importes deben sumar el total" },
);
export type Expense = z.infer<typeof expenseSchema>;

export const expenseSyncRequestSchema = z.object({
  since: z.number().int().nonnegative(),
  changes: z.array(expenseSchema).max(500),
});
export type ExpenseSyncRequest = z.infer<typeof expenseSyncRequestSchema>;
export interface ExpenseSyncResponse {
  items: Expense[];
  cursor: number;
}
export * from "./favorco.js";

// ---------- FavoresCo: favores + sincronización ----------
// Mismo esquema que items/gastos: LWW por `updatedAt`, borrado lógico, cursor `seq` del servidor.
export const favorSchema = z.object({
  id: z.string().uuid(),
  description: z.string().trim().min(1).max(300),
  /** quienes hicieron el favor (cada uno recibe los puntos). Al menos uno. */
  madeBy: z.array(z.string().uuid()).min(1).max(100).refine((a) => new Set(a).size === a.length, "duplicados"),
  /** Día del favor, YYYY-MM-DD */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Puntuación -10..+10 (manual o puesta por la IA) */
  score: z.number().int().min(-10).max(10),
  /** true = la puntuó la IA */
  ai: z.boolean(),
  /** comentario de la IA ("" si no hay) */
  aiComment: z.string().max(600),
  /** mote que la IA le asignó a quien hizo el favor ("" si no hay) */
  nickname: z.string().max(40),
  createdAt: z.number().int().nonnegative(),
  deleted: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
});
export type Favor = z.infer<typeof favorSchema>;

export const favorSyncRequestSchema = z.object({
  since: z.number().int().nonnegative(),
  changes: z.array(favorSchema).max(500),
});
export type FavorSyncRequest = z.infer<typeof favorSyncRequestSchema>;
export interface FavorSyncResponse {
  items: Favor[];
  cursor: number;
}

// ---------- FavoresCo: puntuación con IA (configuración por grupo, guardada en el servidor) ----------
export const DEFAULT_LLM_ENDPOINT = "https://api.openai.com/v1/chat/completions";
export const DEFAULT_LLM_MODEL = "gpt-6-luna";

export const llmConfigSchema = z.object({
  /** API compatible con OpenAI (chat/completions) */
  endpoint: z.string().trim().url().max(300),
  model: z.string().trim().min(1).max(100),
  /** Si se omite en una actualización, se conserva la clave actual. Nunca se devuelve. */
  apiKey: z.string().trim().min(8).max(500).optional(),
});
export type LlmConfigInput = z.infer<typeof llmConfigSchema>;
/** Para qué se usa la IA incluida (cada cosa tiene su tope mensual). */
export type AiKind = "favor" | "plan";
export interface AiQuota { used: number; limit: number }
/** IA incluida en el servidor: la usan los grupos sin clave propia. */
export interface IncludedAiStatus {
  provider: string;
  model: string;
  /** Usos de este mes */
  favors: AiQuota;
  plans: AiQuota;
}
export interface LlmConfigStatus {
  /** El grupo puede usar la IA: con su clave o con la incluida */
  configured: boolean;
  /** Endpoint y modelo de la clave propia (o los propuestos por defecto si no hay) */
  endpoint: string;
  model: string;
  /** false si el servidor no puede ofrecer ninguna IA a este grupo */
  available: boolean;
  /** El grupo tiene su propia clave (tiene prioridad sobre la incluida) */
  ownKey: boolean;
  /** false si el servidor no tiene SECRETS_KEY (no puede guardar claves) */
  canStoreKeys: boolean;
  /** null = este servidor no incluye IA */
  included: IncludedAiStatus | null;
}

export const evaluateFavorSchema = z.object({
  description: z.string().trim().min(1).max(300),
  madeBy: z.array(z.string().uuid()).min(1).max(100).refine((a) => new Set(a).size === a.length, "duplicados"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type EvaluateFavorInput = z.infer<typeof evaluateFavorSchema>;
export interface FavorEvaluation {
  score: number;
  comment: string;
  nickname: string;
}
export * from "./viajeco.js";
export * from "./contadorco.js";
export * from "./version.js";
export * from "./notifications.js";
