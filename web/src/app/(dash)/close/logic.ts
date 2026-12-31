import { lineRecipe } from "@/lib/calc";
import type { Draft } from "@/lib/drafts";
import type { Order, Product, StockItem, StockMovement } from "@/lib/types";

/**
 * The one figure a person can write over; left out, it follows the system. Opening stock, stock out
 * and unit price are always the system's.
 */
export type Typed = { stockIn?: number };

/** What is written on one line of the sheet. */
export type Entry = Typed & { closing?: number; remarks?: string };

/** One line of a saved sheet, kept as it was on the day. */
export type SheetRow = {
  stockId: string;
  name: string;
  opening: number;
  stockIn: number;
  total: number;
  /** What was sold and paid for, unless someone wrote another figure. */
  stockOut: number;
  /** Null until it has been counted. */
  closing: number | null;
  price: number;
  value: number;
  /** What should be left: total, less stock out and recorded losses. */
  expected: number;
  remarks: string;
  /** How much of the stock out left on loan that day and is still unpaid, and what is owed for it. */
  loan?: number;
  owed?: number;
  /** Recorded losses, which are not part of stock out. */
  lost?: number;
  typed?: Typed;
  /** Which figures were written over, and what the system had. */
  changed?: string;
};

export type CloseSheet = {
  id: string;
  at: number;
  data: { date: string; by: string; rows: SheetRow[]; money?: DayMoney; menu?: MenuSheet };
  /** Set once the server has it. */
  sent?: boolean;
};

/** A line as the system sees it, before anyone writes on it. */
export type OpenRow = Pick<SheetRow, "stockId" | "name" | "opening" | "stockIn" | "stockOut" | "price" | "loan" | "owed"> & { lost: number };

/** One dish or drink of the menu that was sold or lent that day. */
export type MenuRow = {
  productId: string;
  name: string;
  /** All that left that day, paid and lent. */
  qty: number;
  /** One unit, after the line's own discount. */
  price: number;
  /** What all of them come to, paid and lent, before any discount on a whole sale. */
  amount: number;
  /** How many of them are on loan, and what is owed for those. */
  loan?: number;
  owed?: number;
  remarks: string;
};

/** The menu's half of a day: what was sold and the money for it, apart from the counted stock. */
export type MenuSheet = { rows: MenuRow[]; money: DayMoney };

/** The day's takings: what came in by each way of paying, and what left on loan and is still owed. */
export type DayMoney = { cash: number; momo: number; card: number; loan: number };

// Adding 0 turns a -0 into 0.
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;

/** The day on this device's clock, as YYYY-MM-DD. */
export function dateKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const longDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};

/** The selling price of one unit of a stock item, or undefined when the menu does not sell it on its own. */
function unitPrice(stockId: string, products: Product[]): number | undefined {
  let best: { price: number; qty: number } | undefined;
  for (const p of products) {
    if (p.review === "pending" || p.review === "rejected" || p.recipe.length !== 1) continue;
    const [{ stockId: used, qty }] = p.recipe;
    if (used !== stockId || qty <= 0) continue;
    // A bottle sold as 25 shots is priced by the shot: the smallest serving wins.
    if (!best || qty < best.qty) best = { price: p.price, qty };
  }
  return best && best.price / best.qty;
}

/** Every save adds a version; a day is its latest one. Newest day first. */
export function latestPerDay(sheets: CloseSheet[]): CloseSheet[] {
  const days = new Map<string, CloseSheet>();
  for (const s of sheets) if (s.at > (days.get(s.data.date)?.at ?? -Infinity)) days.set(s.data.date, s);
  return [...days.values()].sort((a, b) => b.data.date.localeCompare(a.data.date));
}

/**
 * The stock products to count. Each opens with its last closing count of an earlier day; before the
 * first count it opens with what the stock list held at midnight.
 */
export function openRows(stock: StockItem[], products: Product[], movements: StockMovement[], sheets: CloseSheet[], now: number, drafts: Draft[] = []): OpenRow[] {
  const today = dateKey(now);
  const earlier = latestPerDay(sheets.filter((s) => s.data.date < today));
  const midnight = new Date(now).setHours(0, 0, 0, 0);

  const loans = new Map<string, { loan: number; owed: number }>();
  for (const line of loansOf(drafts, today).flatMap((d) => d.lines)) {
    const recipe = lineRecipe(line, products);
    // A dish made of several items has no one row to owe on; its money is in the day's total.
    if (recipe.length !== 1) continue;
    const before = loans.get(recipe[0].stockId) ?? { loan: 0, owed: 0 };
    loans.set(recipe[0].stockId, { loan: round(before.loan + recipe[0].qty * line.qty), owed: before.owed + lineTotal(line) });
  }

  return stock.flatMap((item) => {
    const price = unitPrice(item.id, products);
    if (price === undefined) return [];
    let last: { at: number; closing: number } | undefined;
    for (const sheet of earlier) {
      const closing = sheet.data.rows.find((r) => r.stockId === item.id)?.closing;
      if (closing != null) {
        last = { at: sheet.at, closing };
        break;
      }
    }
    const mine = movements.filter((m) => m.stockId === item.id);
    const since = last?.at ?? midnight;
    const after = mine.filter((m) => (last ? m.at > since : m.at >= since));
    const sum = (rows: StockMovement[]) => rows.reduce((s, m) => s + m.qty, 0);
    const opening = round(last ? last.closing : sum(mine.filter((m) => m.at < since)));
    const stockIn = round(sum(after.filter((m) => m.reason === "purchase" || m.reason === "opening")));
    // Stock-page corrections are left out: they would count the same shortage twice.
    const stockOut = round(-sum(after.filter((m) => m.reason === "sale" || m.reason === "void")));
    const lost = round(-sum(after.filter((m) => m.reason === "wastage")));
    return [{ stockId: item.id, name: item.name, opening, stockIn, stockOut, lost, price, ...loans.get(item.id) }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** The line as it reads with what has been written on it. */
export function buildRow(auto: OpenRow, entry: Entry = {}): SheetRow {
  // A line with a loan says so until someone writes their own remark.
  const { closing, remarks = auto.owed ? "Loan" : "" } = entry;
  const typed: Typed = entry.stockIn === undefined || entry.stockIn === auto.stockIn ? {} : { stockIn: entry.stockIn };
  const { opening, stockOut, price } = auto;
  const stockIn = typed.stockIn ?? auto.stockIn;
  const total = round(opening + stockIn);
  return {
    stockId: auto.stockId, name: auto.name, opening, stockIn, total, stockOut, price,
    closing: closing ?? null,
    value: closing === undefined ? 0 : Math.round(closing * price),
    expected: round(total - stockOut - auto.lost),
    remarks: remarks.trim(),
    lost: auto.lost,
    ...(auto.owed && { loan: auto.loan, owed: auto.owed }),
    typed,
    changed: typed.stockIn === undefined ? "" : `Changed: stock in (system: ${auto.stockIn})`,
  };
}

/** What was written on a saved line, to carry on editing it. */
export const entryOf = (row: SheetRow): Entry => ({ ...row.typed, closing: row.closing ?? undefined, remarks: row.remarks || undefined });

export const totalValue = (rows: SheetRow[]) => rows.reduce((s, r) => s + r.value, 0);

/** "2 missing" or "1 more than expected"; empty when the count agrees with the system. */
export function difference(row: Pick<SheetRow, "closing" | "expected">): string {
  if (row.closing === null) return "";
  const d = round(row.closing - row.expected);
  return d === 0 ? "" : d < 0 ? `${-d} missing` : `${d} more than expected`;
}

/** Nothing to count: none at the start of the day, none came in and none went out. */
export const idle = (r: SheetRow) => !r.opening && !r.stockIn && !r.stockOut && !r.lost && !r.closing && r.typed?.stockIn === undefined;

/** Had some that day and ran out of it, going by the count, or by what should be left before there is one. */
export const soldOut = (r: SheetRow) => !idle(r) && (r.closing ?? r.expected) <= 0;

/** The report's two parts: the lines to print, and the names of what had none at all. */
export const reportParts = (rows: SheetRow[]) => ({ lines: rows.filter((r) => !idle(r)), out: rows.filter(idle).map((r) => r.name) });

/** The remarks of a report line, saying when it sold out. */
export const reportRemarks = (r: SheetRow) => [soldOut(r) && !/sold out/i.test(r.remarks) && "Sold out", r.remarks].filter(Boolean).join(". ");

const lineTotal = (l: Pick<Draft["lines"][number], "qty" | "unitPrice" | "discount">) => l.qty * (l.unitPrice - (l.discount ?? 0));
const loansOf = (drafts: Draft[], date: string) => drafts.filter((d) => d.loan && dateKey(d.at) === date);

// The same rule as a row's loan: what the sale took, or else the product's recipe, is one stock item.
const fromStock = (l: Order["lines"][number], products: Product[]) => (l.ingredients?.length ? l.ingredients : lineRecipe(l, products)).length === 1;

/** The day's money for one half of the sales: the lines `mine` accepts. */
function moneyOf(orders: Order[], drafts: Draft[], date: string, mine: (l: Order["lines"][number]) => boolean): DayMoney {
  const money: DayMoney = { cash: 0, momo: 0, card: 0, loan: 0 };
  const sum = (lines: Order["lines"]) => lines.reduce((s, l) => s + lineTotal(l), 0);
  for (const o of orders) {
    if (o.status !== "paid" || dateKey(o.createdAt) !== date) continue;
    const all = sum(o.lines);
    // A discount on the whole sale is shared between its stock and menu lines.
    if (all) money[o.method] += Math.round((o.total * sum(o.lines.filter(mine))) / all);
  }
  money.loan = sum(loansOf(drafts, date).flatMap((d) => d.lines).filter(mine));
  return money;
}

/** The day's money for counted stock only. Menu dishes, which take no single stock item, are left out. */
export const dayMoney = (orders: Order[], drafts: Draft[], products: Product[], date: string): DayMoney =>
  moneyOf(orders, drafts, date, (l) => fromStock(l, products));

/** Everything the counted stock does not cover: what was sold, dish by dish, and its money. */
export function menuSheet(orders: Order[], drafts: Draft[], products: Product[], date: string): MenuSheet {
  const menu = (l: Order["lines"][number]) => !fromStock(l, products);
  const rows = new Map<string, { dish: string; row: MenuRow }>();
  const add = (line: Order["lines"][number], lent: boolean) => {
    const price = line.unitPrice - (line.discount ?? 0);
    // A size or other choice, and another price (a discount), each make their own row.
    const name = line.choices?.length ? `${line.name} (${line.choices.join(", ")})` : line.name;
    const key = `${line.productId}|${name}|${price}`;
    const row = rows.get(key)?.row ?? { productId: line.productId, name, qty: 0, price, amount: 0, remarks: "" };
    row.qty += line.qty;
    row.amount += lineTotal(line);
    if (lent) {
      row.loan = (row.loan ?? 0) + line.qty;
      row.owed = (row.owed ?? 0) + lineTotal(line);
      row.remarks = "Loan";
    }
    rows.set(key, { dish: line.name, row });
  };
  for (const o of orders) if (o.status === "paid" && dateKey(o.createdAt) === date) o.lines.filter(menu).forEach((l) => add(l, false));
  loansOf(drafts, date).flatMap((d) => d.lines).filter(menu).forEach((l) => add(l, true));
  return { rows: [...rows.values()].sort((a, b) => a.dish.localeCompare(b.dish) || a.row.price - b.row.price).map((r) => r.row), money: moneyOf(orders, drafts, date, menu) };
}

export const totalOwed = (rows: SheetRow[]) => rows.reduce((s, r) => s + (r.owed ?? 0), 0);

/** The money lines of a report, in the order they are read. */
export const moneyLines = (m: DayMoney): [label: string, amount: number][] => [
  ["Cash received", m.cash],
  ["MoMo received", m.momo],
  ["Card received", m.card],
  ["On loan, not paid", -m.loan],
  ["Total sold", m.cash + m.momo + m.card + m.loan],
];
