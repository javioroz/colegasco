import { tripDays } from "@colegasco/shared";
import { useEffect, useRef } from "react";
import { useHeroMode } from "../../components/HeroMode";
import type { LDoc } from "../../db";
import { todayISO } from "../../dates";
import { fmtRange } from "./format";

const MAX = 220; // alto de la portada (px) sin scroll
const MIN = 52; // alto una vez encogida: lo que mide el header de la app

export function countdown(start: string, end: string, today = todayISO()): string {
  if (today < start) {
    const n = tripDays(today, start) - 1;
    return n === 1 ? "Mañana" : `Faltan ${n} días`;
  }
  if (today <= end) return today === start ? "¡Hoy empieza!" : `Día ${tripDays(start, today)} de ${tripDays(start, end)}`;
  return "Viaje finalizado";
}

/**
 * Portada del viaje: foto de fondo, nombre y fechas. Al hacer scroll se encoge hasta la altura del header
 * y se queda fija arriba. El header de la app pasa a ser transparente y se superpone a ella.
 */
export default function TripHero({ trip, onEdit }: { trip: LDoc<"trip">; onEdit: () => void }) {
  useHeroMode();
  const ref = useRef<HTMLElement>(null);
  const d = trip.data;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const p = Math.min(1, Math.max(0, window.scrollY / (MAX - MIN)));
      el.style.setProperty("--p", String(p));
      el.style.setProperty("--h", `${MAX - p * (MAX - MIN)}px`);
      el.dataset.collapsed = p > 0.5 ? "1" : ""; // ya encogida: el nombre deja de ser pulsable
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);

  return (
    <>
      <div className="hero-spacer" />
      <header ref={ref} className="trip-hero" style={d.cover ? { backgroundImage: `url("${d.cover.url}")` } : undefined}>
        <div className="hero-shade" />
        <div className="hero-inner">
          <button className="hero-edit" onClick={onEdit} aria-label="Editar viaje: nombre, fechas e imagen">
            <h2 className="hero-title"><span aria-hidden="true">{d.emoji}</span> {d.name}</h2>
            <span className="hero-dots" aria-hidden="true">⋯</span>
          </button>
          <p className="hero-sub">{fmtRange(d.startDate, d.endDate)} · {countdown(d.startDate, d.endDate)}</p>
        </div>
        {d.cover && (
          <a className="hero-credit" href={d.cover.authorUrl} target="_blank" rel="noopener noreferrer">
            Foto: {d.cover.author} / <u>Unsplash</u>
          </a>
        )}
      </header>
    </>
  );
}
