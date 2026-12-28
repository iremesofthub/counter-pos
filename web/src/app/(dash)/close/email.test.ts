import { describe, expect, it } from "vitest";
import { closeReport, isCounted } from "../../../../../supabase/functions/stock-email/close";
import { reportSheets } from "../../../../../supabase/functions/stock-email/excel";
import { sheetXlsx as emailed } from "../../../../../supabase/functions/stock-email/sheet";
import { sheetXlsx } from "./excel";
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

  it("attaches the very file the Close day page downloads", () => {
    const base = data(7);
    // One line that sold out today and one with no stock at all, so both of the page's rules are compared.
    const extra = (name: string, opening: number, stockOut: number) =>
      buildRow({ stockId: name, name, opening, stockIn: 0, stockOut, price: 500, lost: 0 }, {});
    const sheet = { id: "s", at: Date.parse("2026-12-27T21:59:00Z"), data: { ...base, rows: [...base.rows, extra("Ran out", 2, 2), extra("Gone", 0, 0), { ...extra("Lent", 3, 1), owed: 500 }], money: { cash: 1000, momo: 0, card: 0, loan: 500 } } };
    const zone = process.env.TZ;
    process.env.TZ = "Africa/Kigali";
    try {
      expect(emailed(sheet, "TEST Cafe")).toEqual(sheetXlsx(sheet, "TEST Cafe"));
    } finally {
      process.env.TZ = zone;
    }
  });

  it("shows the day's sales and what is missing, with text escaped", () => {
    const report = closeReport("TEST Cafe", data(7), sales);
    expect(report.subject).toBe("Close day — TEST Cafe (2026-12-27) — sales RWF 3,000");
    expect(report.html).toContain("Closing stock value");
    expect(report.html).toContain("2 missing");
    expect(report.html).toContain("RWF 1,200");
    expect(report.html).toContain("TEST &lt;Beer&gt;");
    expect(report.html).not.toContain("<Beer>");
  });
});
