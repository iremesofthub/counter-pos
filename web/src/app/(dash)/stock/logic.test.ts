import { describe, expect, it } from "vitest";
import { level, movementQty, sortRows, stockCsv, packTotal, amountText, splitPacks, wastageTag, purchaseCost, expiryLevel, daysUntil } from "./logic";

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
    expect(level(0, 5)).toBe("out");
    expect(level(5, 5)).toBe("low");
    expect(level(6, 5)).toBe("ok");
  });
});

describe("stock table", () => {
  const row = (name: string, qty: number, state: "out" | "low" | "ok") => ({ id: name, name, unit: "g", qty, reorderLevel: 1, used: 0, usedIn: 0, state });

  it("sorts by quantity and by urgency", () => {
    const rows = [row("b", 5, "ok"), row("a", 0, "out"), row("c", 1, "low")];
    expect(sortRows(rows, "qty", false).map((r) => r.name)).toEqual(["b", "c", "a"]);
    expect(sortRows(rows, "state", true).map((r) => r.name)).toEqual(["a", "c", "b"]);
  });

  it("keeps a name from running as a formula in the export", () => {
    expect(stockCsv([row('=1+1,"x"', 2, "ok")]).split("\r\n")[1]).toBe(`"'=1+1,""x""",g,2,1,0,0,ok,`);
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
  it("sorts dates chronologically, undated last", () => {
    const r = (name: string, expiry?: string) => ({ id: name, name, unit: "g", qty: 1, reorderLevel: 1, used: 0, usedIn: 0, state: "ok" as const, expiry });
    const rows = [r("b", "2027-01-05"), r("a", "2026-12-25"), r("c")];
    expect(sortRows(rows, "expiry", true).map((x) => x.name)).toEqual(["a", "b", "c"]);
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
