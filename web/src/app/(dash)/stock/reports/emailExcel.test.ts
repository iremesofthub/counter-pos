import { describe, expect, it } from "vitest";
import type { Order, Product, StockItem } from "@/lib/types";
import { reportSheets, xlsx } from "../../../../../../supabase/functions/stock-email/excel";
import { fromStock, menuSalesReport, rangeFor, salesProfitReport } from "./logic";

const at = new Date(2026, 11, 20, 9).getTime();
const day = rangeFor("day", "2026-12-20");
const products = [
  { id: "water", name: "Water", category: "Drinks", price: 1000, options: [], recipe: [{ stockId: "w", qty: 1 }] },
  { id: "gin", name: "Gin", category: "Bar", price: 5000, options: [], recipe: [{ stockId: "g", qty: 1 }] },
  { id: "stew", name: "Stew", category: "Food", price: 8000, options: [], recipe: [] },
] as unknown as Product[];
const stock = [{ id: "w", name: "Water", unit: "pc" }, { id: "g", name: "Gin (shots)", unit: "pc" }] as unknown as StockItem[];
const lines = [
  { productId: "water", name: "Water", unitPrice: 1000, qty: 2, unitCost: 400, choices: [], ingredients: [{ stockId: "w", qty: 1 }] },
  { productId: "gin", name: "Gin", unitPrice: 5000, qty: 1, choices: [], ingredients: [{ stockId: "g", qty: 1 }] },
  { productId: "stew", name: "Stew", unitPrice: 8000, qty: 1, choices: ["Large"] },
];
const order = { id: "o1", status: "paid", createdAt: at, total: 13500, discount: 1500, lines } as unknown as Order;
/** The same order as the database holds it. */
const row = { id: "o1", status: "paid", created_at: new Date(at).toISOString(), total: "13500", lines };
const sheets = () => reportSheets([row, { ...row, id: "o2", status: "open" }], products, stock, day.from, day.to);

describe("the Excel file of the report email", () => {
  it("says what the Stock reports page says", () => {
    const keep = fromStock(products);
    const page = salesProfitReport([order], products, stock, day, keep);
    const menu = menuSalesReport([order], day, (l) => !keep(l));
    const [inStock, onMenu, conclusion] = sheets();
    expect(inStock.rows.map((r) => [r[0], r[2], r[5]])).toEqual(page.rows.map((r) => [r.name, r.sold, r.revenue]));
    expect(inStock.total?.[7]).toBe(page.totals.grossProfit);
    expect(inStock.rows.find((r) => r[0] === "Gin")?.[7]).toBe("Cost not set");
    expect(onMenu.rows).toEqual(menu.rows.map((r) => [r.name, r.options, r.sold, r.price, r.total]));
    expect(conclusion.total?.[1]).toBeCloseTo(13500);
  });

  it("never turns a missing cost into profit", () => {
    const uncosted = reportSheets([{ ...row, lines: [lines[1]], total: 5000 }], products, stock, day.from, day.to);
    expect(uncosted[0].total?.[7]).toBe("Not known yet");
  });

  it("is a zip holding the three sheets, with names kept as text", () => {
    const risky = sheets();
    risky[1].rows.push(['=HYPERLINK("x") <b>', "", 1, 1, 1]);
    const bytes = xlsx(risky);
    const text = new TextDecoder().decode(bytes);
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 3, 4]);
    for (const n of [1, 2, 3]) expect(text).toContain(`xl/worksheets/sheet${n}.xml`);
    expect(text).toContain("=HYPERLINK(&quot;x&quot;) &lt;b&gt;");
    expect(text).not.toContain("<f>");
  });
});
