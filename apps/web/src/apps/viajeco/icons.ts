import type { BookingType } from "@colegasco/shared";

// Reglas en orden: gana la primera que coincide. Español e inglés. Sin \b tras letras acentuadas (JS no las trata como "palabra").
const rules: [RegExp, string][] = [
  [/barco|ferry|lancha|kayak|canoa|velero|catamar[aá]n|crucero|boat|sailing|cruise|\bship\b|speedboat|paddle ?board/i, "🛥️"],
  [/restaur|cena|comida|almuerzo|desayuno|brunch|tapas|pizz|pasta|sushi|helad|caf[eé]\b|cafeter|\bbar\b|vino|cervec|dinner|lunch|breakfast|\bmeal\b|coffee|\bpub\b|winery|brewery|ice cream|bakery|panader/i, "🍽️"],
  [/museo|galer[ií]a|catedral|iglesia|bas[ií]lica|palacio|castillo|coliseo|templo|monumento|ruinas|plaza|torre|museum|gallery|cathedral|church|palace|castle|temple|monument|ruins|\bsquare\b|\btower\b|landmark/i, "🏛️"],
  [/playa|calas?\b|snorkel|surf|nadar|piscina|beach|swim|pool|diving|bucear/i, "🏖️"],
  [/senderismo|ruta|paseo|parque|monte|monta[nñ]a|cascada|lago|mirador|excursi[oó]n|hike|hiking|trek|trail|\bpark\b|mountain|waterfall|\blake\b|viewpoint|walk\b/i, "🥾"],
  [/compras|tienda|mercado|outlet|souvenir|shopping|\bshop\b|market|\bmall\b/i, "🛍️"],
  [/vuelo|aeropuerto|flight|airport/i, "✈️"],
  [/tren|estaci[oó]n|metro|train|station|subway/i, "🚆"],
  [/\bbus\b|autob[uú]s/i, "🚌"],
  [/hotel|hostal|hostel|check.?in|check.?out|apartamento|alojamiento|apartment|accommodation|airbnb/i, "🏨"],
  [/fiesta|copas|discoteca|\bclub\b|concierto|bailar|party|nightlife|concert|dancing/i, "🎉"],
  [/\bspa\b|masaje|relax|massage/i, "💆"],
  [/\bfotos?\b|photos?\b|photoshoot/i, "📸"],
];

/** Icono orientativo de una actividad según su título/ubicación. */
export function activityIcon(title: string, location = ""): string {
  const text = `${title} ${location}`;
  return rules.find(([re]) => re.test(text))?.[1] ?? "🗓️";
}

const transport: [RegExp, string][] = [
  [/vuelo|avi[oó]n|flight|airline|plane|ryanair|vueling|iberia/i, "✈️"],
  [/tren|renfe|\bave\b|train|metro|subway/i, "🚆"],
  [/\bbus\b|autob[uú]s|flixbus/i, "🚌"],
  [/barco|ferry|lancha|kayak|canoa|velero|catamar[aá]n|crucero|boat|cruise|\bship\b/i, "🛥️"],
  [/coche|alquiler|rent|taxi|transfer|\bcar\b/i, "🚗"],
];

/** Icono de una reserva según su tipo (y, en transportes, según el medio). */
export function bookingIcon(type: BookingType, title: string): string {
  if (type === "alojamiento") return "🏨";
  if (type === "otros") return "🎟️";
  return transport.find(([re]) => re.test(title))?.[1] ?? "🧭";
}
