import type { Product, StockItem, StockMovement } from "@/lib/types";

/** The figures a person can write over. One left out follows the system. */
export type Typed = Partial<Record<"opening" | "stockIn" | "stockOut" | "price", number>>;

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
  /** Recorded losses, which are not part of stock out. */
  lost?: number;
  typed?: Typed;
  /** Which figures were written over, and what the system had. */
  changed?: string;
};

export type CloseSheet = {
  id: string;
  at: number;
  data: { date: string; by: string; rows: SheetRow[] };
  /** Set once the server has it. */
  sent?: boolean;
};

/** A line as the system sees it, before anyone writes on it. */
export type OpenRow = Pick<SheetRow, "stockId" | "name" | "opening" | "stockIn" | "stockOut" | "price"> & { lost: number };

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
export function openRows(stock: StockItem[], products: Product[], movements: StockMovement[], sheets: CloseSheet[], now: number): OpenRow[] {
  const today = dateKey(now);
  const earlier = latestPerDay(sheets.filter((s) => s.data.date < today));
  const midnight = new Date(now).setHours(0, 0, 0, 0);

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
    return [{ stockId: item.id, name: item.name, opening, stockIn, stockOut, lost, price }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

const LABELS = { opening: "opening", stockIn: "stock in", stockOut: "stock out", price: "price" } as const;

/** The line as it reads with what has been written on it. */
export function buildRow(auto: OpenRow, entry: Entry = {}): SheetRow {
  const { closing, remarks = "", ...written } = entry;
  const typed: Typed = {};
  const changes: string[] = [];
  for (const key of Object.keys(LABELS) as (keyof Typed)[]) {
    const value = written[key];
    if (value === undefined || value === auto[key]) continue;
    typed[key] = value;
    changes.push(`${LABELS[key]} (system: ${auto[key]})`);
  }
  const { opening, stockIn, stockOut, price } = { ...auto, ...typed };
  const total = round(opening + stockIn);
  return {
    stockId: auto.stockId, name: auto.name, opening, stockIn, total, stockOut, price,
    closing: closing ?? null,
    value: closing === undefined ? 0 : Math.round(closing * price),
    expected: round(total - stockOut - auto.lost),
    remarks: remarks.trim(),
    lost: auto.lost,
    typed,
    changed: changes.length ? `Changed: ${changes.join(", ")}` : "",
  };
}

/** What was written on a saved line, to carry on editing it. */
export const entryOf = (row: SheetRow): Entry => ({ ...row.typed, closing: row.closing ?? undefined, remarks: row.remarks });

export const totalValue = (rows: SheetRow[]) => rows.reduce((s, r) => s + r.value, 0);

/** "2 missing" or "1 more than expected"; empty when the count agrees with the system. */
export function difference(row: Pick<SheetRow, "closing" | "expected">): string {
  if (row.closing === null) return "";
  const d = round(row.closing - row.expected);
  return d === 0 ? "" : d < 0 ? `${-d} missing` : `${d} more than expected`;
}
