import { describe, expect, it } from "vitest";
import { ago, notices } from "./notifications";
import type { Order, StockMovement } from "./types";

const now = 1_000_000_000_000;
const all = { stock: true, ready: true, kitchen: true };
const move = (stockId: string, qty: number, at: number) => ({ id: `${stockId}${at}`, stockId, qty, reason: "purchase", ref: "", at }) as StockMovement;
const order = (id: string, over: Partial<Order>) =>
  ({ id, orderNo: 1, type: "counter", lines: [{ name: "Latte", qty: 2 }], status: "paid", prepStatus: "ready", createdAt: now - 60_000, ...over }) as Order;
const stock = [{ id: "milk", name: "Milk", unit: "ml", reorderLevel: 100 }];

describe("notifications", () => {
  it("lists low stock, and marks it new again after a delivery", () => {
    const low = notices({ stock, movements: [move("milk", 50, 1)], orders: [] }, all, now);
    expect(low.map((n) => n.text)).toEqual(["is running low"]);
    const again = notices({ stock, movements: [move("milk", 50, 1), move("milk", 20, 2)], orders: [] }, all, now);
    expect(again[0].id).not.toBe(low[0].id);
    expect(notices({ stock, movements: [move("milk", 500, 1)], orders: [] }, all, now)).toEqual([]);
  });

  it("leaves out voided, old, served and hidden kinds", () => {
    const orders = [
      order("a", {}),
      order("b", { status: "void" }),
      order("c", { createdAt: now - 2 * 86_400_000 }),
      order("d", { prepStatus: "served" }),
      order("e", { prepStatus: "new" }),
    ];
    const list = notices({ stock: [], movements: [], orders }, { ...all, kitchen: false }, now);
    expect(list.map((n) => n.id)).toEqual(["ready:a"]);
    expect(list[0].detail).toBe("2 × Latte");
  });

  it("says how long ago", () => {
    expect([ago(now, now), ago(now - 5 * 60_000, now), ago(now - 7_200_000, now), ago(now - 90_000_000, now)])
      .toEqual(["just now", "5m ago", "2h ago", "1d ago"]);
  });
});
