import { describe, expect, it } from "vitest";
import { matches } from "./filter";

describe("matches", () => {
  const lines = [{ productId: "latte", name: "Latte", unitPrice: 1, qty: 1, choices: [] }];

  it("finds by table, order number or item", () => {
    expect(matches("", null)).toBe(true);
    expect(matches(" Table 4 ", "4")).toBe(true);
    expect(matches("#505", "3", 505)).toBe(true);
    expect(matches("latt", "3", 505, lines)).toBe(true);
    expect(matches("tea", "3", 505, lines)).toBe(false);
  });
});
