import { describe, expect, it } from "vitest";
import { fullChoiceAmount, hasLineOptions, isFullGroup, lineOptionLabels, priceForSelection, selectionDetails, type GroupPick } from "./options";
import type { CartLine, Product } from "./types";

const weightGroup = {
  name: "Weight",
  required: true,
  pricing: "full" as const,
  choices: [
    { name: "1KG", price: 0, amount: 15000 },
    { name: "2KG", price: 13000, amount: 28000 },
  ],
};

const akabenzi: Product = {
  id: "akabenzi", name: "Akabenzi", category: "Main Meals", price: 15000,
  options: [weightGroup], recipe: [], available: true, prepared: true,
};

const pick = (names: string[]): GroupPick[] => [{ group: weightGroup, choices: weightGroup.choices.filter((c) => names.includes(c.name)) }];

describe("full-price menu options", () => {
  it("charges the chosen choice's full amount", () => {
    const picks = pick(["1KG"]);
    expect(isFullGroup(akabenzi, weightGroup)).toBe(true);
    expect(fullChoiceAmount(akabenzi, weightGroup, weightGroup.choices[0])).toBe(15000);
    expect(priceForSelection(akabenzi, picks)).toBe(15000);
    expect(selectionDetails(akabenzi, picks)).toEqual([{ group: "Weight", name: "1KG", amount: 15000 }]);
  });

  it("adds the amounts when Enable all lets several choices be picked", () => {
    const picks = pick(["1KG", "2KG"]);
    expect(priceForSelection(akabenzi, picks)).toBe(43000);
    expect(selectionDetails(akabenzi, picks)).toEqual([
      { group: "Weight", name: "1KG", amount: 15000 },
      { group: "Weight", name: "2KG", amount: 28000 },
    ]);
  });

  it("keeps optional full-price groups off the starting price until chosen", () => {
    const product: Product = {
      ...akabenzi,
      options: [weightGroup, {
        name: "Pack", required: false, pricing: "full",
        choices: [{ name: "Gift box", price: 0, amount: 5000 }],
      }],
    };
    expect(priceForSelection(product, pick(["1KG"]))).toBe(15000);
    expect(priceForSelection(product, [...pick(["1KG"]), {
      group: product.options[1], choices: product.options[1].choices,
    }])).toBe(20000);
  });

  it("adds extra-price choices, including alongside a full-price group", () => {
    const sauce = { name: "Sauce", required: false, pricing: "extra" as const, choices: [{ name: "BBQ", price: 500 }] };
    const product: Product = { ...akabenzi, options: [weightGroup, sauce] };
    const picks = [...pick(["1KG"]), { group: sauce, choices: sauce.choices }];
    expect(priceForSelection(product, picks)).toBe(15500);
    expect(selectionDetails(product, picks)).toEqual([
      { group: "Weight", name: "1KG", amount: 15000 },
      { group: "Sauce", name: "BBQ", amount: 500 },
    ]);
  });

  it("reads older single required groups as total prices", () => {
    const legacy: Product = {
      ...akabenzi, price: 5000,
      options: [{ name: "Size", required: true, choices: [{ name: "1 shot", price: 0 }, { name: "2 shots", price: 15000 }] }],
    };
    expect(isFullGroup(legacy, legacy.options[0])).toBe(true);
    expect(priceForSelection(legacy, [{ group: legacy.options[0], choices: [legacy.options[0].choices[1]] }])).toBe(20000);
  });

  it("shows selected labels with their amounts, falling back to old labels", () => {
    const line: CartLine = {
      productId: "akabenzi", name: "Akabenzi", unitPrice: 43000, qty: 1, choices: ["1KG", "2KG"],
      selected: [{ group: "Weight", name: "1KG", amount: 15000 }, { group: "Weight", name: "2KG", amount: 28000 }],
    };
    expect(lineOptionLabels(line)).toBe("1KG · RWF 15,000, 2KG · RWF 28,000");
    expect(hasLineOptions(line)).toBe(true);
    expect(lineOptionLabels({ ...line, selected: undefined })).toBe("1KG, 2KG");
    expect(hasLineOptions({ ...line, choices: [], selected: undefined })).toBe(false);
  });
});
