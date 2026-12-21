import { describe, expect, it } from "vitest";
import { rowToStock, stockToRow } from "./rows";
import type { StockItem } from "./types";

describe("stock rows", () => {
  it("keeps the photo and pack details through a row round trip", () => {
    const item: StockItem = {
      id: "s1", name: "Milk", unit: "ml", reorderLevel: 500,
      image: "data:image/webp;base64,AAAA", packName: "Box", packSize: 12,
    };
    expect(rowToStock(stockToRow("b", item))).toEqual(item);
  });

  it("sends empty photo and pack fields as null and omits them when read back", () => {
    const row = stockToRow("b", { id: "s2", name: "Sugar", unit: "g", reorderLevel: 100 });
    expect(row).toMatchObject({ image: null, pack_name: null, pack_size: null });
    expect(rowToStock(row)).toEqual({ id: "s2", name: "Sugar", unit: "g", reorderLevel: 100 });
  });

  it("reads a numeric pack size sent as text", () => {
    const item = rowToStock({
      id: "s3", name: "Water", unit: "pc", reorder_level: 6,
      image: null, pack_name: "Pack", pack_size: "12.0",
    });
    expect(item).toEqual({ id: "s3", name: "Water", unit: "pc", reorderLevel: 6, packName: "Pack", packSize: 12 });
  });

  it("keeps cost and expiry through a row round trip", () => {
    const item: StockItem = { id: "s4", name: "Beans", unit: "g", reorderLevel: 500, cost: 12, expiryDate: "2027-01-05" };
    expect(rowToStock(stockToRow("b", item))).toEqual(item);
  });

  it("sends empty cost and expiry fields as null and omits them when read back", () => {
    const bare: StockItem = { id: "s5", name: "Cups", unit: "pc", reorderLevel: 50 };
    const row = stockToRow("b", bare);
    expect(row).toMatchObject({ cost: null, expiry_date: null });
    expect(rowToStock(row)).toEqual(bare);
  });

  it("reads a numeric cost sent as text", () => {
    const item = rowToStock({ id: "s6", name: "Milk", unit: "ml", reorder_level: 3000, cost: "1.5", expiry_date: "2026-12-26" });
    expect(item).toEqual({ id: "s6", name: "Milk", unit: "ml", reorderLevel: 3000, cost: 1.5, expiryDate: "2026-12-26" });
  });
});
