import { describe, expect, it } from "vitest";
import type { Product } from "@/lib/types";
import { matchMenu } from "./logic";

const item = (id: string, name: string, recipe: Product["recipe"] = []): Product =>
  ({ id, name, category: "Bar", price: 1000, options: [], recipe, available: true, prepared: false });
const menu = [item("1", "Jameson"), item("2", "Jameson (bottle)"), item("3", "Heineken", [{ stockId: "h", qty: 1 }]), item("4", "Fanta")];

describe("matching a stock row to the menu", () => {
  it("takes the exact name first", () => expect(matchMenu("jameson", menu)?.id).toBe("1"));
  it("ignores what is in brackets", () => expect(matchMenu("Fanta (bottles)", menu)?.id).toBe("4"));
  it("skips items already linked to stock", () => expect(matchMenu("Heineken", menu)).toBeUndefined());
  it("leaves it to the person when two could be meant", () => expect(matchMenu("Jameson (shots)", menu)).toBeUndefined());
  it("matches nothing for a blank name", () => expect(matchMenu(" ", menu)).toBeUndefined());
});
