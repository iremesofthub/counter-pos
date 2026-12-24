import { describe, expect, it } from "vitest";
import type { Product, StockItem } from "@/lib/types";
import { cleanProduct, linkedProduct, optionSummary, stockMenuDraft, stockMenuProduct, uniqueProduct, updateStockMenuProduct } from "./logic";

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

  it("saves full-price options with their full amount and derives the starting price", () => {
    const product = cleanProduct({
      ...base, price: 1,
      options: [
        {
          name: " Weight ", required: true, pricing: "full",
          choices: [{ name: "1KG", price: 0, amount: 15000 }, { name: "2KG", price: 0, amount: 28000 }],
        },
        {
          name: "Pack", required: false, pricing: "full",
          choices: [{ name: "Gift box", price: 0, amount: 5000 }],
        },
      ],
    });
    expect(product.price).toBe(15000);
    expect(product.options).toEqual([
      {
        name: "Weight", required: true, pricing: "full",
        choices: [{ name: "1KG", price: 0, amount: 15000 }, { name: "2KG", price: 13000, amount: 28000 }],
      },
      {
        name: "Pack", required: false, pricing: "full",
        choices: [{ name: "Gift box", price: 0, amount: 5000 }],
      },
    ]);
    for (const amount of [-1, 10.5, Number.NaN]) {
      expect(() => cleanProduct({
        ...base,
        options: [{
          name: "Weight", required: true, pricing: "full",
          choices: [{ name: "1KG", price: 0, amount }],
        }],
      })).toThrow("whole numbers");
    }
  });
});

describe("selling a stock item on the menu", () => {
  const item: StockItem = { id: "water", name: "Water bottle", unit: "pc", reorderLevel: 2, image: "/water.jpg" };

  it("creates a menu product with the same name, photo and a one-unit recipe", () => {
    const product = stockMenuProduct(item, { category: " Drinks ", prices: [{ name: "", price: 1500 }] }, "p1");
    expect(product).toEqual({
      id: "p1", name: "Water bottle", category: "Drinks", price: 1500, options: [],
      recipe: [{ stockId: "water", qty: 1 }], available: true, prepared: false, image: "/water.jpg",
    });
  });

  it("requires a positive whole selling price and a category", () => {
    for (const price of [0, -100, 10.5, Number.NaN]) {
      expect(() => stockMenuProduct(item, { category: "Drinks", prices: [{ name: "", price }] })).toThrow("price");
    }
    expect(() => stockMenuProduct(item, { category: " ", prices: [{ name: "", price: 1500 }] })).toThrow("category");
  });

  it("finds the menu product already linked to a stock item", () => {
    const linked: Product = { ...stockMenuProduct(item, { category: "Drinks", prices: [{ name: "", price: 1500 }] }, "p1") };
    const other: Product = { ...base, id: "mocha", recipe: [{ stockId: "milk", qty: 10 }] };
    expect(linkedProduct("water", [other, linked])?.id).toBe("p1");
    expect(linkedProduct("beans", [other, linked])).toBeUndefined();
  });

  it("summarises one required choice group with each choice's full price", () => {
    const product = stockMenuProduct(item, {
      category: "Drinks", groupName: "Shot",
      prices: [{ name: "1 shot", price: 5000 }, { name: "2 shots", price: 20000 }],
    }, "p1");
    expect(optionSummary(product)).toBe("Shot: 1 shot RWF 5,000 · 2 shots RWF 20,000");
    expect(optionSummary({ ...product, options: [] })).toBe("");
    expect(optionSummary({
      ...product,
      options: [
        { name: "Size", required: true, choices: [{ name: "Large", price: 0 }] },
        { name: "Milk", required: false, choices: [{ name: "Oat", price: 500 }] },
      ],
    })).toBe("Size, Milk");
  });

  it("allows a product to keep its own name but rejects another with the same name", () => {
    const mocha = cleanProduct(base);
    expect(() => uniqueProduct(mocha, [mocha])).not.toThrow();
    expect(() => uniqueProduct(mocha, [mocha, { ...mocha, id: "y", name: "mocha" }])).toThrow("already exists");
  });

  it("builds required priced choices from total prices", () => {
    const product = stockMenuProduct(item, {
      category: " Drinks ",
      groupName: " Shot ",
      prices: [
        { name: "1 shot", price: 5000 },
        { name: "2 shots", price: 20000 },
        { name: "3 shots", price: 60000 },
      ],
    }, "p1");
    expect(product.category).toBe("Drinks");
    expect(product.price).toBe(5000);
    expect(product.options).toEqual([{
      name: "Shot",
      required: true,
      pricing: "full",
      choices: [
        { name: "1 shot", price: 0, amount: 5000 },
        { name: "2 shots", price: 15000, amount: 20000 },
        { name: "3 shots", price: 55000, amount: 60000 },
      ],
    }]);
    expect(product.recipe).toEqual([{ stockId: "water", qty: 1 }]);
    expect(product.image).toBe("/water.jpg");
  });

  it("allows a single price row and uses its label as the menu name, or the stock name when blank", () => {
    const product = stockMenuProduct(item, { category: "Drinks", prices: [{ name: "Bottle", price: 1500 }] }, "p2");
    expect(product.price).toBe(1500);
    expect(product.name).toBe("Bottle");
    expect(product.options).toEqual([]);
    expect(stockMenuProduct(item, { category: "Drinks", prices: [{ name: " ", price: 1500 }] }, "p3").name).toBe("Water bottle");
  });

  it("rejects invalid prices and categories", () => {
    expect(() => stockMenuProduct(item, { category: "Drinks", prices: [] })).toThrow("price");
    for (const price of [0, -100, 10.5, Number.NaN]) {
      expect(() => stockMenuProduct(item, { category: "Drinks", prices: [{ name: "1 shot", price }] })).toThrow("price");
    }
    expect(() => stockMenuProduct(item, { category: " ", prices: [{ name: "", price: 1500 }] })).toThrow("category");
  });

  it("defaults blank option labels to the stock name without colliding", () => {
    const product = stockMenuProduct(item, {
      category: "Drinks", groupName: "Shot",
      prices: [{ name: "", price: 5000 }, { name: " ", price: 20000 }, { name: "3 shots", price: 60000 }],
    }, "p1");
    expect(product.name).toBe("Water bottle");
    expect(product.options[0].choices.map((c) => c.name)).toEqual(["Water bottle", "Water bottle 2", "3 shots"]);
    expect(() => stockMenuProduct(item, {
      category: "Drinks", groupName: "Shot", prices: [{ name: "Shot", price: 5000 }, { name: " shot ", price: 20000 }],
    })).toThrow("same choice");
  });

  it("reads saved choices back as editable total prices", () => {
    const product = stockMenuProduct(item, {
      category: "Drinks", groupName: "Shot",
      prices: [{ name: "1 shot", price: 5000 }, { name: "2 shots", price: 20000 }, { name: "3 shots", price: 60000 }],
    }, "p1");
    const draft = stockMenuDraft(product);
    expect(draft).toMatchObject({ category: "Drinks", groupName: "Shot", editable: true });
    expect(draft.prices).toEqual([
      { name: "1 shot", price: "5000" },
      { name: "2 shots", price: "20000" },
      { name: "3 shots", price: "60000" },
    ]);
  });

  it("updates a linked product while keeping its recipe and placement", () => {
    const existing: Product = {
      ...stockMenuProduct(item, { category: "Drinks", prices: [{ name: "", price: 5000 }] }, "p1"),
      recipe: [{ stockId: "water", qty: 2 }],
      available: false,
      prepared: true,
      popular: true,
      sort: 4,
      area: "bar",
      image: "/old.jpg",
    };
    const updated = updateStockMenuProduct(existing, { id: item.id, name: "Single Malt" }, {
      category: "Spirits", groupName: "Shot",
      prices: [{ name: "1 shot", price: 5000 }, { name: "2 shots", price: 20000 }],
    });
    expect(updated.id).toBe("p1");
    expect(updated.name).toBe("Single Malt");
    expect(updated.image).toBe("/old.jpg");
    expect(updated.category).toBe("Spirits");
    expect(updated.price).toBe(5000);
    expect(updated.options[0].choices.map((c) => c.price)).toEqual([0, 15000]);
    expect(updated.recipe).toEqual(existing.recipe);
    expect(updated.available).toBe(false);
    expect(updated.prepared).toBe(true);
    expect(updated.popular).toBe(true);
    expect(updated.sort).toBe(4);
    expect(updated.area).toBe("bar");

    // A stock photo fills in a missing menu photo, but never replaces a menu photo.
    const withStockPhoto = updateStockMenuProduct(
      { ...existing, image: undefined }, item,
      { category: "Drinks", prices: [{ name: "", price: 5000 }] },
    );
    expect(withStockPhoto.image).toBe("/water.jpg");
    const keepsMenuPhoto = updateStockMenuProduct(existing, item, {
      category: "Drinks", prices: [{ name: "", price: 5000 }],
    });
    expect(keepsMenuPhoto.image).toBe("/old.jpg");
  });

  it("locks products with several option groups or an optional group", () => {
    const multi: Product = {
      ...base, id: "m", options: [
        { name: "Size", required: true, choices: [{ name: "S", price: 0 }] },
        { name: "Milk", required: false, choices: [{ name: "Oat", price: 500 }] },
      ],
    };
    const draft = stockMenuDraft(multi);
    expect(draft.editable).toBe(false);
    expect(draft.summary).toContain("Size");
    expect(draft.summary).toContain("Milk");

    const optional = stockMenuDraft({
      ...base, id: "o",
      options: [{ name: "Size", required: false, choices: [{ name: "S", price: 0 }] }],
    });
    expect(optional.editable).toBe(false);

    const plain = stockMenuDraft({ ...base, id: "p", price: 1500, options: [] });
    expect(plain).toMatchObject({ editable: true, category: "Coffee" });
    expect(plain.prices).toEqual([{ name: "Mocha", price: "1500" }]);
  });
});
