import { describe, expect, it } from "vitest";
import { addLine, cartTotal, formatReceiptNo, includedTax, onHand, reverseMovements, stockUsage } from "./calc";
import type { CartLine, Product } from "./types";

const latte: CartLine = { productId: "latte", name: "Latte", unitPrice: 2500, qty: 1, choices: ["Large"] };
const products: Product[] = [
  { id: "latte", name: "Latte", category: "Coffee", price: 2000, options: [], available: true, prepared: true,
    recipe: [{ stockId: "beans", qty: 18 }, { stockId: "milk", qty: 200 }] },
];

describe("sale calculations", () => {
  it("merges identical lines and keeps different choices apart", () => {
    const merged = addLine(addLine([], latte), latte);
    expect(merged).toHaveLength(1);
    expect(cartTotal(merged)).toBe(5000);
    expect(addLine(merged, { ...latte, choices: ["Small"] })).toHaveLength(2);
  });

  it("extracts VAT that is included in the price", () => {
    expect(includedTax(11800, 0.18)).toBe(1800);
  });

  it("multiplies recipes by quantity", () => {
    const usage = stockUsage([{ ...latte, qty: 3 }], products);
    expect(usage.get("beans")).toBe(54);
    expect(usage.get("milk")).toBe(600);
  });

  it("sums the stock ledger", () => {
    const base = { ref: "", at: 0 };
    const totals = onHand([
      { ...base, id: "1", stockId: "milk", qty: 1000, reason: "opening" },
      { ...base, id: "2", stockId: "milk", qty: -200, reason: "sale" },
    ]);
    expect(totals.get("milk")).toBe(800);
  });

  it("returns voided stock as new rows that cancel the sale", () => {
    const sold = [{ id: "1", stockId: "milk", qty: -200, reason: "sale" as const, ref: "o1", at: 0 }];
    const [back] = reverseMovements(sold, 5);
    expect(back).toMatchObject({ stockId: "milk", qty: 200, reason: "void", ref: "o1", at: 5 });
    expect(back.id).not.toBe("1");
  });

  it("keeps the cost of the sold rows and names who voided", () => {
    const sold = [{ id: "1", stockId: "milk", qty: -200, reason: "sale" as const, ref: "o1", at: 0, cost: 1.5, by: "Cashier" }];
    const [back] = reverseMovements(sold, 5, "Aline");
    expect(back).toMatchObject({ stockId: "milk", qty: 200, reason: "void", ref: "o1", at: 5, cost: 1.5, by: "Aline" });
    expect(back.id).not.toBe("1");
  });

  it("prefixes receipt numbers with the device", () => {
    expect(formatReceiptNo("K7", 12)).toBe("K7-000012");
  });
});
