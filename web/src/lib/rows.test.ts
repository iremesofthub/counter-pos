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

  it("keeps optional receipt and card details after a round trip", () => {
    const order: Order = {
      id: "o2", receiptNo: "AB12-000002", orderNo: 2, type: "counter",
      lines: [{ productId: "latte", name: "Latte", unitPrice: 2500, qty: 1, choices: [] }],
      total: 2500, tax: 0, method: "card", tendered: 2500, cashier: "Alex",
      receivedBy: "Jane Doe", card: { last4: "4821", auth: "739201", ref: "458912" },
      status: "paid", prepStatus: "served", createdAt: 1_797_700_000_000, printCount: 0,
    };
    expect(rowToOrder(orderToRow("b", order))).toEqual(order);
  });

  it("reads numeric quantities sent as text", () => {
    const row = movementToRow("b", { id: "m", stockId: "milk", qty: -1.5, reason: "sale", ref: "o1", at: 0, location: "shop" });
    expect(rowToMovement({ ...row, qty: "-1.5" }).qty).toBe(-1.5);
  });

  it("keeps the movement's location on upload", () => {
    const row = movementToRow("b", { id: "m", stockId: "milk", qty: -1, reason: "sale", ref: "o1", at: 0, location: "kitchen" });
    expect(row.location).toBe("kitchen");
    expect(rowToMovement(row).location).toBe("kitchen");
  });
});
