import { describe, expect, it } from "vitest";
import type { Order, Product, StockItem, StockMovement } from "@/lib/types";
import {
  activity, dayKey, monthKey, movementSummary, profitReport, rangeFor, spend, toCsv, wasteByTag, weekStart,
} from "./logic";

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();
const mv = (id: string, stockId: string, qty: number, reason: StockMovement["reason"], when: number, extra: Partial<StockMovement> = {}): StockMovement =>
  ({ id, stockId, qty, reason, ref: "", at: when, ...extra });

const day = rangeFor("day", "2026-12-20");

describe("period helpers", () => {
  it("keys a day and a month from a timestamp", () => {
    expect(dayKey(at(2026, 12, 21, 13))).toBe("2026-12-21");
    expect(monthKey(at(2026, 12, 21, 13))).toBe("2026-12");
    expect(monthKey(at(2026, 1, 5))).toBe("2026-01");
  });

  it("finds the Monday of the week (21 Dec 2026 is a Monday)", () => {
    expect(weekStart(at(2026, 12, 23, 10))).toBe(at(2026, 12, 21, 0));
    expect(weekStart(at(2026, 12, 21, 12))).toBe(at(2026, 12, 21, 0));
    expect(weekStart(at(2026, 12, 27, 23))).toBe(at(2026, 12, 21, 0));
  });

  it("ranges a day, a week and a month, end excluded", () => {
    expect(day).toEqual({ kind: "day", from: at(2026, 12, 20, 0), to: at(2026, 12, 21, 0) });
    expect(rangeFor("week", "2026-12-23")).toEqual({ kind: "week", from: at(2026, 12, 21, 0), to: at(2026, 12, 28, 0) });
    expect(rangeFor("month", "2026-12")).toEqual({ kind: "month", from: at(2026, 12, 1, 0), to: at(2027, 1, 1, 0) });
    expect(rangeFor("month", "2026-1")).toEqual({ kind: "month", from: at(2026, 1, 1, 0), to: at(2026, 2, 1, 0) });
  });
});

describe("movementSummary", () => {
  it("counts in, out, waste and adjustments, and ignores opening and out-of-period rows", () => {
    const { rows, totals } = movementSummary([
      mv("1", "milk", 5, "purchase", at(2026, 12, 20, 8)),
      mv("2", "milk", -3, "sale", at(2026, 12, 20, 9)),
      mv("3", "milk", -2, "wastage", at(2026, 12, 20, 10)),
      mv("4", "milk", 1, "correction", at(2026, 12, 20, 11)),
      mv("5", "milk", 3, "void", at(2026, 12, 20, 12)),
      mv("6", "milk", 100, "opening", at(2026, 12, 20)),
      mv("7", "milk", 9, "purchase", at(2026, 12, 19)),
    ], day);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ stockId: "milk", in: 5, out: 3, waste: 2, adjust: 4 });
    expect(totals).toMatchObject({ in: 5, out: 3, waste: 2, adjust: 4 });
  });
});

describe("spend", () => {
  const items: StockItem[] = [
    { id: "beans", name: "Beans", unit: "g", reorderLevel: 1, cost: 2 },
    { id: "milk", name: "Milk", unit: "ml", reorderLevel: 1, cost: 2 },
  ];
  it("values purchases at the movement cost, else the item cost", () => {
    const { perItem, total } = spend([
      mv("1", "beans", 5, "purchase", at(2026, 12, 20, 8), { cost: 10 }),
      mv("2", "milk", 3, "purchase", at(2026, 12, 20, 9)),
      mv("3", "beans", 4, "sale", at(2026, 12, 20, 10)),
      mv("4", "beans", 7, "purchase", at(2026, 12, 21, 8)),
    ], day, items);
    expect(perItem.get("beans")).toEqual({ qty: 5, value: 50 });
    expect(perItem.get("milk")).toEqual({ qty: 3, value: 6 });
    expect(total).toBe(56);
  });
});

describe("profitReport", () => {
  const items: StockItem[] = [
    { id: "beans", name: "Beans", unit: "g", reorderLevel: 1, cost: 12 },
    { id: "milk", name: "Milk", unit: "ml", reorderLevel: 1, cost: 1.5 },
  ];
  const products: Product[] = [
    { id: "latte", name: "Latte", category: "Coffee", price: 2500, options: [], available: true, prepared: true,
      recipe: [{ stockId: "beans", qty: 18 }, { stockId: "milk", qty: 200 }] },
  ];
  const order = (id: string, status: Order["status"], when: number): Order => ({
    id, receiptNo: id, orderNo: 1, type: "counter",
    lines: [{ productId: "latte", name: "Latte", unitPrice: 2500, qty: 2, choices: [] }],
    total: 5000, tax: 763, method: "cash", tendered: 5000, cashier: "C",
    status, prepStatus: "served", createdAt: when, printCount: 0,
  });

  it("computes revenue, COGS, gross profit and the per-product table", () => {
    const r = profitReport(
      [order("o1", "paid", at(2026, 12, 20, 9)), order("o2", "void", at(2026, 12, 20, 10))],
      products, items,
      [
        mv("1", "beans", -36, "sale", at(2026, 12, 20, 9), { cost: 12 }),
        mv("2", "milk", -400, "sale", at(2026, 12, 20, 9), { cost: 1.5 }),
        mv("3", "beans", -36, "sale", at(2026, 12, 19, 9)),
      ],
      day,
    );
    expect(r.revenue).toBe(5000);
    expect(r.cogs).toBe(36 * 12 + 400 * 1.5);
    expect(r.grossProfit).toBe(5000 - r.cogs);
    expect(r.missingCosts).toBe(false);
    expect(r.perProduct[0]).toMatchObject({ name: "Latte", sold: 2, revenue: 5000, ingredientCost: 2 * (18 * 12 + 200 * 1.5) });
    expect(r.perProduct[0].profit).toBe(5000 - r.perProduct[0].ingredientCost);
  });

  it("nets a voided sale out of COGS", () => {
    const r = profitReport([order("o1", "paid", at(2026, 12, 20, 9))], products, items, [
      mv("1", "beans", -36, "sale", at(2026, 12, 20, 9), { cost: 12 }),
      mv("2", "beans", 36, "void", at(2026, 12, 20, 11), { cost: 12 }),
      mv("3", "milk", -400, "sale", at(2026, 12, 20, 9), { cost: 1.5 }),
    ], day);
    expect(r.cogs).toBe(400 * 1.5);
  });

  it("flags missing costs instead of inventing profit", () => {
    const noCost: StockItem[] = [{ id: "beans", name: "Beans", unit: "g", reorderLevel: 1 }];
    const r = profitReport([order("o1", "paid", at(2026, 12, 20, 9))], products, noCost, [
      mv("1", "beans", -36, "sale", at(2026, 12, 20, 9)),
      mv("2", "milk", -400, "sale", at(2026, 12, 20, 9), { cost: 1.5 }),
    ], day);
    expect(r.missingCosts).toBe(true);
    expect(r.cogs).toBe(400 * 1.5);
  });
});

describe("wasteByTag", () => {
  const items: StockItem[] = [{ id: "milk", name: "Milk", unit: "ml", reorderLevel: 1, cost: 2 }];
  it("splits the loss by cause and by item, with value", () => {
    const { perTag, perItem, totalQty, totalValue } = wasteByTag([
      mv("1", "milk", -4, "wastage", at(2026, 12, 20, 8), { tag: "expired", cost: 2 }),
      mv("2", "milk", -1, "wastage", at(2026, 12, 20, 9)),
      mv("3", "milk", -2, "sale", at(2026, 12, 20, 10)),
    ], day, items);
    expect(perTag.get("expired")).toEqual({ qty: 4, value: 8 });
    expect(perTag.get("other")).toEqual({ qty: 1, value: 2 });
    expect(perItem.get("milk")).toEqual({ qty: 5, value: 10 });
    expect(totalQty).toBe(5);
    expect(totalValue).toBe(10);
  });
});

describe("activity", () => {
  it("keeps manual changes only, newest first, filterable by person", () => {
    const rows = activity([
      mv("1", "milk", 5, "purchase", at(2026, 12, 20, 8), { by: "Aline" }),
      mv("2", "milk", -2, "wastage", at(2026, 12, 20, 9), { by: "Bochra", tag: "spilled" }),
      mv("3", "milk", -3, "sale", at(2026, 12, 20, 10), { by: "Aline" }),
      mv("4", "milk", 1, "correction", at(2026, 12, 20, 11), { by: "Aline" }),
      mv("5", "milk", 100, "opening", at(2026, 12, 20)),
      mv("6", "milk", 9, "purchase", at(2026, 12, 21, 8), { by: "Aline" }),
    ], day, { person: "Aline" });
    expect(rows.map((r) => r.id)).toEqual(["4", "1"]);
    expect(activity([mv("1", "milk", 5, "purchase", at(2026, 12, 20, 8), { by: "Aline" })], day)).toHaveLength(1);
  });
});

describe("toCsv", () => {
  it("escapes formulas, quotes and commas", () => {
    const csv = toCsv(["A", "B"], [["=1+1", 'x,"y"'], ["ok", 3]]);
    expect(csv).toBe('A,B\r\n\'=1+1,"x,""y"""\r\nok,3');
  });
});