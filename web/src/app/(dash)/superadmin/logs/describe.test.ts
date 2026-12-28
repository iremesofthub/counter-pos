import { describe, expect, it } from "vitest";
import { facts } from "./describe";

describe("activity log lines", () => {
  it("shows what a change was before and after", () => {
    expect(facts({ op: "update", details: { price: [100, 200], note: ["", "late"] } })).toEqual(["price: 100 → 200", "note: none → late"]);
  });

  it("lists what was added or deleted, leaving out empty values and ids", () => {
    expect(facts({ op: "delete", details: { id: "x", table_no: null, reorder_level: 3, lines: [{ qty: 1 }] } }))
      .toEqual(['reorder level: 3', 'lines: [{"qty":1}]']);
  });
});
