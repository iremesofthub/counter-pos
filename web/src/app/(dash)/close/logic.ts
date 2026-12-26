import { lineRecipe } from "@/lib/calc";
import type { CloseDrink, DayClose, Expense, Order, Product, StockItem, StockMovement, WastageTag } from "@/lib/types";
import { amountText, NO_CATEGORY, round } from "../stock/logic";
import { toCsv } from "../stock/reports/logic";

const DAY_MS = 86_400_000;

export type CloseInput = {
  id: string;
  now: number;
  by: string;
  orders: Order[];
  products: Product[];
  stock: StockItem[];
  movements: StockMovement[];
  closes: DayClose[];
  /** Counted quantity per stock item; an item left out was not counted. */
  counted: Record<string, number>;
  /** Broken, spilled or free drinks recorded while closing. */
  waste: Record<string, { qty: number; tag: WastageTag }>;
  float: number;
  cashCounted: number;
  expenses: Expense[];
};

export type NewMovement = { stockId: string; qty: number; reason: "wastage" | "correction"; tag?: WastageTag };

const lastClose = (closes: DayClose[]) => closes.reduce<DayClose | undefined>((a, b) => (!a || b.closedAt > a.closedAt ? b : a), undefined);

/** The day being closed: its figures, and the ledger rows that make stock match the count. */
export function buildClose(input: CloseInput): { close: DayClose; movements: NewMovement[] } {
  const { id, now, orders, products, stock, movements, closes } = input;
  const last = lastClose(closes);
  const first = !last;
  const since = last?.closedAt ?? new Date(now).setHours(0, 0, 0, 0);
  const inWindow = (at: number) => (first ? at >= since : at > since) && at <= now;

  // A sale is counted by exactly one close, even when another device uploads it late.
  const done = new Set(closes.flatMap((c) => c.data.orderIds));
  const firstSince = closes.length ? Math.min(...closes.map((c) => c.data.since)) : since;
  const from = first ? since : Math.max(firstSince, since - 2 * DAY_MS);
  const paid = orders.filter((o) => o.status === "paid" && !done.has(o.id) && o.createdAt >= from && o.createdAt <= now);

  const sales = new Map<string, number>();
  const kitchen = new Map<string, { sold: number; total: number }>();
  const payments = { cash: 0, momo: 0, card: 0 };
  const known = new Set(stock.map((s) => s.id));
  for (const order of paid) {
    payments[order.method] += order.total;
    const subtotal = order.lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
    const share = subtotal > 0 ? order.total / subtotal : 0;
    for (const line of order.lines) {
      const money = line.unitPrice * line.qty * share;
      const taken = (line.ingredients ?? lineRecipe(line, products)).find((i) => known.has(i.stockId));
      if (taken) sales.set(taken.stockId, (sales.get(taken.stockId) ?? 0) + money);
      else {
        const row = kitchen.get(line.name) ?? { sold: 0, total: 0 };
        kitchen.set(line.name, { sold: row.sold + line.qty, total: row.total + money });
      }
    }
  }

  const rows: NewMovement[] = [];
  const drinks: CloseDrink[] = stock.map((item) => {
    let onHand = 0, added = 0, sold = 0, waste = 0, adjust = 0;
    for (const m of movements) {
      if (m.stockId !== item.id || m.at > now) continue;
      onHand += m.qty;
      if (!inWindow(m.at)) continue;
      if (m.reason === "purchase" || m.reason === "opening") added += m.qty;
      else if (m.reason === "sale" || m.reason === "void") sold -= m.qty;
      else if (m.reason === "wastage") waste -= m.qty;
      // A count made on the Stock page is missing stock too; editing an item's quantity is not.
      else if (m.reason === "correction" && !m.ref.startsWith("close:") && m.ref !== "Stock edit") adjust += m.qty;
    }
    const lost = input.waste[item.id];
    if (lost && lost.qty > 0) {
      onHand -= lost.qty;
      waste += lost.qty;
      rows.push({ stockId: item.id, qty: -round(lost.qty), reason: "wastage", tag: lost.tag });
    }
    const expected = round(onHand);
    const counted = input.counted[item.id];
    if (counted !== undefined && round(counted - expected) !== 0) {
      rows.push({ stockId: item.id, qty: round(counted - expected), reason: "correction" });
    }
    const missing = first ? 0 : round((counted === undefined ? 0 : expected - counted) - adjust);
    // The row always adds up: opening + added - sold - waste = expected, and expected - missing = counted.
    const shownExpected = first ? counted ?? expected : counted === undefined ? expected : round(counted + missing);
    return {
      stockId: item.id, name: item.name, unit: item.unit, ...(item.category && { category: item.category }),
      ...(item.packSize && { packSize: item.packSize, packName: item.packName }),
      opening: round(shownExpected - added + sold + waste),
      added: round(added), sold: round(sold), waste: round(waste), expected: shownExpected,
      ...(counted !== undefined && { counted: round(counted) }),
      missing, sales: Math.round(sales.get(item.id) ?? 0),
      ...(item.cost ? { cost: item.cost } : {}),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  return {
    movements: rows,
    close: {
      id, closedAt: now,
      data: {
        since, by: input.by, first, drinks,
        kitchen: [...kitchen].map(([name, k]) => ({ name, sold: k.sold, total: Math.round(k.total) })).sort((a, b) => b.total - a.total),
        payments, float: input.float, cashCounted: input.cashCounted, expenses: input.expenses,
        orderIds: paid.map((o) => o.id),
      },
    },
  };
}

/** A late night close still belongs to the day that was traded. */
export const tradingTime = (closedAt: number) => closedAt - 4 * 3_600_000;

export type DrinkLine = CloseDrink & {
  /** Average money taken for one unit sold, after discounts. */
  price?: number;
  costOfSold?: number; wasteLoss?: number; missingLoss?: number; profit?: number;
};

export type Sheets = {
  drinks: DrinkLine[];
  kitchen: { name: string; sold: number; total: number }[];
  expenses: Expense[];
  payments: { cash: number; momo: number; card: number; total: number };
  cash: { float: number; expected: number; counted: number; difference: number };
  totals: {
    drinkSales: number; cost: number; wasteLoss: number; missingLoss: number; drinkProfit: number;
    /** Drink sales with no cost price, so they are in no profit figure. */
    uncosted: number;
    kitchen: number; expenses: number; result: number;
  };
};

/** The closes of one period added together, as the tables show them. */
export function sheets(closes: DayClose[]): Sheets {
  const ordered = [...closes].sort((a, b) => a.closedAt - b.closedAt);
  const drinks = new Map<string, DrinkLine>();
  const kitchen = new Map<string, { sold: number; total: number }>();
  const expenses: Expense[] = [];
  const payments = { cash: 0, momo: 0, card: 0, total: 0 };
  const cash = { float: 0, expected: 0, counted: 0, difference: 0 };

  for (const { data } of ordered) {
    for (const d of data.drinks) {
      const money = d.cost === undefined ? undefined : {
        costOfSold: d.sold * d.cost, wasteLoss: d.waste * d.cost, missingLoss: Math.max(0, d.missing) * d.cost,
      };
      const was = drinks.get(d.stockId);
      const sum = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? undefined : a + b);
      drinks.set(d.stockId, !was ? { ...d, ...money } : {
        ...d, opening: was.opening, added: round(was.added + d.added), sold: round(was.sold + d.sold),
        waste: round(was.waste + d.waste), missing: round(was.missing + d.missing), sales: was.sales + d.sales,
        costOfSold: sum(was.costOfSold, money?.costOfSold),
        wasteLoss: sum(was.wasteLoss, money?.wasteLoss),
        missingLoss: sum(was.missingLoss, money?.missingLoss),
      });
    }
    for (const k of data.kitchen) {
      const row = kitchen.get(k.name) ?? { sold: 0, total: 0 };
      kitchen.set(k.name, { sold: row.sold + k.sold, total: row.total + k.total });
    }
    expenses.push(...data.expenses);
    payments.cash += data.payments.cash;
    payments.momo += data.payments.momo;
    payments.card += data.payments.card;
    // Only what left the drawer in cash changes what should be in it.
    const spent = data.expenses.reduce((s, e) => s + (e.method ? 0 : e.amount), 0);
    const expected = data.float + data.payments.cash - spent;
    cash.float += data.float;
    cash.expected += expected;
    cash.counted += data.cashCounted;
    cash.difference += data.cashCounted - expected;
  }
  payments.total = payments.cash + payments.momo + payments.card;

  const lines = [...drinks.values()].map((d) => ({
    ...d,
    ...(d.sold > 0 && { price: d.sales / d.sold }),
    ...(d.costOfSold !== undefined && d.wasteLoss !== undefined && d.missingLoss !== undefined
      && { profit: d.sales - d.costOfSold - d.wasteLoss - d.missingLoss }),
  })).sort((a, b) => a.name.localeCompare(b.name));
  const costed = lines.filter((d) => d.profit !== undefined);
  const add = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((s, r) => s + value(r), 0);
  const totals = {
    drinkSales: add(costed, (d) => d.sales),
    cost: add(costed, (d) => d.costOfSold!),
    wasteLoss: add(costed, (d) => d.wasteLoss!),
    missingLoss: add(costed, (d) => d.missingLoss!),
    drinkProfit: add(costed, (d) => d.profit!),
    uncosted: add(lines, (d) => (d.profit === undefined ? d.sales : 0)),
    kitchen: add([...kitchen.values()], (k) => k.total),
    expenses: add(expenses, (e) => e.amount),
    result: 0,
  };
  totals.result = totals.drinkProfit + totals.kitchen - totals.expenses;
  return {
    drinks: lines,
    kitchen: [...kitchen].map(([name, k]) => ({ name, ...k })).sort((a, b) => b.total - a.total),
    expenses, payments, cash, totals,
  };
}

/** "3 Bottle + 10 pc", or a dash when there is nothing to show. */
export const stockText = (qty: number | undefined, d: CloseDrink) =>
  qty === undefined ? "—" : qty < 0 ? `-${amountText(-qty, d)}` : amountText(qty, d);

/** Rows under their category, categories in name order and the unfiled last. */
export function byCategory<T extends { category?: string; name: string }>(rows: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = row.category ?? NO_CATEGORY;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].sort(([a], [b]) => Number(a === NO_CATEGORY) - Number(b === NO_CATEGORY) || a.localeCompare(b));
}

export const PAID_BY = { cash: "Cash", momo: "Mobile money", card: "Card" } as const;

/** Every sheet in one file that Excel opens. */
export function sheetsCsv(s: Sheets): string {
  const money = (n: number | undefined) => (n === undefined ? "Cost not set" : Math.round(n));
  const t = s.totals;
  return [
    toCsv(["Category", "Item", "Opening", "Added", "Sold", "Waste", "Expected", "Counted", "Missing"],
      byCategory(s.drinks).flatMap(([category, rows]) => rows.map((d) => [category, d.name, d.opening, d.added, d.sold, d.waste, d.expected, d.counted ?? "Not counted", d.missing]))),
    toCsv(["Category", "Item", "Sold", "Average price", "Cost each", "Sales", "Cost", "Waste loss", "Missing loss", "Profit"], [
      ...byCategory(s.drinks).flatMap(([category, rows]) => rows.map((d) => [category, d.name, d.sold, d.price === undefined ? "" : Math.round(d.price), d.cost === undefined ? "Cost not set" : d.cost, d.sales, money(d.costOfSold), money(d.wasteLoss), money(d.missingLoss), money(d.profit)])),
      ["Total with a cost", "", "", "", "", t.drinkSales, money(t.cost), money(t.wasteLoss), money(t.missingLoss), money(t.drinkProfit)],
    ]),
    toCsv(["Kitchen, coffee and fresh juice", "Sold", "Earned"], [...s.kitchen.map((k) => [k.name, k.sold, k.total]), ["Total", "", t.kitchen]]),
    toCsv(["Expense", "Paid by", "Amount"], [...s.expenses.map((e) => [e.note, PAID_BY[e.method ?? "cash"], e.amount]), ["Total", "", t.expenses]]),
    toCsv(["Cash", "Mobile money", "Card", "Total sales"], [[s.payments.cash, s.payments.momo, s.payments.card, s.payments.total]]),
    toCsv(["Conclusion", "RWF"], [
      ["Stock profit", Math.round(t.drinkProfit)], ["Earned without stock", t.kitchen], ["Expenses", -t.expenses],
      ["Result", Math.round(t.result)], ["Sales with no cost price (not in result)", t.uncosted],
      ["Cash over (+) or short (-)", s.cash.difference],
    ]),
  ].join("\r\n\r\n");
}
