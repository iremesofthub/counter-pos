import { describe, expect, it } from "vitest";
import { closeReport, isCounted } from "../../../../../supabase/functions/stock-email/close";
import { reportSheets, xlsx } from "../../../../../supabase/functions/stock-email/excel";
import { buildRow } from "./logic";

const auto = { stockId: "a", name: "TEST <Beer>", opening: 10, stockIn: 2, stockOut: 3, price: 1000, lost: 0 };
const data = (closing?: number) => ({ date: "2026-12-27", by: "TEST cashier", rows: [buildRow(auto, { closing })] });
const paid = { status: "paid", created_at: "2026-12-27T10:00:00Z", total: 3000, lines: [{ productId: "p", name: "TEST <Beer>", unitPrice: 1000, qty: 3, unitCost: 600 }] };
const sales = reportSheets([paid], [{ id: "p", name: "TEST <Beer>", recipe: [{ stockId: "a", qty: 1 }] }], [{ id: "a", name: "TEST <Beer>" }],
  Date.parse("2026-12-26T22:00:00Z"), Date.parse("2026-12-27T22:00:00Z"));

describe("close day email", () => {
  it("is not sent before anything is counted", () => {
    expect(isCounted(data())).toBe(false);
    expect(isCounted(data(0))).toBe(true);
  });

  it("puts the sheet and the day's stock report in one file", () => {
    const report = closeReport("TEST Cafe", data(7), sales);
    expect(report.subject).toBe("Close day — TEST Cafe (2026-12-27) — sales RWF 3,000");
    expect(report.sheets.map((s) => s.name)).toEqual(["Close day", "Stock products", "Menu only", "Conclusion"]);
    expect(report.sheets[3].rows).toContainEqual(["Selling value of missing stock", 2000]);
    expect(report.sheets[3].rows).toContainEqual(["Closing stock value", 7000]);
    expect(report.html).toContain("2 missing");
    expect(report.html).toContain("RWF 1,200");
    expect(report.html).toContain("TEST &lt;Beer&gt;");
    expect(report.html).not.toContain("<Beer>");
    const file = new TextDecoder().decode(xlsx(report.sheets));
    expect(file).toContain("TEST &lt;Beer&gt;");
    expect(file).toContain('<pane ySplit="4"');
  });
});
