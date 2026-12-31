import { describe, expect, it } from "vitest";
import { removedOrders } from "./removed";

describe("removedOrders", () => {
  it("drops an order the server deleted, even with a change still waiting", () => {
    expect(removedOrders(["a", "b"], ["a"], new Set(["orders:a"]))).toEqual(["a"]);
  });

  it("keeps an order missing from a partial download", () => {
    expect(removedOrders(["a"], [], new Set())).toEqual([]);
  });

  it("after a full download, drops what the server lacks but keeps unsent sales", () => {
    expect(removedOrders(["a", "b", "c"], [], new Set(["orders:c"]), new Set(["a"]))).toEqual(["b"]);
  });
});
