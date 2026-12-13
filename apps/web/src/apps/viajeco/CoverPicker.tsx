import type { TripPhoto } from "@colegasco/shared";
import { useEffect, useState } from "react";
import { api } from "../../api";

/** Elegir la foto de portada entre los resultados de Unsplash. */
export default function CoverPicker({ groupId, initialQuery, onPick, onBack }: {
  groupId: string; initialQuery: string; onPick: (p: TripPhoto) => void; onBack: () => void;
}) {
  const [q, setQ] = useState(initialQuery);
  const [photos, setPhotos] = useState<TripPhoto[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search(text = q) {
    if (!text.trim()) return;
    setBusy(true); setError("");
    try { setPhotos(await api.tripPhotos(groupId, text)); }
    catch (e) { setPhotos(null); setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Necesitas conexión para buscar fotos"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void search(initialQuery); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  return (
    <div className="stack">
      <button type="button" className="link back-link" onClick={onBack}>← Volver</button>
      <div className="row" style={{ margin: 0 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar foto (p. ej. Roma)" aria-label="Buscar foto" maxLength={100}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} />
        <button type="button" onClick={() => void search()} disabled={busy || !q.trim()}>{busy ? "…" : "Buscar"}</button>
      </div>
      {error && <p className="error">{error}</p>}
      {photos && photos.length === 0 && <p className="muted">Sin resultados. Prueba con otro término.</p>}
      {photos && (
        <ul className="photo-grid">
          {photos.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p)} aria-label={`Foto de ${p.author}`}><img src={p.thumb} alt="" loading="lazy" /></button>
            </li>
          ))}
        </ul>
      )}
      <small className="muted">Fotos de <a href="https://unsplash.com/?utm_source=colegasco&utm_medium=referral" target="_blank" rel="noopener noreferrer">Unsplash</a></small>
    </div>
  );
}
