import { describe, expect, it } from "vitest";
import { movementToRow, orderToRow, rowToMovement, rowToOrder } from "./rows";
import type { Order } from "./types";

describe("database rows", () => {
  it("returns an order unchanged after a round trip", () => {
    const order: Order = {
      id: "o1", receiptNo: "AB12-000001", orderNo: 1, type: "dine-in", table: "4",
      lines: [{ productId: "latte", name: "Latte", unitPrice: 2500, qty: 2, choices: ["Large"] }],
      total: 5000, tax: 763, method: "cash", tendered: 5000, cashier: "Cashier",
      status: "paid", prepStatus: "new", createdAt: 1_797_700_000_000, printCount: 1,
      discount: 500, note: "no sugar",
    };
    expect(rowToOrder(orderToRow("b", order))).toEqual(order);
  });

  it("reads numeric quantities sent as text", () => {
    const row = movementToRow("b", { id: "m", stockId: "milk", qty: -1.5, reason: "sale", ref: "o1", at: 0 });
    expect(rowToMovement({ ...row, qty: "-1.5" }).qty).toBe(-1.5);
  });
});
