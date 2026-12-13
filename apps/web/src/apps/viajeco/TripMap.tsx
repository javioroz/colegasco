import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

/** `day` = etiqueta del marcador (nº de día); las ideas (`idea`) van en gris con una "i". */
export interface Pin { id: string; lat: number; lng: number; day: string; title: string; idea?: boolean }
/** Recorrido de un día: sus actividades en orden. */
export interface Route { points: [number, number][] }

/** Mapa OpenStreetMap con las actividades del itinerario (marcador con el nº de día, línea que une cada día) y las ideas con ubicación (en gris). */
export default function TripMap({ pins, routes }: { pins: Pin[]; routes: Route[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { scrollWheelZoom: false }).setView([20, 0], 2);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    for (const r of routes) if (r.points.length > 1) L.polyline(r.points, { className: "route-line", weight: 3, opacity: 0.75, dashArray: "6 6" }).addTo(g);
    for (const p of pins) {
      const icon = L.divIcon({ className: "", html: `<span class="map-pin${p.idea ? " idea" : ""}">${p.day}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] });
      const title = document.createElement("span");
      title.textContent = p.title; // textContent: el título lo escriben los usuarios
      L.marker([p.lat, p.lng], { icon }).bindPopup(title).addTo(g);
    }
    if (pins.length) m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number])), { padding: [30, 30], maxZoom: 15 });
  }, [pins, routes]);

  return <div ref={el} className="trip-map" role="region" aria-label="Mapa de actividades" />;
}
