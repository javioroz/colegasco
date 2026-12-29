import { DEFAULT_LLM_ENDPOINT, DEFAULT_LLM_MODEL, type LlmConfigStatus } from "@colegasco/shared";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../api";

const PRESETS = [
  { name: "OpenAI", endpoint: "https://api.openai.com/v1/chat/completions", model: "gpt-6-luna" },
  { name: "OpenRouter", endpoint: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-6-luna" },
  { name: "Groq", endpoint: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile" },
  { name: "Mistral", endpoint: "https://api.mistral.ai/v1/chat/completions", model: "mistral-small-latest" },
];

/** Sección de los ajustes de un grupo: la IA que puntúa los favores y completa los itinerarios (la incluida o una clave propia). */
export default function FavorSettings({ groupId, open, isOwner }: { groupId: string; open: boolean; isOwner: boolean }) {
  const [status, setStatus] = useState<LlmConfigStatus | null>(null);
  const [offline, setOffline] = useState(false);
  const [endpoint, setEndpoint] = useState(DEFAULT_LLM_ENDPOINT);
  const [model, setModel] = useState(DEFAULT_LLM_MODEL);
  const [apiKey, setApiKey] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  // Opción marcada: la IA de ColegasCo (por defecto) o una clave propia. Elegir la clave propia solo cuenta al guardarla.
  const [wantsOwn, setWantsOwn] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMsg(""); setOffline(false);
    api.llmConfig(groupId)
      .then((s) => { setStatus(s); setEndpoint(s.endpoint); setModel(s.model); setWantsOwn(s.ownKey); })
      .catch(() => setOffline(true));
  }, [open, groupId]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg(""); setSaving(true);
    try {
      const s = await api.saveLlmConfig(groupId, { endpoint, model, ...(apiKey ? { apiKey } : {}) });
      setStatus(s); setApiKey(""); setMsg("Guardado");
    } catch (err) {
      setMsg(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Necesitas conexión para guardar");
    } finally { setSaving(false); }
  }

  async function remove() {
    if (!confirm(included ? "¿Usar la IA de ColegasCo? Se borrará la clave guardada de este grupo." : "¿Quitar la IA de este grupo? Se borrará la clave guardada.")) return;
    try {
      await api.deleteLlmConfig(groupId);
      setStatus((s) => s && { ...s, ownKey: false, configured: !!s.included, available: s.canStoreKeys || !!s.included });
      setApiKey(""); setWantsOwn(false); setMsg(included ? "Ahora se usa la IA de ColegasCo" : "IA desactivada");
    }
    catch { setMsg("Necesitas conexión"); }
  }

  const included = status?.included ?? null;

  function choose(own: boolean) {
    setMsg("");
    if (!own && status?.ownKey) void remove(); // pide confirmación: borra la clave guardada
    else setWantsOwn(own);
  }

  const keyForm = status && isOwner && status.canStoreKeys && (
    <form onSubmit={save} className="stack">
      <p className="muted" style={{ margin: 0 }}><small>
        Tu clave API (compatible con OpenAI) se guarda <strong>cifrada en el servidor</strong> y no se envía a ningún otro dispositivo.
      </small></p>
      <label className="field">
        <span>Proveedor</span>
        <select value={PRESETS.find((p) => p.endpoint === endpoint)?.name ?? "Otro"}
          onChange={(e) => { const p = PRESETS.find((x) => x.name === e.target.value); if (p) { setEndpoint(p.endpoint); setModel(p.model); } }}>
          {PRESETS.map((p) => <option key={p.name}>{p.name}</option>)}
          <option>Otro</option>
        </select>
      </label>
      <label className="field"><span>Endpoint</span><input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} required maxLength={300} inputMode="url" /></label>
      <label className="field"><span>Modelo</span><input value={model} onChange={(e) => setModel(e.target.value)} required maxLength={100} /></label>
      <label className="field">
        <span>Clave de la API</span>
        <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" spellCheck={false}
          placeholder={status.ownKey ? "•••••••• (guardada; déjalo vacío para conservarla)" : "sk-…"} required={!status.ownKey} />
      </label>
      <button disabled={saving}>{saving ? "Guardando…" : status.ownKey ? "Guardar cambios" : included ? "Usar mi clave" : "Activar IA"}</button>
      {status.ownKey && !included && <button type="button" className="danger" onClick={remove}>Quitar la IA</button>}
    </form>
  );

  return (
    <section>
      <h3>Funciones con IA</h3>
      {offline && <p className="muted">No se pudo cargar (¿sin conexión?).</p>}
      {!offline && !status && <p className="muted">Cargando…</p>}

      {status && !status.available && <p className="error">El servidor no tiene activadas las funciones con IA (falta SECRETS_KEY).</p>}

      {status && <p className="muted" style={{ margin: 0 }}><small>
        En FavoresCo: pide a la IA que puntúe un favor.<br />
        En ViajesCo: pide a la IA que auto-complete el itinerario y sugiera ideas para tu viaje.
      </small></p>}

      {included && status && isOwner && (status.canStoreKeys || status.ownKey) && (
        <ul className="check-list" role="radiogroup" aria-label="Qué IA usa el grupo">
          <li><label>
            <input type="radio" name="group-ai" checked={!wantsOwn} onChange={() => choose(false)} />
            <span>IA de ColegasCo (gratis)<br /><small className="muted">Predeterminada. No hay que configurar nada.</small></span>
          </label></li>
          <li><label>
            <input type="radio" name="group-ai" checked={wantsOwn} onChange={() => choose(true)} />
            <span>Mi propia clave API<br /><small className="muted">Sin tope mensual. La pagas tú a tu proveedor.</small></span>
          </label></li>
        </ul>
      )}

      {included && !status?.ownKey && !wantsOwn && (
        <p className="muted">
          {!isOwner && <>Este grupo usa la IA de ColegasCo (gratis).<br /></>}
          <small>
            Este mes: {included.favors.used} de {included.favors.limit} favores y {included.plans.used} de {included.plans.limit} itinerarios.<br />
            Al usarla se envía a {included.provider} el favor, el nombre del grupo, quién lo hizo y sus últimos favores, o el itinerario del viaje.
          </small>
        </p>
      )}

      {status && !isOwner && !(included && !status.ownKey) && (
        <p className="muted">
          {status.ownKey ? `Activada · modelo ${status.model}.` : "No configurada."}{" "}
          El administrador del grupo (su creador) es quien tiene que configurar la IA.
        </p>
      )}

      {included && wantsOwn && !status?.ownKey && <p className="muted"><small>Hasta que guardes tu clave, el grupo sigue usando la IA de ColegasCo.</small></p>}
      {(!included || wantsOwn) && keyForm}
      {msg && <p className={["Guardado", "IA desactivada", "Ahora se usa la IA de ColegasCo"].includes(msg) ? "muted" : "error"}>{msg}</p>}
    </section>
  );
}
