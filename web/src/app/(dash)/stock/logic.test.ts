import { describe, expect, it } from "vitest";
import type { StockMovement } from "@/lib/types";
import { level, movementQty, movementReference, sortRows, stockCsv, packTotal, amountText, splitPacks, wastageTag, purchaseCost, expiryLevel, daysUntil, beforeQty, qtyText, usageCutoff, usedInWindow, isZeroCost, type Row } from "./logic";

describe("movementQty", () => {
  it("signs purchases and wastage", () => {
    expect(movementQty("purchase", 10, 5)).toBe(10);
    expect(movementQty("wastage", 2, 5)).toBe(-2);
  });
  it("turns a count into the difference from what is on hand", () => {
    expect(movementQty("count", 8, 5)).toBe(3);
    expect(movementQty("count", 0, 5)).toBe(-5);
    expect(movementQty("count", 0.3, 0.1)).toBe(0.2);
  });
  it("rejects bad quantities", () => {
    expect(() => movementQty("purchase", 0, 5)).toThrow();
    expect(() => movementQty("count", -1, 5)).toThrow();
    expect(() => movementQty("purchase", Number.NaN, 5)).toThrow();
    expect(() => movementQty("wastage", 6, 5)).toThrow();
  });
});

describe("level", () => {
  it("flags out and low stock", () => {
    expect(level(-1, 5)).toBe("out");
    expect(level(0, 5)).toBe("out");
    expect(level(5, 5)).toBe("low");
    expect(level(6, 5)).toBe("ok");
  });
});

describe("stock totals", () => {
  it("puts the used/sold quantity back into the before quantity", () => {
    expect(beforeQty(96, 0)).toBe(96);
    expect(beforeQty(4964, 36)).toBe(5000);
    expect(beforeQty(0.3, 0.1)).toBe(0.4);
  });

  it("formats plain base-unit quantities", () => {
    expect(qtyText(96)).toBe("96");
    expect(qtyText(1350.5)).toBe("1,350.5");
    expect(qtyText(0.1 + 0.2)).toBe("0.3");
  });
});

describe("used/sold in the last 30 days", () => {
  const since = new Date(2026, 11, 22).getTime();
  const move = (stockId: string, reason: StockMovement["reason"], qty: number, at: number) => ({ stockId, reason, qty, at });

  it("starts at local midnight 29 days before today", () => {
    expect(usageCutoff(new Date(2026, 11, 22, 15, 30).getTime())).toBe(new Date(2026, 10, 23).getTime());
  });

  it("nets sales, voids and wastage in the window and ignores other reasons and older movements", () => {
    const used = usedInWindow([
      move("water", "opening", 96, since - 1),
      move("water", "sale", -2, since),
      move("water", "void", 2, since + 1),
      move("water", "purchase", 12, since + 2),
      move("water", "correction", -3, since + 3),
      move("beans", "sale", -10, since),
      move("beans", "void", 1, since + 1),
      move("beans", "wastage", -4, since + 2),
      move("beans", "sale", -5, since - 1),
      move("milk", "wastage", -2.5, since),
    ], since);
    expect(used.get("water")).toBe(0);
    expect(used.get("beans")).toBe(13);
    expect(used.get("milk")).toBe(2.5);
  });
});

describe("stock table", () => {
  const row = (name: string, left: number, state: "out" | "low" | "ok", extra: Partial<Row> = {}): Row =>
    ({ id: name, name, unit: "g", before: left, used: 0, left, reorderLevel: 1, state, location: "shop", ...extra });

  it("sorts by every table column", () => {
    const rows = [
      row("b", 2, "ok", { unit: "pc", before: 10, used: 8, reorderLevel: 1 }),
      row("a", 0, "out", { unit: "g", before: 5, used: 5, reorderLevel: 4 }),
      row("c", 1, "low", { unit: "kg", before: 3, used: 2, reorderLevel: 2 }),
    ];
    expect(sortRows(rows, "name", true).map((r) => r.name)).toEqual(["a", "b", "c"]);
    expect(sortRows(rows, "unit", true).map((r) => r.name)).toEqual(["a", "c", "b"]);
    expect(sortRows(rows, "before", false).map((r) => r.name)).toEqual(["b", "a", "c"]);
    expect(sortRows(rows, "used", false).map((r) => r.name)).toEqual(["b", "a", "c"]);
    expect(sortRows(rows, "left", false).map((r) => r.name)).toEqual(["b", "c", "a"]);
    expect(sortRows(rows, "reorderLevel", false).map((r) => r.name)).toEqual(["a", "c", "b"]);
    expect(sortRows(rows, "state", true).map((r) => r.name)).toEqual(["a", "c", "b"]);
  });

  it("exports the new columns with readable statuses and keeps names from running as formulas", () => {
    const csv = stockCsv([row('=1+1,"x"', 2, "ok", { before: 5, used: 3, unit: "g", reorderLevel: 4 })]);
    expect(csv.split("\r\n")).toEqual([
      "Product,Unit,Before,Used/Sold,Left,Reorder point,Status",
      `"'=1+1,""x""",g,5,3,2,4,In stock`,
    ]);
    expect(stockCsv([row("a", 0, "out"), row("b", 1, "low")]).split("\r\n").slice(1).map((line) => line.split(",").pop()))
      .toEqual(["Out of stock", "Low stock"]);
  });
});

describe("expiry", () => {
  // Local noon, so the day boundary is unambiguous whichever way the test machine leans.
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0).getTime();
  it("has no state without a date", () => {
    expect(expiryLevel(undefined, at(2026, 12, 21))).toBeNull();
    expect(daysUntil(undefined, at(2026, 12, 21))).toBeNull();
  });
  it("counts whole days to the date", () => {
    expect(daysUntil("2026-12-21", at(2026, 12, 21))).toBe(0);
    expect(daysUntil("2026-12-28", at(2026, 12, 21))).toBe(7);
    expect(daysUntil("2026-12-20", at(2026, 12, 21))).toBe(-1);
  });
  it("flags expired and soon", () => {
    expect(expiryLevel("2026-12-20", at(2026, 12, 21))).toBe("expired");
    expect(expiryLevel("2026-12-21", at(2026, 12, 21))).toBe("soon");
    expect(expiryLevel("2026-12-28", at(2026, 12, 21))).toBe("soon");
    expect(expiryLevel("2026-12-29", at(2026, 12, 21))).toBe("ok");
  });
});

describe("packTotal", () => {
  it("counts whole packs and loose units", () => expect(packTotal(2, 3, 12)).toBe(27));
});

describe("packs", () => {
  const water = { unit: "pc", packName: "Box", packSize: 12 };
  it("splits into whole packs and loose units", () => expect(splitPacks(27, 12)).toEqual({ packs: 2, loose: 3 }));
  it("names them", () => {
    expect(amountText(27, water)).toBe("2 Box + 3 pc");
    expect(amountText(24, water)).toBe("2 Box");
    expect(amountText(5, water)).toBe("5 pc");
    expect(amountText(5, { unit: "pc" })).toBe("5 pc");
    expect(amountText(48, { unit: "pc", packSize: 25 })).toBe("1 Pack + 23 pc");
  });
});

describe("wastageTag", () => {
  it("accepts the four causes", () => {
    expect(wastageTag("expired")).toBe("expired");
    expect(wastageTag("damaged")).toBe("damaged");
    expect(wastageTag("spilled")).toBe("spilled");
    expect(wastageTag("other")).toBe("other");
  });
  it("refuses anything else", () => {
    expect(() => wastageTag("")).toThrow();
    expect(() => wastageTag("broken")).toThrow();
    expect(() => wastageTag(null)).toThrow();
  });
});

describe("purchaseCost", () => {
  it("reads a cost, and treats blank or zero as no cost", () => {
    expect(purchaseCost("12.5")).toBe(12.5);
    expect(purchaseCost(" 800 ")).toBe(800);
    expect(purchaseCost("0")).toBeUndefined();
    expect(purchaseCost("")).toBeUndefined();
    expect(purchaseCost(null)).toBeUndefined();
  });
  it("refuses bad costs", () => {
    expect(() => purchaseCost("-1")).toThrow();
    expect(() => purchaseCost("abc")).toThrow();
  });
});

describe("zero cost warning", () => {
  it("warns only when an entered cost is zero", () => {
    expect(isZeroCost("0")).toBe(true);
    expect(isZeroCost("0.00")).toBe(true);
    expect(isZeroCost(" 0 ")).toBe(true);
    expect(isZeroCost("")).toBe(false);
    expect(isZeroCost(null)).toBe(false);
    expect(isZeroCost("12.5")).toBe(false);
    expect(isZeroCost("abc")).toBe(false);
  });
});

describe("movementReference", () => {
  const orders = new Map([["order-uuid", { orderNo: 12, receiptNo: "B81A-000001" }]]);
  const ref = (reason: StockMovement["reason"], r: string, location?: "shop" | "kitchen", qty = -1) =>
    movementReference({ reason, ref: r, qty, location: location ?? "shop" }, orders);

  it("names the order and receipt for sales and voids instead of the raw order id", () => {
    expect(ref("sale", "order-uuid")).toBe("Order #12 · B81A-000001");
    expect(ref("void", "order-uuid", "shop", 1)).toBe("Order #12 · B81A-000001");
    expect(ref("sale", "missing-order")).toBe("");
  });
  it("shows which way transferred stock moved, from either side's row", () => {
    expect(ref("transfer", "same-ref", "shop", -2)).toBe("Shop → Kitchen");
    expect(ref("transfer", "same-ref", "kitchen", 2)).toBe("Shop → Kitchen");
    expect(ref("transfer", "same-ref", "kitchen", -2)).toBe("Kitchen → Shop");
    expect(ref("transfer", "same-ref", "shop", 2)).toBe("Kitchen → Shop");
  });
  it("keeps typed notes and hides the seed marker", () => {
    expect(ref("purchase", "INV-104")).toBe("INV-104");
    expect(ref("wastage", "Past use-by date")).toBe("Past use-by date");
    expect(ref("opening", "seed", "shop", 24)).toBe("");
    expect(ref("opening", "", "shop", 10)).toBe("");
  });
});
