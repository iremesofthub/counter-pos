import type { Product, StockItem, StockMovement } from "@/lib/types";

/** One line of a submitted sheet, kept as it was on the day. */
export type SheetRow = {
  stockId: string;
  name: string;
  opening: number;
  stockIn: number;
  total: number;
  stockOut: number;
  closing: number;
  price: number;
  value: number;
  /** What the till and the stock list said should be left. */
  expected: number;
  remarks: string;
};

export type CloseSheet = {
  id: string;
  at: number;
  data: { date: string; by: string; rows: SheetRow[] };
  /** Set once the server has it. */
  sent?: boolean;
};

/** A row before the cashier has counted it. */
export type OpenRow = Pick<SheetRow, "stockId" | "name" | "opening" | "stockIn" | "total" | "price" | "expected">;

const round = (n: number) => Math.round(n * 1000) / 1000;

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

/**
 * The stock products to count. Each sheet opens where the last one of an earlier day was counted;
 * before the first sheet it opens with what the stock list held at midnight. A second sheet on the
 * same day replaces the first, so it starts from the same place.
 */
export function openRows(stock: StockItem[], products: Product[], movements: StockMovement[], sheets: CloseSheet[], now: number): OpenRow[] {
  const today = dateKey(now);
  const last = sheets.filter((s) => s.data.date < today).sort((a, b) => b.at - a.at)[0];
  const midnight = new Date(now).setHours(0, 0, 0, 0);

  return stock.flatMap((item) => {
    const price = unitPrice(item.id, products);
    if (price === undefined) return [];
    const counted = last?.data.rows.find((r) => r.stockId === item.id);
    const mine = movements.filter((m) => m.stockId === item.id);
    const since = last?.at ?? midnight;
    const after = mine.filter((m) => (last ? m.at > since : m.at >= since));
    const sum = (rows: StockMovement[]) => rows.reduce((s, m) => s + m.qty, 0);
    const opening = round(counted ? counted.closing : sum(mine.filter((m) => (last ? m.at <= since : m.at < since))));
    const stockIn = round(sum(after.filter((m) => m.reason === "purchase" || m.reason === "opening")));
    // Sales, cancelled sales and recorded losses. Stock-page corrections would count the same shortage twice.
    const gone = -sum(after.filter((m) => m.reason === "sale" || m.reason === "void" || m.reason === "wastage"));
    const total = round(opening + stockIn);
    return [{ stockId: item.id, name: item.name, opening, stockIn, total, price, expected: round(total - gone) }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function countRow(row: OpenRow, closing: number, remarks = ""): SheetRow {
  return { ...row, closing, stockOut: round(row.total - closing), value: Math.round(closing * row.price), remarks: remarks.trim() };
}

export const totalValue = (rows: SheetRow[]) => rows.reduce((s, r) => s + r.value, 0);

/** "2 missing" or "1 more than expected"; empty when the count agrees with the system. */
export function difference(row: Pick<SheetRow, "closing" | "expected">): string {
  const d = round(row.closing - row.expected);
  return d === 0 ? "" : d < 0 ? `${-d} missing` : `${d} more than expected`;
}
