import { describe, expect, it } from "vitest";
import type { GoodsReceipt, PurchaseOrder } from "@/lib/types";
import { checkLines, deliveryLines, grandTotal, orderTotal, progress, received } from "./logic";

const order: PurchaseOrder = {
  id: "o1", number: "PO-1", supplierId: "s1", status: "ordered", note: "", createdAt: 0,
  lines: [{ stockId: "milk", qty: 10, cost: 900 }, { stockId: "beans", qty: 2, cost: 12000 }],
};
const receipt = (stockId: string, qty: number, orderId = "o1"): GoodsReceipt => ({
  id: `${orderId}-${stockId}-${qty}`, orderId, lines: [{ stockId, qty, cost: 1 }], ref: "", at: 0,
});

describe("purchase orders", () => {
  it("adds up only this order's deliveries", () => {
    expect(received("o1", [receipt("milk", 4), receipt("milk", 1.5), receipt("milk", 9, "o2")]).get("milk")).toBe(5.5);
  });

  it("follows the order from ordered to received", () => {
    expect(progress(order, [])).toBe("ordered");
    expect(progress(order, [receipt("milk", 10)])).toBe("part received");
    expect(progress(order, [receipt("milk", 10), receipt("beans", 2)])).toBe("received");
    expect(progress({ ...order, status: "cancelled" }, [])).toBe("cancelled");
  });

  it("passes approved and closed through, and still derives delivery progress", () => {
    expect(progress({ ...order, status: "approved" }, [])).toBe("approved");
    expect(progress({ ...order, status: "closed" }, [])).toBe("closed");
    expect(progress({ ...order, status: "approved" }, [receipt("milk", 10)])).toBe("approved");
    expect(progress(order, [receipt("milk", 10), receipt("beans", 2)])).toBe("received");
  });

  it("totals the cost", () => {
    expect(orderTotal(order.lines)).toBe(33000);
  });

  it("adds tax and freight into the grand total", () => {
    expect(grandTotal({ ...order, tax: 500, shipping: 250 })).toBe(33750);
    expect(grandTotal(order)).toBe(33000); // missing fields count as 0
    expect(grandTotal({ ...order, tax: 33.4, shipping: 16.7 })).toBe(33050); // rounded RWF
  });

  it("allows a description on a line", () => {
    expect(() => checkLines([{ stockId: "milk", qty: 1, cost: 2, desc: "cold chain" }])).not.toThrow();
  });

  it("refuses bad lines", () => {
    expect(() => checkLines([])).toThrow();
    expect(() => checkLines([{ stockId: "milk", qty: 0, cost: 1 }])).toThrow();
    expect(() => checkLines([...order.lines, order.lines[0]])).toThrow(/twice/);
    expect(() => checkLines(order.lines)).not.toThrow();
  });

  it("takes a part delivery and refuses more than is due", () => {
    const so = [receipt("milk", 4)];
    expect(deliveryLines(order, so, new Map([["milk", { qty: 6 }], ["beans", { qty: 0 }]]))).toEqual([{ stockId: "milk", qty: 6, cost: 900 }]);
    expect(() => deliveryLines(order, so, new Map([["milk", { qty: 7 }]]))).toThrow(/more than/);
    expect(() => deliveryLines(order, so, new Map())).toThrow();
  });

  it("carries batch and expiry onto delivered lines", () => {
    const got = deliveryLines(order, [], new Map([["milk", { qty: 4, batch: "B-12", expiry: "2026-12-30" }]]));
    expect(got).toEqual([{ stockId: "milk", qty: 4, cost: 900, batch: "B-12", expiry: "2026-12-30" }]);
  });

  it("refuses a malformed expiry and keeps an empty batch unset", () => {
    expect(() => deliveryLines(order, [], new Map([["milk", { qty: 4, expiry: "30-12-2026" }]]))).toThrow(/date/i);
    expect(deliveryLines(order, [], new Map([["milk", { qty: 4, batch: "  " }]])))
      .toEqual([{ stockId: "milk", qty: 4, cost: 900 }]);
  });
});
