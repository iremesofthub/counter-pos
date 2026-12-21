import { describe, expect, it } from "vitest";
import { PRODUCTS, upgradeProduct } from "../../lib/seed";
import { ALL, categoriesOf, filterProducts, POPULAR, sortProducts } from "./menu";

describe("POS menu", () => {
  it("keeps seed order and lists categories in serving order", () => {
    const sorted = sortProducts([...PRODUCTS].reverse());
    expect(sorted[0].name).toBe("Grilled Chicken");
    expect(categoriesOf(sorted)).toEqual(["Beverages", "Starters", "Main Course", "Desserts"]);
  });

  it("filters by tab, search and availability", () => {
    expect(filterProducts(PRODUCTS, POPULAR, "", false).every((p) => p.popular)).toBe(true);
    expect(filterProducts(PRODUCTS, "Desserts", "latte", false).map((p) => p.id)).toEqual(["latte"]);
    expect(filterProducts([{ ...PRODUCTS[0], available: false }], ALL, "", true)).toEqual([]);
  });

  it("moves an untouched demo product to the new menu but leaves renamed ones", () => {
    const old = { ...PRODUCTS.find((p) => p.id === "latte")!, category: "Coffee", image: undefined, price: 9999 };
    expect(upgradeProduct(old)).toMatchObject({ category: "Beverages", image: "/products/latte.webp", price: 9999 });
    expect(upgradeProduct({ ...old, name: "House latte" }).image).toBeUndefined();
  });
});
