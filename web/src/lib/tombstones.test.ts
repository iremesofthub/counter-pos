import { describe, expect, it } from "vitest";
import { deletedStockIds, deletedStockKey, hideDeletedMovements, hideDeletedStock } from "./tombstones";

describe("stock deletion tombstones", () => {
  it("reads deleted stock ids from local meta keys", () => {
    const key = deletedStockKey("water");
    expect(key.startsWith("deletedStock:")).toBe(true);
    expect([...deletedStockIds([{ key }, { key: "pulledAt" }])]).toEqual(["water"]);
  });

  it("hides deleted stock and its movements from sync pulls", () => {
    const deleted = new Set(["water"]);
    expect(hideDeletedStock([{ id: "water" }, { id: "milk" }], deleted)).toEqual([{ id: "milk" }]);
    expect(hideDeletedMovements([{ stockId: "water" }, { stockId: "milk" }], deleted)).toEqual([{ stockId: "milk" }]);
  });
});
