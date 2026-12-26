import { describe, expect, it } from "vitest";
import { addLine, cartTotal, cartStockCheck, choiceNeed, formatReceiptNo, lineRecipe, onHand, reverseMovements, snapshotLines, stockUsage, usageCosts, shortageText } from "./calc";
import type { CartLine, Product, StockItem, StockMovement } from "./types";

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

  it("keeps lines with different picked options and amounts apart", () => {
    const first: CartLine = {
      ...latte, choices: ["1KG"], selected: [{ group: "Weight", name: "1KG", amount: 15000 }],
    };
    const second: CartLine = {
      ...latte, choices: ["2KG"], selected: [{ group: "Weight", name: "2KG", amount: 28000 }],
    };
    const merged = addLine(addLine([], first), first);
    expect(merged).toHaveLength(1);
    expect(merged[0].qty).toBe(2);
    expect(addLine(merged, second)).toHaveLength(2);
  });

  it("multiplies recipes by quantity", () => {
    const usage = stockUsage([{ ...latte, qty: 3 }], products);
    expect(usage.get("beans")).toBe(54);
    expect(usage.get("milk")).toBe(600);
  });

  it("sums the stock ledger", () => {
    const base = { ref: "", at: 0 };
    const totals = onHand([
      { ...base, id: "1", stockId: "milk", qty: 1000, reason: "opening", location: "shop" },
      { ...base, id: "2", stockId: "milk", qty: -200, reason: "sale", location: "shop" },
    ]);
    expect(totals.get("milk")).toBe(800);
  });

  it("returns voided stock as new rows that cancel the sale", () => {
    const sold: StockMovement[] = [{ id: "1", stockId: "milk", qty: -200, reason: "sale" as const, ref: "o1", at: 0, location: "shop" }];
    const [back] = reverseMovements(sold, 5);
    expect(back).toMatchObject({ stockId: "milk", qty: 200, reason: "void", ref: "o1", at: 5 });
    expect(back.id).not.toBe("1");
  });

  it("keeps the cost of the sold rows and names who voided", () => {
    const sold: StockMovement[] = [{ id: "1", stockId: "milk", qty: -200, reason: "sale" as const, ref: "o1", at: 0, cost: 1.5, by: "Cashier", location: "shop" }];
    const [back] = reverseMovements(sold, 5, "Aline");
    expect(back).toMatchObject({ stockId: "milk", qty: 200, reason: "void", ref: "o1", at: 5, cost: 1.5, by: "Aline" });
    expect(back.id).not.toBe("1");
  });

  it("prefixes receipt numbers with the device", () => {
    expect(formatReceiptNo("K7", 12)).toBe("K7-000012");
  });
});

describe("sale cost snapshots", () => {
  const stock: StockItem[] = [
    { id: "beans", name: "Beans", unit: "g", reorderLevel: 1, cost: 12 },
    { id: "milk", name: "Milk", unit: "ml", reorderLevel: 1, cost: 1.5 },
    { id: "zero", name: "Zero", unit: "pc", reorderLevel: 1, cost: 0 },
  ];

  it("records recipe quantities and unit cost when every ingredient has a cost", () => {
    const [line] = snapshotLines([latte], products, stock);
    expect(line.unitCost).toBe(18 * 12 + 200 * 1.5);
    expect(line.ingredients).toEqual([{ stockId: "beans", qty: 18 }, { stockId: "milk", qty: 200 }]);
  });

  it("saves no cost when an ingredient cost is missing or zero, but still saves the recipe", () => {
    const missing: Product = { ...products[0], id: "missing", name: "Missing", recipe: [{ stockId: "beans", qty: 18 }, { stockId: "water", qty: 200 }] };
    const zero: Product = { ...products[0], id: "zero", name: "Zero", recipe: [{ stockId: "zero", qty: 1 }] };
    const lines = snapshotLines([
      { ...latte, productId: "missing" },
      { ...latte, productId: "zero" },
    ], [...products, missing, zero], stock);
    expect(lines[0]).toMatchObject({ ingredients: [{ stockId: "beans", qty: 18 }, { stockId: "water", qty: 200 }] });
    expect("unitCost" in lines[0]).toBe(false);
    expect("unitCost" in lines[1]).toBe(false);
  });

  it("saves no cost for an empty recipe", () => {
    const empty: Product = { ...products[0], id: "empty", name: "Empty", recipe: [] };
    const [line] = snapshotLines([{ ...latte, productId: "empty" }], [empty], stock);
    expect(line.ingredients).toEqual([]);
    expect("unitCost" in line).toBe(false);
  });

  it("puts a movement cost only on stock items with a positive cost", () => {
    const usage = new Map([["beans", 18], ["milk", 200], ["zero", 1], ["unknown", 2]]);
    const costs = usageCosts(usage, stock);
    expect(costs.get("beans")).toBe(12);
    expect(costs.get("milk")).toBe(1.5);
    expect(costs.has("zero")).toBe(false);
    expect(costs.has("unknown")).toBe(false);
  });
});

describe("choice recipes and stock checks", () => {
  const bottle: StockItem = { id: "jameson", name: "Jameson", unit: "shot", reorderLevel: 5, packName: "bottle", packSize: 25, cost: 400 };
  const jameson: Product = {
    id: "jameson", name: "Jameson", category: "Beverages", price: 500, available: true, prepared: false,
    options: [{
      name: "Serve", required: true, pricing: "full",
      choices: [
        { name: "Shot", price: 500, amount: 500, recipe: [{ stockId: "jameson", qty: 1 }] },
        { name: "Bottle", price: 10000, amount: 10000, recipe: [{ stockId: "jameson", qty: 25 }] },
      ],
    }],
    recipe: [{ stockId: "jameson", qty: 1 }],
  };

  const lineShot: CartLine = {
    productId: "jameson", name: "Jameson", unitPrice: 500, qty: 3, choices: ["Shot"],
    selected: [{ group: "Serve", name: "Shot", amount: 500 }],
  };
  const lineBottle: CartLine = {
    productId: "jameson", name: "Jameson", unitPrice: 10000, qty: 1, choices: ["Bottle"],
    selected: [{ group: "Serve", name: "Bottle", amount: 10000 }],
  };

  it("lineRecipe uses the chosen choice's recipe", () => {
    expect(lineRecipe(lineShot, [jameson])).toEqual([{ stockId: "jameson", qty: 1 }]);
    expect(lineRecipe(lineBottle, [jameson])).toEqual([{ stockId: "jameson", qty: 25 }]);
  });

  it("stockUsage multiplies choice recipes by line qty", () => {
    const usage = stockUsage([lineShot, lineBottle], [jameson]);
    expect(usage.get("jameson")).toBe(3 * 1 + 1 * 25);
  });

  it("choiceNeed returns the recipe a single choice needs", () => {
    expect(choiceNeed(jameson, "Serve", "Shot")).toEqual([{ stockId: "jameson", qty: 1 }]);
    expect(choiceNeed(jameson, "Serve", "Bottle")).toEqual([{ stockId: "jameson", qty: 25 }]);
  });

  it("cartStockCheck passes when stock covers total demand", () => {
    const onHand = new Map([["jameson", 30]]);
    expect(cartStockCheck([lineShot, lineBottle], [jameson], [bottle], onHand)).toEqual({ ok: true });
  });

  it("cartStockCheck reports the first shortage across all cart lines", () => {
    const onHand = new Map([["jameson", 10]]);
    const result = cartStockCheck([lineShot, lineBottle], [jameson], [bottle], onHand);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.shortage.stockId).toBe("jameson");
      expect(result.shortage.have).toBe(10);
      expect(result.shortage.need).toBe(3 * 1 + 1 * 25);
    }
  });

  it("cartStockCheck blocks Bottle but allows Shot with 10 shots left", () => {
    const onHand = new Map([["jameson", 10]]);
    expect(cartStockCheck([lineShot], [jameson], [bottle], onHand)).toEqual({ ok: true });
    expect(cartStockCheck([lineBottle], [jameson], [bottle], onHand).ok).toBe(false);
  });
});

describe("cost of a choice with its own recipe", () => {
  it("costs what the stock is taken by, not the base recipe", () => {
    const products = [{
      id: "j", recipe: [{ stockId: "jam", qty: 1 }],
      options: [{ name: "Serve", choices: [{ name: "Bottle", price: 0, recipe: [{ stockId: "jam", qty: 25 }] }] }],
    }] as unknown as Product[];
    const items = [{ id: "jam", cost: 400 }] as unknown as StockItem[];
    const bottle = { productId: "j", name: "Jameson", qty: 1, unitPrice: 80000, choices: ["Bottle"], selected: [{ group: "Serve", name: "Bottle", amount: 80000 }] };
    const [line] = snapshotLines([bottle], products, items);
    expect(line.ingredients).toEqual([{ stockId: "jam", qty: 25 }]);
    expect(line.unitCost).toBe(10000);
  });
});

describe("shortageText", () => {
  it("says sold out only when nothing is left", () => {
    expect(shortageText({ stockId: "s", name: "Soda", have: 0, need: 1 })).toBe("Soda is sold out.");
    expect(shortageText({ stockId: "s", name: "Soda", have: 25, need: 31 })).toBe("Not enough Soda: 25 left, 31 in this order.");
  });
});
