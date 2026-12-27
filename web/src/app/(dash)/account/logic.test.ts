import { describe, expect, it } from "vitest";
import type { Order } from "@/lib/types";
import { compactMoney, filterOrders, initials, isMine, itemsSummary, kitchenStats, profileOrders, profileStats } from "./logic";

function order(over: Partial<Order>): Order {
  return {
    id: "o1", receiptNo: "AB12-000001", orderNo: 1, type: "counter",
    lines: [{ productId: "cappuccino", name: "Cappuccino", unitPrice: 2500, qty: 2, choices: [] }],
    total: 5000, method: "cash", tendered: 5000, cashier: "Aline Uwase",
    status: "paid", prepStatus: "served", createdAt: 1_000, printCount: 0,
    ...over,
  };
}

describe("profile identity", () => {
  it("builds one or two avatar initials", () => {
    expect(initials("Aline Uwase")).toBe("AU");
    expect(initials("  eric  ")).toBe("E");
    expect(initials("Aline Marie Uwase")).toBe("AM");
    expect(initials("   ")).toBe("?");
  });

  it("matches a person's orders by receipt name, ignoring case and padding", () => {
    expect(isMine(order({ cashier: "  aline uwase " }), "Aline Uwase")).toBe(true);
    expect(isMine(order({ cashier: "Eric" }), "Aline Uwase")).toBe(false);
    expect(isMine(order({ cashier: "" }), "")).toBe(false);
  });
});

describe("profile orders", () => {
  const mine = [
    order({ id: "old", orderNo: 1, createdAt: 1_000 }),
    order({ id: "new", orderNo: 3, cashier: "aline uwase", createdAt: 3_000 }),
    order({ id: "mid", orderNo: 2, createdAt: 2_000 }),
  ];
  const others = order({ id: "other", cashier: "Eric", createdAt: 4_000 });

  it("returns only this person's orders, newest first", () => {
    expect(profileOrders([...mine, others], "Aline Uwase").map((o) => o.id)).toEqual(["new", "mid", "old"]);
  });

  it("summarises paid and open orders but leaves voids out", () => {
    const stats = profileStats([
      order({ id: "paid-1", status: "paid", total: 5000, lines: [{ productId: "a", name: "A", unitPrice: 2500, qty: 2, choices: [] }] }),
      order({ id: "paid-2", status: "paid", total: 3000, lines: [{ productId: "b", name: "B", unitPrice: 1500, qty: 2, choices: [] }] }),
      order({ id: "open", status: "open", total: 9000 }),
      order({ id: "void", status: "void", total: 4000, lines: [{ productId: "c", name: "C", unitPrice: 4000, qty: 1, choices: [] }] }),
    ]);
    expect(stats).toEqual({ sales: 8000, completed: 2, active: 1, items: 4 });
  });

  it("searches order number, receipt, items, type, table and status", () => {
    const list = [
      order({ id: "a", orderNo: 12, receiptNo: "ZZ99-000012", lines: [{ productId: "latte", name: "Latte", unitPrice: 2500, qty: 1, choices: [] }] }),
      order({ id: "b", orderNo: 13, type: "dine-in", table: "5", status: "open", lines: [{ productId: "cake", name: "Chocolate Cake", unitPrice: 4000, qty: 1, choices: [] }] }),
    ];
    expect(filterOrders(list, "#12").map((o) => o.id)).toEqual(["a"]);
    expect(filterOrders(list, "zz99").map((o) => o.id)).toEqual(["a"]);
    expect(filterOrders(list, "latte").map((o) => o.id)).toEqual(["a"]);
    expect(filterOrders(list, "table 5").map((o) => o.id)).toEqual(["b"]);
    expect(filterOrders(list, "dine-in").map((o) => o.id)).toEqual(["b"]);
    expect(filterOrders(list, "open").map((o) => o.id)).toEqual(["b"]);
    expect(filterOrders(list, "  ")).toHaveLength(2);
  });

  it("lists the items on an order", () => {
    expect(itemsSummary(order({ lines: [
      { productId: "a", name: "Cappuccino", unitPrice: 2500, qty: 2, choices: [] },
      { productId: "b", name: "Croissant", unitPrice: 1200, qty: 1, choices: [] },
    ] }))).toBe("2× Cappuccino, 1× Croissant");
  });
});

describe("compact sales figures", () => {
  it("keeps small amounts exact and shortens thousands and millions", () => {
    expect(compactMoney(850)).toBe("RWF 850");
    expect(compactMoney(12_300)).toBe("RWF 12.3K");
    expect(compactMoney(1_250_000)).toBe("RWF 1.25M");
    expect(compactMoney(1_200_000)).toBe("RWF 1.2M");
    expect(compactMoney(999_600)).toBe("RWF 1M");
    expect(compactMoney(-2500)).toBe("-RWF 2.5K");
  });
});

describe("kitchen figures", () => {
  it("counts today's tickets by stage and leaves out voids and older days", () => {
    const now = new Date(2026, 11, 27, 15).getTime();
    const at = new Date(2026, 11, 27, 9).getTime();
    expect(kitchenStats([
      order({ createdAt: at, prepStatus: "new" }),
      order({ createdAt: at, prepStatus: "preparing" }),
      order({ createdAt: at, prepStatus: "ready" }),
      order({ createdAt: at, prepStatus: "served" }),
      order({ createdAt: at, prepStatus: "new", status: "void" }),
      order({ createdAt: new Date(2026, 11, 26, 9).getTime(), prepStatus: "served" }),
    ], now)).toEqual({ waiting: 1, preparing: 1, ready: 1, served: 1 });
  });
});
