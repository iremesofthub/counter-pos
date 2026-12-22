import { describe, expect, it } from "vitest";
import { movementToRow, rowToMovement } from "./rows";
import type { StockMovement } from "./types";

describe("movement rows", () => {
  it("keeps cost, tag and by through a row round trip", () => {
    const m: StockMovement = {
      id: "m1", stockId: "s1", qty: -5, reason: "wastage", ref: "spilled milk", at: 1734700000000, location: "shop",
      cost: 1.5, tag: "damaged", by: "Aline",
    };
    expect(rowToMovement(movementToRow("b", m))).toEqual(m);
  });

  it("sends absent optional fields as null and omits them when read back", () => {
    const bare: StockMovement = { id: "m2", stockId: "s1", qty: 3, reason: "sale", ref: "o1", at: 1734700000000, location: "shop" };
    const row = movementToRow("b", bare);
    expect(row).toMatchObject({ cost: null, tag: null, by: null });
    expect(rowToMovement(row)).toEqual(bare);
  });

  it("reads a numeric cost sent as text", () => {
    const m = rowToMovement({
      id: "m3", stock_id: "s1", qty: "-2", reason: "purchase", ref: "", at: "2026-12-21T10:00:00.000Z",
      cost: "12.5", tag: null, by: null,
    });
    expect(m).toEqual({
      id: "m3", stockId: "s1", qty: -2, reason: "purchase", ref: "",
      at: Date.parse("2026-12-21T10:00:00.000Z"), location: "shop", cost: 12.5,
    });
  });
});