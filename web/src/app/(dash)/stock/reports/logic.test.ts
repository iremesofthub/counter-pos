import { describe, expect, it } from "vitest";
import type { CartLine, Order, Product, StockItem, StockMovement } from "@/lib/types";
import {
  activity, costedOnly, dayKey, fromStock, menuSalesReport, monthKey, movementSummary, profitChange, profitHint, profitReport, rangeFor, salesProfitCsv,
  losses, salesProfitReport, spend, takenText, toCsv, wasteByTag, weekStart,
} from "./logic";

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();
const mv = (id: string, stockId: string, qty: number, reason: StockMovement["reason"], when: number, extra: Partial<StockMovement> = {}): StockMovement =>
  ({ id, stockId, qty, reason, ref: "", at: when, location: "shop", ...extra });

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
    total: 5000, method: "cash", tendered: 5000, cashier: "C",
    status, prepStatus: "served", createdAt: when, printCount: 0,
  });

  it("computes revenue, COGS, profit and the per-product table", () => {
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

describe("salesProfitReport", () => {
  const stock: StockItem[] = [
    { id: "beans", name: "Beans", unit: "g", reorderLevel: 1, cost: 12 },
    { id: "milk", name: "Milk", unit: "ml", reorderLevel: 1, cost: 1.5 },
    { id: "water", name: "Water", unit: "pc", reorderLevel: 1, cost: 300 },
  ];
  const products: Product[] = [
    { id: "latte", name: "Latte", category: "Coffee", price: 2500, options: [], available: true, prepared: true,
      recipe: [{ stockId: "beans", qty: 18 }, { stockId: "milk", qty: 200 }] },
    { id: "water", name: "Water", category: "Drinks", price: 1000, options: [], available: true, prepared: false,
      recipe: [{ stockId: "water", qty: 1 }] },
  ];
  const latteLine = (qty: number, unitPrice: number, unitCost = 516): CartLine => ({
    productId: "latte", name: "Latte", unitPrice, qty, choices: [], unitCost,
    ingredients: [{ stockId: "beans", qty: 18 }, { stockId: "milk", qty: 200 }],
  });
  const waterLine = (qty: number, unitPrice: number, unitCost?: number): CartLine => ({
    productId: "water", name: "Water", unitPrice, qty, choices: [],
    ...(unitCost !== undefined && { unitCost }),
    ingredients: [{ stockId: "water", qty: 1 }],
  });
  const makeOrder = (id: string, when: number, lines: CartLine[], extra: Partial<Order> = {}): Order => {
    const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);
    const discount = extra.discount ?? 0;
    const total = subtotal - discount;
    return {
      id, receiptNo: id, orderNo: 1, type: "counter", lines, total, ...(discount && { discount }),
      method: "cash", tendered: total, cashier: "C", status: "paid", prepStatus: "served",
      createdAt: when, printCount: 0, ...extra,
    };
  };

  it("shares a discount across lines in proportion to line value", () => {
    const report = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(2, 2000), waterLine(1, 1000, 300)], { discount: 500 }),
    ], products, stock, day);
    expect(report.rows.find((r) => r.name === "Latte")).toMatchObject({ sold: 2, revenue: 3600, priceEach: 1800, cost: 1032, grossProfit: 2568 });
    expect(report.rows.find((r) => r.name === "Water")).toMatchObject({ sold: 1, revenue: 900, priceEach: 900, cost: 300, grossProfit: 600 });
    expect(report.totals).toMatchObject({ revenue: 4500, cost: 1332, grossProfit: 3168, excludedRevenue: 0 });
  });

  it("uses the full paid total after discounts", () => {
    const report = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(1, 11800)]),
    ], products, stock, day);
    expect(report.totals.revenue).toBe(11800);
    expect(report.totals.grossProfit).toBe(11800 - 516);
    expect(report.rows[0].priceEach).toBe(11800);
  });

  it("counts the sold items whose cost is known", () => {
    const report = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(2, 2500), waterLine(1, 1000)]),
    ], products, stock, day);
    expect(report.costedSold).toBe(2);
    expect(report.totals.sold).toBe(3);
  });

  it("finds the best sellers, keeps ties, and has none without sales", () => {
    const single = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(2, 2500), waterLine(1, 1000, 300)]),
    ], products, stock, day);
    expect(single.bestSellers).toEqual(["Latte"]);
    expect(single.bestQty).toBe(2);

    const tied = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(1, 2500), waterLine(1, 1000, 300)]),
    ], products, stock, day);
    expect(tied.bestSellers).toEqual(["Latte", "Water"]);

    const empty = salesProfitReport([], products, stock, day);
    expect(empty.bestSellers).toEqual([]);
    expect(empty.bestQty).toBe(0);
  });

  it("lists only stock items missing a cost, never menu items that are not stocked", () => {
    expect(salesProfitReport([], products, stock, day).missingCostItems).toEqual([]);

    const noWaterCost = stock.map((item) => item.id === "water" ? { ...item, cost: undefined } : item);
    const notStocked = [...products, { ...products[0], id: "tea", name: "Tea", recipe: [] }];
    const report = salesProfitReport([], notStocked, noWaterCost, day);
    expect(report.missingCostItems).toEqual([{ stockId: "water", name: noWaterCost.find((i) => i.id === "water")!.name }]);
  });

  it("describes profit only when costs are known", () => {
    const complete = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(1, 2500)]),
    ], products, stock, day);
    expect(profitHint(complete)).toBe("After stock costs");

    const partial = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(1, 2500), waterLine(1, 1000)]),
    ], products, stock, day);
    expect(profitHint(partial)).toBe("Based on 1 of 2 items sold");

    const none = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [waterLine(1, 1000)]),
    ], products, stock, day);
    expect(none.costedSold).toBe(0);
    expect(profitHint(none)).toBe("Based on 0 of 1 items sold");

    expect(profitHint(salesProfitReport([], products, stock, day))).toBe("No sales in this period");
  });

  it("compares profit with the previous period only when both have complete costs", () => {
    const before = salesProfitReport([
      makeOrder("o1", at(2026, 12, 19, 9), [latteLine(1, 2500)]),
    ], products, stock, rangeFor("day", "2026-12-19"));
    const now = salesProfitReport([
      makeOrder("o2", at(2026, 12, 20, 9), [latteLine(2, 2500)]),
    ], products, stock, day);
    expect(profitChange(now, before)).toContain("vs previous");

    const incomplete = salesProfitReport([
      makeOrder("o3", at(2026, 12, 20, 9), [waterLine(1, 1000)]),
    ], products, stock, day);
    expect(profitChange(incomplete, before)).toBe("");
  });

  it("leaves out voided, open and out-of-period orders", () => {
    const report = salesProfitReport([
      makeOrder("paid", at(2026, 12, 20, 9), [latteLine(1, 2500)]),
      makeOrder("void", at(2026, 12, 20, 10), [latteLine(5, 2500)], { status: "void" }),
      makeOrder("open", at(2026, 12, 20, 11), [latteLine(3, 2500)], { status: "open" }),
      makeOrder("old", at(2026, 12, 19, 9), [latteLine(4, 2500)]),
    ], products, stock, day);
    expect(report.rows).toHaveLength(1);
    expect(report.totals).toMatchObject({ sold: 1, revenue: 2500, cost: 516, grossProfit: 1984 });
  });

  it("marks an item Cost not set when any sale has no cost and excludes its revenue from profit", () => {
    const report = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(1, 2500), waterLine(1, 1000, 300)]),
      makeOrder("o2", at(2026, 12, 20, 10), [waterLine(1, 1000)]),
    ], products, stock, day);
    const water = report.rows.find((r) => r.name === "Water");
    expect(water).toMatchObject({ sold: 2, costSet: false, priceEach: 1000, revenue: 2000 });
    expect(water?.cost).toBeUndefined();
    expect(water?.grossProfit).toBeUndefined();
    expect(report.missingCosts).toBe(true);
    expect(report.totals).toMatchObject({ revenue: 4500, cost: 516, excludedRevenue: 2000, grossProfit: 1984 });
    expect(report.totals.revenue - report.totals.cost - report.totals.excludedRevenue).toBe(report.totals.grossProfit);
  });

  it("can leave out the items without a cost, with totals for what is left", () => {
    const report = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(1, 2500), waterLine(1, 1000)]),
    ], products, stock, day);
    const shown = costedOnly(report);
    expect(shown.rows.map((r) => r.name)).toEqual(["Latte"]);
    expect(shown.totals).toEqual({ sold: 1, revenue: 2500, cost: 516, grossProfit: 1984, excludedRevenue: 0 });
    expect(salesProfitCsv(shown, stock)).not.toContain("Water");
  });

  it("weights cost each from the costs recorded at each sale", () => {
    const report = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(1, 1000, 100)]),
      makeOrder("o2", at(2026, 12, 20, 10), [latteLine(3, 1000, 200)]),
    ], products, stock, day);
    expect(report.rows[0]).toMatchObject({ sold: 4, cost: 700, costEach: 175, priceEach: 1000, grossProfit: 3300 });
  });

  it("counts an item that takes nothing from stock as earned, with no cost warning", () => {
    const stew = { ...products[0], id: "stew", name: "Stew", recipe: [], options: [] };
    const report = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [{ productId: "stew", name: "Stew", unitPrice: 7000, qty: 1, choices: [] }]),
    ], [stew], [], day);
    expect(report.rows[0]).toMatchObject({ costSet: true, cost: 0, grossProfit: 7000 });
    expect(report.missingCostItems).toEqual([]);
  });

  it("keeps menu-only sales apart from stock sales, and both add up to what was paid", () => {
    const stew = { ...products[0], id: "stew", name: "Stew", recipe: [], options: [] };
    const all = [...products, stew];
    const order = makeOrder("o9", at(2026, 12, 20, 9), [
      waterLine(2, 1000, 400), { productId: "stew", name: "Stew", unitPrice: 8000, qty: 1, choices: [] },
    ], { discount: 1000 });
    const keep = fromStock(all);
    const stock = salesProfitReport([order], all, [], day, keep);
    const menu = menuSalesReport([order], day, (line) => !keep(line));
    expect(stock.rows.map((r) => r.name)).toEqual(["Water"]);
    expect(stock.rows[0].taken).toEqual([{ stockId: "water", qty: 2 }]);
    expect(menu.rows.map((r) => r.name)).toEqual(["Stew"]);
    expect(stock.totals.revenue + menu.totals.total).toBeCloseTo(9000);
  });

  it("formats the recipe and exports the same columns with a Total row", () => {
    const report = salesProfitReport([
      makeOrder("o1", at(2026, 12, 20, 9), [latteLine(1, 2500), waterLine(1, 1000, 300)]),
      makeOrder("o2", at(2026, 12, 20, 10), [waterLine(1, 1000)]),
    ], products, stock, day);
    expect(takenText(report.rows.find((r) => r.name === "Latte")!.taken, stock)).toBe("Beans 18 g, Milk 200 ml");
    expect(takenText([], stock)).toBe("—");
    expect(salesProfitCsv(report, stock).split("\r\n")).toEqual([
      "Menu item,Taken from stock,Sold,Cost each,Average price,Revenue,Cost,Profit",
      'Latte,"Beans 18 g, Milk 200 ml",1,516,2500,2500,516,1984',
      "Water,Water 2 pc,2,Cost not set,1000,2000,Cost not set,Cost not set",
      "Total,,3,,,4500,516,1984",
    ]);
  });
});

describe("menuSalesReport", () => {
  const line = (productId: string, name: string, unitPrice: number, qty: number): CartLine => ({
    productId, name, unitPrice, qty, choices: [],
  });
  const order = (id: string, when: number, lines: CartLine[], extra: Partial<Order> = {}): Order => {
    const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
    const discount = extra.discount ?? 0;
    return {
      id, receiptNo: id, orderNo: 1, type: "counter", lines, total: subtotal - discount,
      ...(discount && { discount }), method: "cash", tendered: subtotal - discount, cashier: "C",
      status: "paid", prepStatus: "served", createdAt: when, printCount: 0, ...extra,
    };
  };

  it("lists menu items sold with price, quantity and total money", () => {
    const report = menuSalesReport([
      order("o1", at(2026, 12, 21, 9), [line("shot", "Whisky shot", 5000, 3), line("water", "Water", 1000, 1)]),
      order("o2", at(2026, 12, 22, 9), [line("shot", "Whisky shot", 20000, 1)]),
    ], rangeFor("week", "2026-12-23"));
    expect(report.rows).toEqual([
      { productId: "shot", name: "Whisky shot", sold: 4, price: 8750, total: 35000 },
      { productId: "water", name: "Water", sold: 1, price: 1000, total: 1000 },
    ]);
    expect(report.totals).toEqual({ sold: 5, total: 36000 });
  });

  it("shares discounts and ignores void, open and out-of-period orders", () => {
    const report = menuSalesReport([
      order("paid", at(2026, 12, 20, 9), [line("latte", "Latte", 2000, 1), line("water", "Water", 1000, 1)], { discount: 300 }),
      order("void", at(2026, 12, 20, 10), [line("latte", "Latte", 2000, 5)], { status: "void" }),
      order("open", at(2026, 12, 20, 11), [line("latte", "Latte", 2000, 2)], { status: "open" }),
      order("old", at(2026, 12, 19, 9), [line("latte", "Latte", 2000, 4)]),
    ], day);
    expect(report.rows).toEqual([
      { productId: "latte", name: "Latte", sold: 1, price: 1800, total: 1800 },
      { productId: "water", name: "Water", sold: 1, price: 900, total: 900 },
    ]);
    expect(report.totals).toEqual({ sold: 2, total: 2700 });
  });

  it("keeps each option choice and amount in its own row", () => {
    const picked = (unitPrice: number, selected: CartLine["selected"]): CartLine => ({
      ...line("akabenzi", "Akabenzi", unitPrice, 1),
      choices: selected?.map((s) => s.name) ?? [],
      selected,
    });
    const report = menuSalesReport([
      order("o1", at(2026, 12, 20, 9), [
        picked(15000, [{ group: "Weight", name: "1KG", amount: 15000 }]),
        picked(43000, [
          { group: "Weight", name: "1KG", amount: 15000 },
          { group: "Weight", name: "2KG", amount: 28000 },
        ]),
      ]),
      order("o2", at(2026, 12, 20, 10), [picked(15000, [{ group: "Weight", name: "1KG", amount: 15000 }])]),
    ], day);
    expect(report.rows).toEqual([
      {
        productId: "akabenzi", name: "Akabenzi", options: "1KG · RWF 15,000, 2KG · RWF 28,000",
        sold: 1, price: 43000, total: 43000,
      },
      {
        productId: "akabenzi", name: "Akabenzi", options: "1KG · RWF 15,000",
        sold: 2, price: 15000, total: 30000,
      },
    ]);
    expect(report.totals).toEqual({ sold: 3, total: 73000 });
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

describe("losses", () => {
  const items = [{ id: "soda", name: "Soda", unit: "pc", reorderLevel: 0, cost: 350 }, { id: "gin", name: "Gin", unit: "pc", reorderLevel: 0 }];
  const period = { kind: "day" as const, from: 0, to: 100 };
  const m = (id: string, stockId: string, qty: number, reason: "wastage" | "correction" | "sale", tag?: "expired", at = 1) =>
    ({ id, stockId, qty, reason, tag, at, by: "A", ref: "", location: "shop" as const });

  it("lists wastage by cause and what a count found missing, at cost", () => {
    const { rows, total, uncosted } = losses([
      m("1", "soda", -2, "wastage", "expired"), m("2", "soda", -1, "correction"), m("3", "gin", -3, "wastage"),
      m("4", "soda", -5, "sale"), m("5", "soda", -9, "wastage", "expired", 200),
    ], period, items);
    expect(rows.map((r) => [r.name, r.why, r.qty, r.value])).toEqual([
      ["Soda", "Expired", 2, 700], ["Soda", "Missing at count", 1, 350], ["Gin", "Other", 3, null],
    ]);
    expect(total).toBe(1050);
    expect(uncosted).toBe(1);
  });

  it("does not call a miscount put right a loss", () => {
    expect(losses([m("1", "soda", -4, "correction"), m("2", "soda", 4, "correction")], period, items).rows).toEqual([]);
  });
});
