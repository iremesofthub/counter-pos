import { describe, expect, it } from "vitest";
import type { Product, StockItem, StockMovement } from "@/lib/types";
import { sheetXlsx, sheetXml } from "./excel";
import { buildRow, dayMoney, difference, menuSheet, moneyLines, entryOf, latestPerDay, openRows, reportParts, reportRemarks, type CloseSheet, type OpenRow } from "./logic";

const line = (opening: number, stockIn: number, stockOut: number, price: number, name = "water"): OpenRow =>
  ({ stockId: name, name, opening, stockIn, stockOut, price, lost: 0 });

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();
const item = (id: string): StockItem => ({ id, name: id, unit: "pc", reorderLevel: 0 });
const product = (id: string, stockId: string, price: number, qty = 1): Product =>
  ({ id, name: id, category: "Bar", price, options: [], recipe: [{ stockId, qty }], available: true, prepared: false });
const move = (stockId: string, qty: number, reason: StockMovement["reason"], when: number): StockMovement =>
  ({ id: `${stockId}-${when}-${qty}`, stockId, qty, reason, ref: "", at: when, location: "shop" });

const stock = [item("water"), item("gin"), item("beans")];
const products = [
  product("Water", "water", 1000),
  product("Gin bottle", "gin", 80000, 25),
  product("Gin shot", "gin", 4000),
  { ...product("Latte", "beans", 2500), recipe: [{ stockId: "beans", qty: 18 }, { stockId: "water", qty: 1 }] },
];

describe("close sheet", () => {
  it("lists only what the menu sells on its own, priced by the smallest serving", () => {
    expect(openRows(stock, products, [], [], at(27)).map((r) => [r.stockId, r.price])).toEqual([["gin", 4000], ["water", 1000]]);
  });

  it("opens the first sheet with what was there at midnight", () => {
    const [water] = openRows([item("water")], products, [
      move("water", 24, "opening", at(20)),
      move("water", -4, "sale", at(26)),
      move("water", 48, "purchase", at(27, 8)),
      move("water", -30, "sale", at(27, 9)),
      move("water", 1, "void", at(27, 10)),
    ], [], at(27, 22));
    expect(water).toMatchObject({ opening: 20, stockIn: 48, stockOut: 29, lost: 0 });
  });

  it("opens with the last count of an earlier day, past an uncounted one, and ignores today's sheets and corrections", () => {
    const counted: CloseSheet = { id: "a", at: at(25, 22), data: { date: "2026-12-25", by: "A", rows: [buildRow(line(24, 0, 4, 1000), { closing: 18 })] } };
    const uncounted: CloseSheet = { id: "c", at: at(26, 8), data: { date: "2026-12-26", by: "A", rows: [buildRow(line(18, 0, 0, 1000))] } };
    const today: CloseSheet = { id: "b", at: at(27, 15), data: { ...counted.data, date: "2026-12-27" } };
    const [water] = openRows([item("water")], products, [
      move("water", 24, "opening", at(20)),
      move("water", -2, "correction", at(27, 7)),
      move("water", -5, "sale", at(27, 9)),
      move("water", -1, "wastage", at(27, 9)),
    ], [counted, uncounted, today], at(27, 22));
    expect(water).toMatchObject({ opening: 18, stockIn: 0, stockOut: 5, lost: 1 });
  });

  it("works out total, value and what is missing from what was written", () => {
    const row = buildRow({ ...line(24, 48, 28, 500), lost: 2 }, { closing: 40, remarks: " two broken " });
    expect(row).toMatchObject({ total: 72, stockOut: 28, expected: 42, value: 20000, remarks: "two broken", changed: "", typed: {} });
    expect(difference(row)).toBe("2 missing");
    expect(difference({ closing: 44, expected: 44 })).toBe("");
    expect(difference({ closing: 45, expected: 44 })).toBe("1 more than expected");
  });

  it("lets only stock in be written over, and says so", () => {
    const old = { opening: 22, stockOut: 1, price: 600, stockIn: 3, closing: 20 };
    const row = buildRow(line(20, 0, 5, 500), old);
    expect(row).toMatchObject({ opening: 20, stockIn: 3, stockOut: 5, price: 500, expected: 18, value: 10000, typed: { stockIn: 3 } });
    expect(row.changed).toBe("Changed: stock in (system: 0)");
    // Later sales still reach stock out.
    expect(buildRow(line(20, 0, 9, 500), entryOf(row))).toMatchObject({ stockIn: 3, stockOut: 9, expected: 14 });
  });

  it("shows a day by its latest save", () => {
    const save = (id: string, day: number, hour: number): CloseSheet => ({ id, at: at(day, hour), data: { date: `2026-12-${day}`, by: "A", rows: [] } });
    expect(latestPerDay([save("a", 26, 8), save("b", 27, 20), save("c", 26, 22), save("d", 27, 7)]).map((s) => s.id)).toEqual(["b", "c"]);
  });
});

describe("excel file", () => {
  const sheet: CloseSheet = {
    id: "1", at: at(27, 22),
    data: { date: "2026-12-27", by: "Jane", rows: [buildRow(line(24, 48, 28, 500, "=1+1 <Water>"), { closing: 42 })] },
  };

  it("has the date, the columns, live formulas and the difference", () => {
    const xml = sheetXml(sheet, "Cafe & Co");
    expect(xml).toContain("27 December 2026");
    expect(xml).toContain("CAFE &amp; CO");
    expect(xml).toContain("CLOSING VALUE (RWF)");
    expect(xml).toContain("<f>C6+D6</f><v>72</v>");
    expect(xml).toContain('<c r="F6" s="5"><v>28</v></c>');
    expect(xml).toContain("<f>E6-F6</f><v>44</v>");
    expect(xml).toContain("<f>SUM(J6:J6)</f><v>21000</v>");
    expect(xml).toContain("(2 missing)");
    // A name starting with "=" stays text.
    expect(xml).toContain("=1+1 &lt;Water&gt;");
    expect(xml).not.toContain("<f>1+1");
  });

  it("is a zip file", () => {
    expect([...sheetXlsx(sheet, "Cafe").slice(0, 2)]).toEqual([0x50, 0x4b]);
  });
});

describe("sold out", () => {
  const line = (name: string, opening: number, stockOut: number, stockIn = 0) =>
    buildRow({ stockId: name, name, opening, stockIn, stockOut, price: 1000, lost: 0 });

  it("keeps the day it ran out, then names it apart", () => {
    const rows = [line("Ran out today", 2, 2), line("Gone", 0, 0), line("Bought again", 0, 0, 6), line("Plenty", 5, 1)];
    const { lines, out } = reportParts(rows);
    expect(lines.map((r) => r.name)).toEqual(["Ran out today", "Bought again", "Plenty"]);
    expect(out).toEqual(["Gone"]);
    expect(lines.map(reportRemarks)).toEqual(["Sold out", "", ""]);
  });
});

describe("loans and the day's money", () => {
  const draft = { id: "d", at: at(2), type: "dine-in" as const, table: "", note: "", discount: 0, loan: true,
    lines: [{ productId: "beer", name: "beer", qty: 2, unitPrice: 1500, choices: [] }] };
  const [row] = openRows([item("beer")], [product("beer", "beer", 1500)], [], [], at(2, 20), [draft]);

  it("marks the item as owed and remarks it", () => {
    expect(buildRow(row)).toMatchObject({ loan: 2, owed: 3000, remarks: "Loan" });
    expect(buildRow(row, { remarks: "Friday" }).remarks).toBe("Friday");
  });

  it("splits what came in from what is owed", () => {
    const fanta = { productId: "beer", name: "beer", qty: 2, unitPrice: 1500, choices: [] };
    const latte = { productId: "latte", name: "latte", qty: 1, unitPrice: 3000, choices: [] };
    // 1,500 off a sale of 3,000 stock and 3,000 menu: half the discount is the stock's.
    const order = { status: "paid" as const, method: "cash" as const, total: 4500, createdAt: at(2, 9), lines: [fanta, latte] };
    const day = dayMoney([order, { ...order, status: "void" as never }] as never, [{ ...draft, lines: [...draft.lines, latte] }], [product("beer", "beer", 1500)], "2026-12-02");
    expect(day).toEqual({ cash: 2250, momo: 0, card: 0, loan: 3000 });
    expect(moneyLines(day).at(-1)).toEqual(["Total sold", 5250]);
  });

  it("lists the menu apart from the stock", () => {
    const fanta = { productId: "beer", name: "beer", qty: 2, unitPrice: 1500, choices: [] };
    const latte = { productId: "latte", name: "latte", qty: 2, unitPrice: 3000, choices: [] };
    const order = { status: "paid" as const, method: "momo" as const, total: 9000, createdAt: at(2, 9), lines: [fanta, latte] };
    const menu = menuSheet([order] as never, [{ ...draft, lines: [...draft.lines, latte] }], [product("beer", "beer", 1500)], "2026-12-02");
    expect(menu.rows).toEqual([{ productId: "latte", name: "latte", qty: 4, price: 3000, amount: 12000, loan: 2, owed: 6000, remarks: "Loan" }]);
    expect(menu.money).toEqual({ cash: 0, momo: 6000, card: 0, loan: 6000 });
  });

  it("writes both into the Excel sheet", () => {
    const xml = sheetXml({ id: "s", at: at(2), data: { date: "2026-12-02", by: "A", rows: [buildRow(row)], money: { cash: 4000, momo: 0, card: 0, loan: 3000 } } }, "Cafe");
    expect(xml).toContain("<v>-3000</v>");
    expect(xml).toContain("Total sold");
  });
});
