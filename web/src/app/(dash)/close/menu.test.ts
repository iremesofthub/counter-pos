import { describe, expect, it } from "vitest";
import { snapshotLines, stockUsage } from "@/lib/calc";
import type { Draft } from "@/lib/drafts";
import type { CartLine, Order, PaymentMethod, Product, StockItem, StockMovement } from "@/lib/types";
import { buildRow, dayMoney, menuSheet, openRows } from "./logic";

const DAY = "2026-12-02";
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();

const product = (id: string, price: number, recipe: Product["recipe"] = [], more: Partial<Product> = {}): Product =>
  ({ id, name: id, category: "Bar", price, options: [], recipe, available: true, prepared: false, ...more });

const sizes = (small: Product["recipe"] | undefined, large: Product["recipe"] | undefined): Product["options"] => [{
  name: "Size", required: true, pricing: "full", choices: [
    { name: "Small", price: 0, amount: 2000, ...(small && { recipe: small }) },
    { name: "Large", price: 1000, amount: 3000, ...(large && { recipe: large }) },
  ],
}];

const stock: StockItem[] = ["beer", "beans", "milk", "wine"].map((id) => ({ id, name: id, unit: "pc", reorderLevel: 0 }));
const products: Product[] = [
  product("Beer", 1500, [{ stockId: "beer", qty: 1 }]),
  product("Chapati", 500),
  product("Latte", 2500, [{ stockId: "beans", qty: 18 }, { stockId: "milk", qty: 200 }]),
  product("Juice", 2000, [], { options: sizes(undefined, undefined) }),
  // Sold by the glass or the bottle: only the sizes say what comes off the shelf.
  product("Wine", 2000, [], { options: sizes([{ stockId: "wine", qty: 0.2 }], [{ stockId: "wine", qty: 1 }]) }),
];

const line = (name: string, qty = 1, more: Partial<CartLine> = {}): CartLine =>
  ({ productId: name, name, qty, unitPrice: products.find((p) => p.id === name)?.price ?? 0, choices: [], ...more });
const sized = (name: string, size: "Small" | "Large", qty = 1): CartLine => {
  const amount = size === "Small" ? 2000 : 3000;
  return line(name, qty, { unitPrice: amount, choices: [size], selected: [{ group: "Size", name: size, amount }] });
};

const net = (lines: CartLine[]) => lines.reduce((s, l) => s + l.qty * (l.unitPrice - (l.discount ?? 0)), 0);
let n = 0;
/** A sale as the till saves it: the lines carry their recipe snapshot, the total is after discounts. */
const sale = (lines: CartLine[], more: Partial<Order> = {}): Order => ({
  id: `o${++n}`, receiptNo: `TEST-${n}`, orderNo: n, type: "counter", lines: snapshotLines(lines, products, stock),
  total: net(lines), method: "cash" as PaymentMethod, tendered: net(lines), cashier: "TEST", status: "paid",
  prepStatus: "served", createdAt: at(2, 9), printCount: 0, ...more,
});
const loan = (lines: CartLine[], more: Partial<Draft> = {}): Draft =>
  ({ id: `d${++n}`, at: at(2, 10), lines, type: "counter", table: "", note: "", discount: 0, loan: true, ...more });

const menu = (orders: Order[], drafts: Draft[] = []) => menuSheet(orders, drafts, products, DAY);
const money = (orders: Order[], drafts: Draft[] = []) => dayMoney(orders, drafts, products, DAY);
const nothing = { cash: 0, momo: 0, card: 0, loan: 0 };

describe("menu sheet: which day and which sales", () => {
  it("is empty on a day with no sales", () => {
    expect(menu([])).toEqual({ rows: [], money: nothing });
  });

  it("leaves out voided and unpaid orders, and other days", () => {
    const orders = [
      sale([line("Chapati")], { status: "void" }),
      sale([line("Chapati")], { status: "open" }),
      sale([line("Chapati")], { createdAt: at(1, 23) }),
      sale([line("Chapati")], { createdAt: at(3, 0) }),
    ];
    expect(menu(orders)).toEqual({ rows: [], money: nothing });
    expect(money(orders)).toEqual(nothing);
  });

  it("takes the whole day, from midnight to midnight", () => {
    const orders = [sale([line("Chapati")], { createdAt: at(2, 0) }), sale([line("Chapati")], { createdAt: new Date(2026, 11, 2, 23, 59, 59).getTime() })];
    expect(menu(orders).rows).toMatchObject([{ qty: 2, amount: 1000 }]);
  });

  it("ignores a draft that is not a loan, and a loan of another day", () => {
    const drafts = [loan([line("Chapati")], { loan: false }), loan([line("Chapati")], { at: at(1) })];
    expect(menu([], drafts)).toEqual({ rows: [], money: nothing });
  });
});

describe("menu sheet: stock and menu in one sale", () => {
  it("lists only what the counted stock does not cover, and the two halves add up to the till", () => {
    const orders = [
      sale([line("Beer", 2), line("Chapati", 4), line("Latte")]),
      sale([line("Beer"), line("Latte", 2)], { method: "momo" }),
      sale([line("Chapati")], { method: "card" }),
    ];
    const day = menu(orders);
    expect(day.rows.map((r) => [r.name, r.qty, r.amount])).toEqual([["Chapati", 5, 2500], ["Latte", 3, 7500]]);
    expect(day.money).toEqual({ cash: 4500, momo: 5000, card: 500, loan: 0 });
    expect(money(orders)).toEqual({ cash: 3000, momo: 1500, card: 0, loan: 0 });
  });

  it("shares a discount on a whole sale between the halves, by value", () => {
    // 1,000 off 4,000: the beer half is 1,500, the menu half 2,500.
    const order = sale([line("Beer"), line("Latte")], { total: 3000 });
    expect(money([order]).cash).toBe(1125);
    expect(menu([order]).money.cash).toBe(1875);
    // The rows keep the price before the whole-sale discount.
    expect(menu([order]).rows).toMatchObject([{ price: 2500, amount: 2500 }]);
  });

  it("copes with a sale that was given away", () => {
    const order = sale([line("Chapati", 2, { discount: 500 })]);
    expect(menu([order])).toEqual({ rows: [{ productId: "Chapati", name: "Chapati", qty: 2, price: 0, amount: 0, remarks: "" }], money: nothing });
  });
});

describe("menu sheet: discounts and sizes", () => {
  it("counts a line discount once and keeps the cheaper price on its own row", () => {
    const orders = [sale([line("Chapati", 3, { discount: 100 })]), sale([line("Chapati", 2)])];
    expect(menu(orders).rows.map((r) => [r.price, r.qty, r.amount])).toEqual([[400, 3, 1200], [500, 2, 1000]]);
    expect(menu(orders).money.cash).toBe(2200);
  });

  it("keeps large and small apart, small first, and adds the same size together", () => {
    const orders = [sale([sized("Juice", "Large"), sized("Juice", "Small", 2)]), sale([sized("Juice", "Large")], { method: "momo" })];
    expect(menu(orders).rows.map((r) => [r.price, r.qty, r.amount])).toEqual([[2000, 2, 4000], [3000, 2, 6000]]);
    expect(menu(orders).money).toEqual({ cash: 7000, momo: 3000, card: 0, loan: 0 });
  });

  // BUG: both rows are called "Juice"; nothing says which is the large one.
  it.fails("says on each row which size it is", () => {
    const rows = menu([sale([sized("Juice", "Small"), sized("Juice", "Large")])]).rows;
    expect(rows.map((r) => r.name)).toEqual([expect.stringMatching(/Small/), expect.stringMatching(/Large/)]);
  });
});

describe("menu sheet: loans", () => {
  it("adds lent dishes to sold ones, and keeps what is owed apart from the takings", () => {
    const day = menu([sale([line("Chapati", 2)])], [loan([line("Chapati", 3)])]);
    expect(day.rows).toEqual([{ productId: "Chapati", name: "Chapati", qty: 5, price: 500, amount: 2500, loan: 3, owed: 1500, remarks: "Loan" }]);
    expect(day.money).toEqual({ cash: 1000, momo: 0, card: 0, loan: 1500 });
  });

  it("splits a lent sale of stock and menu, with line discounts taken off", () => {
    const lines = [line("Beer", 2), line("Latte", 2, { discount: 500 })];
    // The till stores the lines' discounts on the draft as well; they must not come off twice.
    const drafts = [loan(lines, { discount: 1000 })];
    expect(menu([], drafts).rows).toMatchObject([{ name: "Latte", qty: 2, amount: 4000, owed: 4000 }]);
    expect(menu([], drafts).money.loan).toBe(4000);
    expect(money([], drafts).loan).toBe(3000);
  });

  it("moves a loan paid the same day from owed to received, counting the dish once", () => {
    // Charging removes the draft and saves a sale.
    const day = menu([sale([line("Chapati", 3)], { method: "momo" })]);
    expect(day.rows).toMatchObject([{ qty: 3, amount: 1500 }]);
    expect(day.money).toEqual({ cash: 0, momo: 1500, card: 0, loan: 0 });
  });
});

describe("menu sheet: sizes that each take their own stock", () => {
  const glass = sized("Wine", "Small");
  const bottleStock = () => openRows(stock, [...products, product("Wine bottle", 30000, [{ stockId: "wine", qty: 1 }])], sold(), [], at(2, 20))
    .map((r) => buildRow(r));
  const sold = (): StockMovement[] => [...stockUsage([glass], products)]
    .map(([stockId, qty]) => ({ id: "m", stockId, qty: -qty, reason: "sale", ref: "o", at: at(2, 9), location: "shop" }));

  it("takes the glass off the counted stock when it is sold", () => {
    expect(bottleStock().find((r) => r.stockId === "wine")).toMatchObject({ stockOut: 0.2 });
  });

  // BUG: the sale's snapshot is the product's own (empty) recipe, not the size's, so the glass is
  // listed under the menu although the stock table counts it too.
  it.fails("does not list a paid glass under the menu as well", () => {
    expect(menu([sale([glass])]).rows).toEqual([]);
  });

  it.fails("puts a paid glass in the money from stock", () => {
    expect(money([sale([glass])]).cash).toBe(2000);
  });

  it("treats a lent glass as stock (so paid and lent disagree until the bug above is fixed)", () => {
    expect(menu([], [loan([glass])]).rows).toEqual([]);
    expect(money([], [loan([glass])]).loan).toBe(2000);
  });
});
