import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, tripDates, tripExportSchema } from "./viajeco.js";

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
