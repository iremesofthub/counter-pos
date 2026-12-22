import { describe, expect, it } from "vitest";
import { ordersInArea, usageByArea } from "./areas";
import { onHand, stockUsage } from "./calc";
import type { Order, Product } from "./types";

const product = (id: string, area: Product["area"], milk: number): Product => ({
  id, name: id, category: "x", price: 100, options: [], available: true, prepared: true, area, recipe: [{ stockId: "milk", qty: milk }],
});
const products = [product("porridge", "restaurant", 200), product("latte", "coffee", 150)];
const lines = products.map((p) => ({ productId: p.id, name: p.name, unitPrice: p.price, qty: 2, choices: [] }));
const order = { id: "o", lines, total: 400, status: "paid" } as unknown as Order;

describe("shared stock", () => {
  it("takes food and drinks from the same milk balance", () => {
    const sold = stockUsage(lines, products).get("milk")!;
    expect(sold).toBe(700);
    const movement = { id: "m", stockId: "milk", reason: "opening" as const, ref: "", at: 0, location: "shop" };
    expect(onHand([{ ...movement, qty: 1000, location: "shop" as const }, { ...movement, qty: -sold, location: "shop" as const }]).get("milk")).toBe(300);
  });

  it("still reports which side used it, leaving out voided sales", () => {
    const usage = usageByArea([order, { ...order, status: "void" }], products).get("milk")!;
    expect([...usage]).toEqual([["restaurant", 400], ["coffee", 300]]);
  });

  it("cuts an order down to one area", () => {
    expect(ordersInArea([order], products, "coffee")).toMatchObject([{ total: 200, lines: [{ productId: "latte" }] }]);
    expect(ordersInArea([order], products, "bar")).toEqual([]);
  });
});
