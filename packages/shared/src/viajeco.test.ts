import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, tripDataSchema, tripDates, tripExportSchema } from "./viajeco.js";

test("addDays cruza meses y años", () => {
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.deepEqual(tripDates("2026-01-30", "2026-02-01"), ["2026-01-30", "2026-01-31", "2026-02-01"]);
});

test("tripExportSchema acepta un itinerario válido y rechaza otros formatos", () => {
  const ok = {
    format: "colegasco-trip", version: 1,
    trip: { emoji: "✈️", name: "Roma", description: "", days: 3 },
    ideas: [{ title: "Pizza", description: "", location: "", lat: null, lng: null }],
    activities: [{ dayIndex: 0, time: "", title: "Coliseo", description: "", location: "Roma", lat: 41.89, lng: 12.49, position: 1 }],
  };
  assert.ok(tripExportSchema.safeParse(ok).success);
  assert.ok(!tripExportSchema.safeParse({ ...ok, format: "otro" }).success);
  assert.ok(!tripExportSchema.safeParse({ ...ok, activities: [{ ...ok.activities[0], dayIndex: -1 }] }).success);
});

test("títulos de día: opcionales en el viaje y en el itinerario exportado", () => {
  const trip = { emoji: "✈️", name: "Roma", startDate: "2026-05-01", endDate: "2026-05-03", description: "" };
  assert.deepEqual(tripDataSchema.parse(trip).dayTitles, {}); // viajes antiguos sin el campo
  assert.equal(tripDataSchema.parse({ ...trip, dayTitles: { "2026-05-01": "  Día de vuelo " } }).dayTitles["2026-05-01"], "Día de vuelo");
  assert.ok(!tripDataSchema.safeParse({ ...trip, dayTitles: { "1 de mayo": "Vuelo" } }).success);
  assert.ok(!tripDataSchema.safeParse({ ...trip, dayTitles: { "2026-05-01": "" } }).success);
  assert.ok(!tripDataSchema.safeParse({ ...trip, dayTitles: { "2026-05-01": "x".repeat(81) } }).success);

  const exp = { format: "colegasco-trip", version: 1, trip: { emoji: "✈️", name: "Roma", description: "", days: 3 }, ideas: [], activities: [] };
  assert.deepEqual(tripExportSchema.parse(exp).dayTitles, []); // archivos antiguos
  assert.ok(tripExportSchema.safeParse({ ...exp, dayTitles: [{ dayIndex: 2, title: "Día de playa" }] }).success);
});
