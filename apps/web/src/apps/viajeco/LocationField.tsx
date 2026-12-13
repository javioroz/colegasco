import { useState } from "react";

export interface Place { location: string; lat: number | null; lng: number | null }

interface Result { display_name: string; name?: string; lat: string; lon: string }

/**
 * Ubicación con búsqueda en OpenStreetMap (Nominatim): escribe, pulsa Buscar y elige una sugerencia.
 * Solo busca al pulsar (la política de Nominatim no permite autocompletar); el texto libre también vale, pero sin mapa.
 */
export default function LocationField({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  const [results, setResults] = useState<Result[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search() {
    const q = value.location.trim();
    if (!q) return;
    setBusy(true); setError(""); setResults(null);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=es&q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error();
      setResults(await res.json());
    } catch {
      setError("No se pudo buscar (¿sin conexión?)");
    } finally { setBusy(false); }
  }

  const pick = (r: Result) => {
    onChange({ location: r.display_name.slice(0, 200), lat: Number(r.lat), lng: Number(r.lon) });
    setResults(null);
  };

  return (
    <div className="field">
      <div className="row" style={{ margin: 0 }}>
        <input
          placeholder="Ubicación (opcional)" value={value.location} maxLength={200} aria-label="Ubicación"
          // al editar el texto las coordenadas dejan de ser válidas
          onChange={(e) => onChange({ location: e.target.value, lat: null, lng: null })}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }}
        />
        <button type="button" onClick={search} disabled={busy || !value.location.trim()}>{busy ? "…" : "Buscar"}</button>
      </div>
      {value.lat !== null && <small className="muted">📍 Se mostrará en el mapa</small>}
      {error && <small className="error">{error}</small>}
      {results && (
        <ul className="place-results">
          {results.map((r, i) => <li key={i}><button type="button" onClick={() => pick(r)}>{r.display_name}</button></li>)}
          {results.length === 0 && <li className="muted"><small>Sin resultados. Prueba con otro texto (puedes dejar la ubicación como texto).</small></li>}
        </ul>
      )}
    </div>
  );
}
