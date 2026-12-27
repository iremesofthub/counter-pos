import { describe, expect, it } from "vitest";
import type { Product, StockItem, StockMovement } from "@/lib/types";
import { sheetXlsx, sheetXml } from "./excel";
import { countRow, difference, openRows, type CloseSheet } from "./logic";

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
    expect(water).toMatchObject({ opening: 20, stockIn: 48, total: 68, expected: 39 });
  });

  it("opens with the last count of an earlier day, and ignores today's own sheets and corrections", () => {
    const yesterday: CloseSheet = { id: "a", at: at(26, 22), data: { date: "2026-12-26", by: "A", rows: [countRow({ stockId: "water", name: "water", opening: 24, stockIn: 0, total: 24, price: 1000, expected: 20 }, 18)] } };
    const today: CloseSheet = { id: "b", at: at(27, 15), data: { ...yesterday.data, date: "2026-12-27" } };
    const [water] = openRows([item("water")], products, [
      move("water", 24, "opening", at(20)),
      move("water", -2, "correction", at(27, 7)),
      move("water", -5, "sale", at(27, 9)),
    ], [yesterday, today], at(27, 22));
    expect(water).toMatchObject({ opening: 18, stockIn: 0, total: 18, expected: 13 });
  });

  it("works out stock out, value and what is missing from the count", () => {
    const row = countRow({ stockId: "water", name: "Water", opening: 24, stockIn: 48, total: 72, price: 500, expected: 44 }, 42, " two broken ");
    expect(row).toMatchObject({ stockOut: 30, value: 21000, remarks: "two broken" });
    expect(difference(row)).toBe("2 missing");
    expect(difference({ closing: 44, expected: 44 })).toBe("");
    expect(difference({ closing: 45, expected: 44 })).toBe("1 more than expected");
  });
});

describe("excel file", () => {
  const sheet: CloseSheet = {
    id: "1", at: at(27, 22),
    data: { date: "2026-12-27", by: "Jane", rows: [countRow({ stockId: "w", name: "=1+1 <Water>", opening: 24, stockIn: 48, total: 72, price: 500, expected: 44 }, 42)] },
  };

  it("has the date, the columns, live formulas and the difference", () => {
    const xml = sheetXml(sheet, "Cafe & Co");
    expect(xml).toContain("27 December 2026");
    expect(xml).toContain("CAFE &amp; CO");
    expect(xml).toContain("CLOSING VALUE (RWF)");
    expect(xml).toContain("<f>C6+D6</f><v>72</v>");
    expect(xml).toContain("<f>E6-G6</f><v>30</v>");
    expect(xml).toContain("<f>SUM(I6:I6)</f><v>21000</v>");
    expect(xml).toContain("(2 missing)");
    // A name starting with "=" stays text.
    expect(xml).toContain("=1+1 &lt;Water&gt;");
    expect(xml).not.toContain("<f>1+1");
  });

  it("is a zip file", () => {
    expect([...sheetXlsx(sheet, "Cafe").slice(0, 2)]).toEqual([0x50, 0x4b]);
  });
});
