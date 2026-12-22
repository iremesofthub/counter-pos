import { describe, expect, it } from "vitest";
import type { Product, StockItem } from "@/lib/types";
import { cleanProduct, linkedProduct, stockMenuProduct, uniqueProduct } from "./logic";

const base: Product = { id: "x", name: " Mocha ", category: "Coffee", price: 3000, options: [], recipe: [], available: true, prepared: true };
const size = { name: "Size", required: true, choices: [{ name: "Regular", price: 0 }] };

describe("cleanProduct", () => {
  it("trims names", () => {
    expect(cleanProduct(base).name).toBe("Mocha");
  });
  it("drops recipe lines that use nothing", () => {
    expect(cleanProduct({ ...base, recipe: [{ stockId: "milk", qty: 0 }] }).recipe).toEqual([]);
  });
  it("rejects what the POS could not sell", () => {
    const bad: Partial<Product>[] = [
      { name: " " },
      { price: -1 },
      { price: 10.5 },
      { price: Number.NaN },
      { options: [size, { ...size, name: "size" }] },
      { options: [{ ...size, choices: [] }] },
      { options: [{ ...size, choices: [{ name: "A", price: 0 }, { name: "a", price: 0 }] }] },
      { recipe: [{ stockId: "milk", qty: -1 }] },
      { recipe: [{ stockId: "milk", qty: 1 }, { stockId: "milk", qty: 2 }] },
    ];
    for (const change of bad) expect(() => cleanProduct({ ...base, ...change }), JSON.stringify(change)).toThrow();
  });
});

describe("selling a stock item on the menu", () => {
  const item: StockItem = { id: "water", name: "Water bottle", unit: "pc", reorderLevel: 2, image: "/water.jpg" };

  it("creates a menu product with the same name, photo and a one-unit recipe", () => {
    const product = stockMenuProduct(item, 1500, " Drinks ", "p1");
    expect(product).toEqual({
      id: "p1", name: "Water bottle", category: "Drinks", price: 1500, options: [],
      recipe: [{ stockId: "water", qty: 1 }], available: true, prepared: false, image: "/water.jpg",
    });
  });

  it("requires a positive whole selling price and a category", () => {
    for (const price of [0, -100, 10.5, Number.NaN]) {
      expect(() => stockMenuProduct(item, price, "Drinks")).toThrow("Selling price");
    }
    expect(() => stockMenuProduct(item, 1500, " ")).toThrow("category");
  });

  it("finds the menu product already linked to a stock item", () => {
    const linked: Product = { ...stockMenuProduct(item, 1500, "Drinks", "p1") };
    const other: Product = { ...base, id: "mocha", recipe: [{ stockId: "milk", qty: 10 }] };
    expect(linkedProduct("water", [other, linked])?.id).toBe("p1");
    expect(linkedProduct("beans", [other, linked])).toBeUndefined();
  });

  it("allows a product to keep its own name but rejects another with the same name", () => {
    const mocha = cleanProduct(base);
    expect(() => uniqueProduct(mocha, [mocha])).not.toThrow();
    expect(() => uniqueProduct(mocha, [mocha, { ...mocha, id: "y", name: "mocha" }])).toThrow("already exists");
  });
});
