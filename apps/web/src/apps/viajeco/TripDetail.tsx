import { BOOKING_TYPES, tripDates, type BookingType } from "@colegasco/shared";
import { fmtDay } from "./format";
import { useCallback, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import Dock from "../../components/Dock";
import { CalendarIcon, HomeIcon, TicketIcon } from "../../components/icons";
import type { LDoc, LocalTripDoc } from "../../db";
import { useGroupMembers } from "../../members";
import BookingsTab from "./BookingsTab";
import { TYPE_LABEL } from "./BookingModal";
import ItineraryTab from "./ItineraryTab";
import SummaryTab from "./SummaryTab";
import TripHero from "./TripHero";
import TripModal from "./TripModal";
import type { TripSync } from "./ViajeContent";
import { tripContents } from "./useTrips";

type Tab = "summary" | "itinerary" | "bookings";
/** Qué crea el botón + del dock (la pestaña lo abre y lo cierra). */
export type Adding = "task" | "idea" | { day: string } | { type: BookingType } | null;

export default function TripDetail({ groupId, trip, docs, ts }: { groupId: string; trip: LDoc<"trip">; docs: LocalTripDoc[]; ts: TripSync }) {
  const [tab, setTab] = useState<Tab>("summary");
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState<Adding>(null);
  const closeAdd = useCallback(() => setAdding(null), []);
  const nav = useNavigate();
  const { members, nameOf } = useGroupMembers(groupId);
  const all = tripContents(docs, trip.id);
  // las ideas ya añadidas al itinerario dejan de mostrarse (vuelven si se borra la actividad)
  const usedIdeas = new Set(all.activities.map((a) => a.data.ideaId));
  const contents = { ...all, ideas: all.ideas.filter((i) => !usedIdeas.has(i.id)) };
  const onChange = () => void ts.sync();

  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: "summary", label: "Resumen", icon: <HomeIcon /> },
    { id: "itinerary", label: "Itinerario", icon: <CalendarIcon /> },
    { id: "bookings", label: "Reservas", icon: <TicketIcon /> },
  ];

  return (
    <>
      <TripHero trip={trip} onEdit={() => setEditing(true)} />

      {tab === "summary" && <SummaryTab groupId={groupId} trip={trip} {...contents} members={members} nameOf={nameOf} onChange={onChange} adding={adding} onAddClose={closeAdd} />}
      {tab === "itinerary" && <ItineraryTab groupId={groupId} trip={trip} {...contents} onChange={onChange} adding={adding && typeof adding === "object" && "day" in adding ? adding : null} onAddClose={closeAdd} />}
      {tab === "bookings" && <BookingsTab groupId={groupId} trip={trip} bookings={contents.bookings} onChange={onChange} adding={adding && typeof adding === "object" && "type" in adding ? adding : null} onAddClose={closeAdd} />}

      <Dock<Tab>
        tabs={tabs} value={tab} onChange={(t) => { setAdding(null); setTab(t); }}
        add={tab === "summary"
          ? { label: "Añadir tarea o idea", menu: [{ label: "Tarea", onClick: () => setAdding("task") }, { label: "Idea", onClick: () => setAdding("idea") }] }
          : tab === "itinerary"
            ? { label: "Añadir actividad", menu: tripDates(trip.data.startDate, trip.data.endDate).map((day, n) => ({ label: `Día ${n + 1} · ${fmtDay(day)}${trip.data.dayTitles?.[day] ? ` · ${trip.data.dayTitles[day]}` : ""}`, onClick: () => setAdding({ day }) })) }
            : { label: "Añadir reserva", menu: BOOKING_TYPES.map((type) => ({ label: TYPE_LABEL[type], onClick: () => setAdding({ type }) })) }}
      />

      <TripModal target={editing ? trip : null} groupId={groupId} exportable={{ ideas: contents.ideas, activities: contents.activities }} onClose={() => setEditing(false)} onSaved={onChange}
        onDeleted={() => nav(`/g/${groupId}/viajeco`, { replace: true })} />
    </>
  );
}
