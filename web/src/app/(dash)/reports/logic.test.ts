import { describe, expect, it } from "vitest";
import type { Order } from "@/lib/types";
import { bestSellers, summarize, toCsv } from "./logic";

function order(change: Partial<Order>): Order {
  return {
    id: "o", receiptNo: "AB-000001", orderNo: 1, type: "counter",
    lines: [{ productId: "latte", name: "Latte", unitPrice: 2500, qty: 2, choices: [] }],
    total: 5000, tax: 763, method: "cash", tendered: 5000, cashier: "Cashier",
    status: "paid", prepStatus: "served", createdAt: 0, printCount: 0, ...change,
  };
}

describe("reports", () => {
  const orders = [order({}), order({ method: "momo" }), order({ status: "void" })];

  it("leaves voided orders out of sales and reports no VAT", () => {
    expect(summarize(orders)).toEqual({ count: 2, total: 10000, voided: 1, byMethod: { cash: 5000, momo: 5000, card: 0 } });
    expect(bestSellers(orders)).toEqual([{ name: "Latte", qty: 4, total: 10000 }]);
  });

  it("escapes CSV cells and defuses formulas", () => {
    const csv = toCsv([order({ table: '=1+1,"x"' })]);
    expect(csv.split("\r\n")[0]).toBe("Date,Time,Receipt,Order,Type,Table,Items,Payment,Total,Status");
    expect(csv).not.toContain("VAT");
    expect(csv).toContain(`"'=1+1,""x"""`);
    expect(csv.split("\r\n")).toHaveLength(2);
  });

  it("includes the chosen option labels and amounts in exported items", () => {
    const chosen = order({
      lines: [{
        productId: "akabenzi", name: "Akabenzi", unitPrice: 43000, qty: 1, choices: ["1KG", "2KG"],
        selected: [{ group: "Weight", name: "1KG", amount: 15000 }, { group: "Weight", name: "2KG", amount: 28000 }],
      }],
    });
    expect(toCsv([chosen])).toContain('"1x Akabenzi (1KG · RWF 15,000, 2KG · RWF 28,000)"');
  });
});
