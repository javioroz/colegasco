import { isSettlement } from "@colegasco/shared";

// Textos de las notificaciones (sin base de datos, para poder probarlos).

export interface AddedExpense { description: string; amountCents: number; category: string; paidBy: string; sharedBy: string[] }
export interface AddedFavor { description: string; score: number; madeBy: string[] }
export interface AddedItem { name: string; quantity: string; /** Título de su lista. */ list: string }
type Names = Map<string, string>;

const eurFmt = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const eur = (cents: number) => eurFmt.format(cents / 100);
const listFmt = new Intl.ListFormat("es", { type: "conjunction" });
const list = (parts: string[]) => listFmt.format(parts);
const SHOWN = 4; // a partir de aquí se resume con «y N más»: un aviso largo se corta en el móvil
const brief = (parts: string[]) =>
  parts.length <= SHOWN ? list(parts) : `${parts.slice(0, SHOWN - 1).join(", ")} y ${parts.length - SHOWN + 1} más`;
const nameOf = (names: Names, id: string) => names.get(id) ?? "alguien";

/** null si no queda nada de lo que avisar. */
export function expensesText(author: string, expenses: AddedExpense[], names: Names): string | null {
  if (!expenses.length) return null;
  if (expenses.length === 1) {
    const e = expenses[0]!;
    if (isSettlement(e)) return `${author} ha registrado un pago de ${eur(e.amountCents)} de ${nameOf(names, e.paidBy)} a ${list(e.sharedBy.map((id) => nameOf(names, id)))}`;
    return `${author} ha añadido un gasto: ${e.description} (${eur(e.amountCents)})`;
  }
  const what = expenses.every(isSettlement) ? "ha registrado" : "ha añadido";
  const noun = expenses.every(isSettlement) ? "pagos" : "gastos";
  return `${author} ${what} ${expenses.length} ${noun}: ${brief(expenses.map((e) => `${e.description} (${eur(e.amountCents)})`))}`;
}

export function favorsText(author: { id: string; name: string }, favors: AddedFavor[], names: Names): string | null {
  if (!favors.length) return null;
  if (favors.length > 1) return `${author.name} ha añadido ${favors.length} favores: ${brief(favors.map((f) => f.description))}`;
  const f = favors[0]!;
  const own = f.madeBy.length === 1 && f.madeBy[0] === author.id;
  const by = own ? "" : ` de ${list(f.madeBy.map((id) => nameOf(names, id)))}`;
  return `${author.name} ha añadido un favor${by}: ${f.description} (${f.score > 0 ? "+" : ""}${f.score})`;
}

export function itemsText(author: string, items: AddedItem[]): string | null {
  if (!items.length) return null;
  const byList = new Map<string, string[]>();
  for (const i of items) byList.set(i.list, [...(byList.get(i.list) ?? []), i.quantity ? `${i.name} (${i.quantity})` : i.name]);
  return `${author} ha añadido a ${[...byList].map(([list, names]) => `«${list}»: ${brief(names)}`).join(" · ")}`;
}
