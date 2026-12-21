import { describe, expect, it } from "vitest";
import type { Product } from "@/lib/types";
import { cleanProduct } from "./logic";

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
