import { describe, expect, it } from "vitest";
import type { Order, StockItem, StockMovement } from "@/lib/types";
import { buildClose, sheets, type CloseInput } from "./logic";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
const jameson: StockItem = { id: "j", name: "Jameson", unit: "pc", reorderLevel: 0, packSize: 25, packName: "Bottle", cost: 2000 };
const move = (stockId: string, qty: number, reason: StockMovement["reason"], when: number): StockMovement =>
  ({ id: `${reason}${when}`, stockId, qty, reason, ref: "", at: when, location: "shop" });
const sale = (id: string, when: number, total: number, shots: number): Order => ({
  id, receiptNo: id, orderNo: 1, type: "counter", method: "cash", tendered: total, total, cashier: "C",
  status: "paid", prepStatus: "served", printCount: 0, createdAt: when,
  lines: [
    { productId: "p", name: "Jameson", unitPrice: 8000, qty: shots, choices: [], ingredients: [{ stockId: "j", qty: 1 }] },
    { productId: "f", name: "Beef Stew", unitPrice: 7000, qty: 1, choices: [] },
  ],
});
const input = (over: Partial<CloseInput>): CloseInput => ({
  id: "c2", now: at(21, 22), by: "A", orders: [], products: [], stock: [jameson], movements: [], closes: [],
  counted: {}, waste: {}, float: 0, cashCounted: 0, expenses: [], ...over,
});

describe("closing a day", () => {
  const firstDay = buildClose(input({ id: "c1", now: at(20, 22), movements: [move("j", 100, "opening", at(1, 9))], counted: { j: 80 } }));

  it("sets the starting stock on the first close, with nothing missing", () => {
    expect(firstDay.close.data.first).toBe(true);
    expect(firstDay.close.data.drinks[0]).toMatchObject({ expected: 80, counted: 80, missing: 0 });
    expect(firstDay.movements).toEqual([{ stockId: "j", qty: -20, reason: "correction" }]);
  });

  const second = buildClose(input({
    closes: [firstDay.close],
    orders: [sale("o1", at(21, 12), 23000, 2)],
    movements: [
      move("j", 100, "opening", at(1, 9)), { ...move("j", -20, "correction", at(20, 22)), ref: "close:c1" },
      move("j", 25, "purchase", at(21, 9)), move("j", -2, "sale", at(21, 12)),
    ],
    waste: { j: { qty: 1, tag: "spilled" } }, counted: { j: 100 }, float: 10000, cashCounted: 30000,
    expenses: [{ note: "Gas", amount: 3000 }],
  }));

  it("works out what should be there and what is missing", () => {
    expect(second.close.data.drinks[0]).toMatchObject({ opening: 80, added: 25, sold: 2, waste: 1, expected: 102, counted: 100, missing: 2, sales: 16000 });
    expect(second.movements).toEqual([
      { stockId: "j", qty: -1, reason: "wastage", tag: "spilled" },
      { stockId: "j", qty: -2, reason: "correction" },
    ]);
  });

  it("concludes with profit, losses, kitchen money, expenses and cash", () => {
    const s = sheets([second.close]);
    expect(s.drinks[0]).toMatchObject({ costOfSold: 4000, wasteLoss: 2000, missingLoss: 4000, profit: 6000, price: 8000, cost: 2000 });
    expect(s.totals).toMatchObject({ drinkProfit: 6000, kitchen: 7000, expenses: 3000, result: 10000 });
    expect(s.cash).toMatchObject({ expected: 30000, counted: 30000, difference: 0 });
  });

  it("takes only cash expenses off the drawer", () => {
    const data = { ...second.close.data, expenses: [{ note: "Gas", amount: 3000 }, { note: "Vegetables", amount: 5000, method: "momo" as const }] };
    const s = sheets([{ ...second.close, data }]);
    expect(s.totals.expenses).toBe(8000);
    expect(s.cash).toMatchObject({ expected: 30000, difference: 0 });
  });

  it("never counts a sale in two closes", () => {
    const third = buildClose(input({ id: "c3", now: at(22, 22), closes: [firstDay.close, second.close], orders: [sale("o1", at(21, 12), 23000, 2)] }));
    expect(third.close.data.payments.cash).toBe(0);
  });
});
