import { describe, expect, it } from "vitest";
import type { Order, Product } from "@/lib/types";
import { filterTickets, inStates, NO_FILTER, preparedLines, waitLevel } from "./tickets";

const order = (over: Partial<Order>): Order => ({
  id: "a", receiptNo: "T-000001", orderNo: 1, type: "counter", lines: [], total: 0, tax: 0,
  method: "cash", tendered: 0, cashier: "c", status: "paid", prepStatus: "new", createdAt: 0, printCount: 0,
  ...over,
});

describe("waitLevel", () => {
  it("turns amber at 5 minutes and red at 10", () => {
    expect(waitLevel(0, 4 * 60_000)).toBe("ok");
    expect(waitLevel(0, 5 * 60_000)).toBe("warn");
    expect(waitLevel(0, 10 * 60_000)).toBe("late");
  });
});

describe("inStates", () => {
  it("keeps paid orders in the wanted states, oldest first", () => {
    const list = [
      order({ id: "late", createdAt: 2 }),
      order({ id: "void", status: "void" }),
      order({ id: "done", prepStatus: "served" }),
      order({ id: "early", createdAt: 1, prepStatus: "preparing" }),
    ];
    expect(inStates(list, ["new", "preparing"]).map((o) => o.id)).toEqual(["early", "late"]);
  });
});

describe("preparedLines", () => {
  it("drops ready-to-sell items and keeps unknown ones", () => {
    const products = [{ id: "coffee", prepared: true }, { id: "water", prepared: false }] as Product[];
    const lines = ["coffee", "water", "gone"].map((id) => ({ productId: id, name: id, unitPrice: 1, qty: 1, choices: [] }));
    expect(preparedLines(order({ lines }), products).map((l) => l.productId)).toEqual(["coffee", "gone"]);
  });

  it("never leaves a ticket empty when the menu changed after the sale", () => {
    const products = [{ id: "water", prepared: false }] as Product[];
    const lines = [{ productId: "water", name: "water", unitPrice: 1, qty: 1, choices: [] }];
    expect(preparedLines(order({ lines }), products)).toEqual(lines);
  });
});


describe("filterTickets", () => {
  const line = { productId: "latte", name: "Latte", unitPrice: 1, qty: 1, choices: [] };
  const list = [
    order({ id: "t", orderNo: 12, type: "dine-in", table: "4" }),
    order({ id: "c", orderNo: 13, lines: [line] }),
    order({ id: "a", orderNo: 14, type: "takeaway" }),
  ];
  const ids = (type: "all" | "dine-in" | "counter", query: string) => filterTickets(list, { type, query }).map((o) => o.id);

  it("finds by number, table or item, within the chosen kind", () => {
    expect(filterTickets(list, NO_FILTER)).toEqual(list);
    expect(ids("all", "#13")).toEqual(["c"]);
    expect(ids("all", " table 4 ")).toEqual(["t"]);
    expect(ids("all", "latt")).toEqual(["c"]);
    expect(ids("dine-in", "latte")).toEqual([]);
    expect(ids("counter", "")).toEqual(["c"]);
  });
});
