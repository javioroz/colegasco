import assert from "node:assert/strict";
import { test } from "node:test";
import { applyCounterOps, counterLeaders, counterSchema, SINGLE } from "./contadorco.js";

const C = "00000000-0000-4000-8000-000000000001";
const ANA = "00000000-0000-4000-8000-00000000000a";
const op = (delta: number, member = SINGLE, round = 0, counterId = C) => ({ counterId, member, delta, round });
const single = { id: C, kind: "single" as const, round: 0, values: { [SINGLE]: 5 } };

test("dos +1 simultáneos suman dos", () => {
  assert.deepEqual(applyCounterOps(single, [op(1), op(1)]), { [SINGLE]: 7 });
  assert.deepEqual(single.values, { [SINGLE]: 5 }, "no modifica el original");
});

test("se ignoran los incrementos de otra partida, de otro contador o de otro tipo", () => {
  assert.deepEqual(applyCounterOps({ ...single, round: 1, values: {} }, [op(3), op(1, SINGLE, 1)]), { [SINGLE]: 1 });
  assert.deepEqual(applyCounterOps(single, [op(1, SINGLE, 0, ANA), op(1, ANA)]), { [SINGLE]: 5 });
  assert.deepEqual(applyCounterOps({ ...single, kind: "members", values: {} }, [op(1), op(-2, ANA)]), { [ANA]: -2 });
});

test("en cabeza: el más alto, también en empate parcial, pero nadie si todos van igual", () => {
  assert.deepEqual([...counterLeaders([{ id: "a", value: 2 }, { id: "b", value: 5 }, { id: "c", value: 5 }])], ["b", "c"]);
  assert.equal(counterLeaders([{ id: "a", value: 0 }, { id: "b", value: 0 }]).size, 0);
  assert.equal(counterLeaders([]).size, 0);
});

test("el título es obligatorio y el valor inicial, entero", () => {
  const c = { id: C, title: "Vidas", kind: "single", members: [], initial: 20, round: 0, createdAt: 1, deleted: false, updatedAt: 1 };
  assert.ok(counterSchema.safeParse(c).success);
  assert.ok(!counterSchema.safeParse({ ...c, title: "  " }).success);
  assert.ok(!counterSchema.safeParse({ ...c, initial: 1.5 }).success);
});

test("color y posición son opcionales, y el color debe ser uno de la lista", () => {
  const c = { id: C, title: "Vidas", kind: "single", members: [], initial: 0, round: 0, createdAt: 1, deleted: false, updatedAt: 1 };
  assert.ok(counterSchema.safeParse({ ...c, color: "lila", position: 1.5 }).success);
  assert.ok(counterSchema.safeParse({ ...c, color: null, position: null }).success);
  assert.ok(!counterSchema.safeParse({ ...c, color: "#ff0000" }).success);
});
