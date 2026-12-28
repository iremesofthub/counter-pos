import { describe, expect, it } from "vitest";
import { closeReport, isCounted } from "../../../../../supabase/functions/stock-email/close";
import { excelLink, readExcelLink } from "../../../../../supabase/functions/stock-email/link";
import { closeDelivery, deliveryOf, reportRecipients, seesClose, type DeliveryRow } from "../../../../../supabase/functions/stock-email/delivery";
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

  it("has a button that downloads the sheet, never one that opens the app", () => {
    const html = closeReport("TEST Cafe", data(7), sales, "https://files.test/x?business=b&sig=1").html;
    expect(html).toContain('href="https://files.test/x?business=b&amp;sig=1"');
    expect(html).toContain("Download Excel");
    expect(closeReport("TEST Cafe", data(7), sales).html).not.toContain("<a ");
  });

  it("only opens a download link the server signed, until it expires", async () => {
    const link = new URL(await excelLink("https://files.test/f", "TEST secret", "business-1", "sheet-1", 0));
    expect(await readExcelLink(link, "TEST secret", 1)).toEqual({ business: "business-1", sheet: "sheet-1" });
    expect(await readExcelLink(link, "other secret", 1)).toBeNull();
    expect(await readExcelLink(link, "TEST secret", 31 * 86_400_000)).toBeNull();
    for (const [key, value] of [["business", "business-2"], ["sheet", "sheet-2"], ["expires", "99999999999999"], ["sig", "0".repeat(64)], ["sig", ""]]) {
      const changed = new URL(link);
      changed.searchParams.set(key, value);
      expect(await readExcelLink(changed, "TEST secret", 1), key).toBeNull();
    }
  });

  it("shows delivery only to the roles that have Close day", () => {
    expect(["owner", "manager", "cashier"].every(seesClose)).toBe(true);
    expect(["kitchen", "waiter", "", undefined].some(seesClose)).toBe(false);
  });

  it("tells the newest email of each day, and remembers a final answer", async () => {
    expect(["delivered", "opened", "bounced", "delivery_delayed", null].map(deliveryOf)).toEqual(["delivered", "delivered", "failed", "sent", "sent"]);
    const row = (id: string, sheet_date: string, more: Partial<DeliveryRow> = {}): DeliveryRow =>
      ({ id, sheet_date, recipient: "admin@files.test", status: "sent", provider_id: `p-${id}`, delivery: null, at: "2026-12-28T10:00:00Z", ...more });
    const asked: string[] = [];
    const kept: string[] = [];
    const days = await closeDelivery(
      [row("new", "2026-12-28"), row("old", "2026-12-28"), row("known", "2026-12-27", { delivery: "delivered" }), row("refused", "2026-12-26", { status: "failed", provider_id: null })],
      async (id) => { asked.push(id); return "delivered"; },
      async (id, state) => { kept.push(`${id}:${state}`); },
    );
    expect(Object.values(days).map((d) => d.state)).toEqual(["delivered", "delivered", "failed"]);
    expect(asked).toEqual(["p-new"]);
    expect(kept).toEqual(["new:delivered"]);
  });

  it("sends to the admin and to each cashier's own address, once each", () => {
    const emails = [{ user_id: "c1", email: "Cash@files.test" }, { user_id: "k1", email: "cook@files.test" }, { user_id: "c2", email: "admin@files.test" }];
    expect(reportRecipients("admin@files.test", emails, ["c1", "c2"])).toEqual(["admin@files.test", "cash@files.test"]);
    expect(reportRecipients("", [], [])).toEqual([]);
  });
});
