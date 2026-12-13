import { BOOKING_TYPES, type BookingType } from "@colegasco/shared";
import { useState } from "react";
import type { LDoc } from "../../db";
import { AttachmentThumb } from "./Attachments";
import BookingModal, { END_LABEL, type BookingTarget } from "./BookingModal";
import { fmtDatePart, fmtTimePart, isUrl } from "./format";
import { bookingIcon } from "./icons";

const SECTIONS: Record<BookingType, { title: string; empty: string }> = {
  transporte: { title: "Transportes", empty: "Vuelos, trenes, autobuses, coches de alquiler…" },
  alojamiento: { title: "Alojamientos", empty: "Hoteles, apartamentos, hostels…" },
  otros: { title: "Otros", empty: "Entradas, excursiones, restaurantes…" },
};

export default function BookingsTab({ groupId, trip, bookings, onChange, adding, onAddClose }: {
  groupId: string; trip: LDoc<"trip">; bookings: LDoc<"booking">[]; onChange: () => void;
  /** El + del dock pide crear una reserva del tipo elegido. */
  adding: { type: BookingType } | null; onAddClose: () => void;
}) {
  const [picked, setTarget] = useState<BookingTarget | null>(null);
  const target: BookingTarget | null = adding ?? picked;

  return (
    <>
      {BOOKING_TYPES.map((type) => {
        const list = bookings.filter((b) => b.data.type === type).sort((a, b) => a.data.start.localeCompare(b.data.start) || a.id.localeCompare(b.id));
        return (
          <section key={type}>
            <div className="row between">
              <h3 className="section-title" style={{ margin: 0 }}>{SECTIONS[type].title}</h3>
            </div>
            <ul className="cards">
              {list.map((b) => <Ticket key={b.id} groupId={groupId} booking={b} onOpen={() => setTarget(b)} />)}
              {list.length === 0 && <li className="muted"><small>{SECTIONS[type].empty}</small></li>}
            </ul>
          </section>
        );
      })}
      <BookingModal target={target} groupId={groupId} trip={trip} onClose={() => { setTarget(null); onAddClose(); }} onChange={onChange} />
    </>
  );
}

const ENDS: Record<BookingType, [string, string]> = { transporte: ["Salida", "Llegada"], alojamiento: ["Entrada", "Salida"], otros: ["Inicio", "Fin"] };

/** Reserva con aspecto de billete: icono, horas destacadas, línea de corte y código/adjuntos abajo. */
function Ticket({ groupId, booking: b, onOpen }: { groupId: string; booking: LDoc<"booking">; onOpen: () => void }) {
  const [from, to] = ENDS[b.data.type];
  const hasFoot = b.data.code || b.data.provider || b.data.attachments.length > 0;
  return (
    <li className="ticket">
      <button className="ticket-top" onClick={onOpen}>
        <span className="ticket-icon" aria-hidden="true">{bookingIcon(b.data.type, b.data.title)}</span>
        <span className="exp-main">
          <span className="exp-desc">{b.data.title}</span>
          {b.data.description && <span className="exp-detail">{b.data.description}</span>}
        </span>
      </button>
      <div className="ticket-times">
        <div><small>{from}</small><strong>{fmtTimePart(b.data.start)}</strong><span>{fmtDatePart(b.data.start)}</span></div>
        <span className="ticket-arrow" aria-hidden="true">→</span>
        <div className="end"><small>{to}</small><strong>{fmtTimePart(b.data.end)}</strong><span>{fmtDatePart(b.data.end)}</span></div>
      </div>
      {hasFoot && (
        <>
          <div className="ticket-perf" aria-hidden="true" />
          <div className="ticket-foot">
            {b.data.code && <div><small>Código</small><code>{b.data.code}</code></div>}
            {b.data.provider && (isUrl(b.data.provider)
              ? <a className="link" href={b.data.provider} target="_blank" rel="noopener noreferrer">{b.data.provider.replace(/^https?:\/\//, "")}</a>
              : <span className="exp-detail">{b.data.provider}</span>)}
            {b.data.attachments.length > 0 && (
              <div className="att-row">{b.data.attachments.map((a) => <AttachmentThumb key={a.id} groupId={groupId} att={a} />)}</div>
            )}
          </div>
        </>
      )}
    </li>
  );
}
