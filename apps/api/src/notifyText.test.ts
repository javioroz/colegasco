import assert from "node:assert/strict";
import { test } from "node:test";
import { SETTLEMENT_CATEGORY } from "@colegasco/shared";
import { expensesText, favorsText, itemsText } from "./notifyText.js";

const names = new Map([["a", "Ana"], ["l", "Luis"], ["m", "Marta"]]);
const ana = { id: "a", name: "Ana" };
const expense = (description: string, amountCents: number, category = "🍕") => ({ description, amountCents, category, paidBy: "l", sharedBy: ["m"] });
/** Intl separa el importe y el símbolo con un espacio duro. */
const plain = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null;

test("gastos: uno, varios y pagos de deudas", () => {
  assert.equal(plain(expensesText("Ana", [expense("Cena", 3050)], names)), "Ana ha añadido un gasto: Cena (30,50 €)");
  assert.equal(plain(expensesText("Ana", [expense("Cena", 3050), expense("Taxi", 1200)], names)), "Ana ha añadido 2 gastos: Cena (30,50 €) y Taxi (12,00 €)");
  assert.equal(plain(expensesText("Ana", [expense("Liquidación de deuda", 2000, SETTLEMENT_CATEGORY)], names)), "Ana ha registrado un pago de 20,00 € de Luis a Marta");
});

test("favores: propio, de otras personas y varios", () => {
  const f = (madeBy: string[], score = 5) => ({ description: "Bajar la basura", score, madeBy });
  assert.equal(favorsText(ana, [f(["a"])], names), "Ana ha añadido un favor: Bajar la basura (+5)");
  assert.equal(favorsText(ana, [f(["l", "m"], -3)], names), "Ana ha añadido un favor de Luis y Marta: Bajar la basura (-3)");
  assert.equal(favorsText(ana, [f(["a"]), f(["l"])], names), "Ana ha añadido 2 favores: Bajar la basura y Bajar la basura");
});

test("listas: cantidades, muchos items resumidos y varias listas", () => {
  const items = ["Leche", "Pan", "Huevos", "Café", "Arroz"].map((name) => ({ name, quantity: name === "Leche" ? "2 L" : "", list: "Súper" }));
  assert.equal(itemsText("Ana", items.slice(0, 1)), "Ana ha añadido a «Súper»: Leche (2 L)");
  assert.equal(itemsText("Ana", items.slice(0, 4)), "Ana ha añadido a «Súper»: Leche (2 L), Pan, Huevos y Café");
  assert.equal(itemsText("Ana", items), "Ana ha añadido a «Súper»: Leche (2 L), Pan, Huevos y 2 más");
  assert.equal(itemsText("Ana", [...items.slice(0, 2), { name: "Peras", quantity: "", list: "Frutería" }]), "Ana ha añadido a «Súper»: Leche (2 L) y Pan · «Frutería»: Peras");
});

test("si se borró todo antes de avisar, no hay aviso", () => {
  assert.equal(expensesText("Ana", [], names), null);
  assert.equal(favorsText(ana, [], names), null);
  assert.equal(itemsText("Ana", []), null);
});
