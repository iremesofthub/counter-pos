import type { Order, Product, StockItem, StockMovement } from "@/lib/types";

// All periods are [from, to) on the device's own calendar, like the existing /reports page.
const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of a timestamp, device-local. */
export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** YYYY-MM of a timestamp, device-local. */
export function monthKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Local midnight of the Monday of the week `at` falls in. */
export function weekStart(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

const parseDay = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export type PeriodKind = "day" | "week" | "month";
export type Period = { kind: PeriodKind; from: number; to: number };

/** `value` is YYYY-MM-DD for a day (for a week: any day inside it) or YYYY-MM for a month. */
export function rangeFor(kind: PeriodKind, value: string): Period {
  if (kind === "month") {
    const [y, m] = value.split("-").map(Number);
    return { kind, from: new Date(y, m - 1, 1).getTime(), to: new Date(y, m, 1).getTime() };
  }
  const from = kind === "week" ? weekStart(parseDay(value).getTime()) : parseDay(value).setHours(0, 0, 0, 0);
  const end = new Date(from);
  end.setDate(end.getDate() + (kind === "week" ? 7 : 1));
  return { kind, from, to: end.getTime() };
}

/** The period just before `period`, for comparing. */
export function previous(period: Period): Period {
  const span = period.to - period.from;
  return { kind: period.kind, from: period.from - span, to: period.from };
}

export type MovementTotals = { in: number; out: number; waste: number; adjust: number };
export type MovementRow = MovementTotals & { stockId: string };

/** Purchases in, sale consumption out, wastage lost, corrections and voids netted. Opening rows are setup, not movement. */
export function movementSummary(movements: StockMovement[], period: Period): { rows: MovementRow[]; totals: MovementTotals } {
  const byId = new Map<string, MovementTotals>();
  const totals: MovementTotals = { in: 0, out: 0, waste: 0, adjust: 0 };
  for (const m of movements) {
    if (m.at < period.from || m.at >= period.to || m.reason === "opening") continue;
    const row = byId.get(m.stockId) ?? { in: 0, out: 0, waste: 0, adjust: 0 };
    if (m.reason === "purchase") { row.in += m.qty; totals.in += m.qty; }
    else if (m.reason === "sale") { row.out += -m.qty; totals.out += -m.qty; }
    else if (m.reason === "wastage") { row.waste += -m.qty; totals.waste += -m.qty; }
    else { row.adjust += m.qty; totals.adjust += m.qty; }
    byId.set(m.stockId, row);
  }
  return { rows: [...byId].map(([stockId, t]) => ({ stockId, ...t })), totals };
}

export type SpendRow = { qty: number; value: number };

/** What purchases cost, at the movement's own cost when it has one, else the item's current cost. */
export function spend(movements: StockMovement[], period: Period, items: StockItem[]): { perItem: Map<string, SpendRow>; total: number } {
  const costOf = new Map(items.map((i) => [i.id, i.cost]));
  const perItem = new Map<string, SpendRow>();
  let total = 0;
  for (const m of movements) {
    if (m.reason !== "purchase" || m.at < period.from || m.at >= period.to) continue;
    const value = m.qty * (m.cost ?? costOf.get(m.stockId) ?? 0);
    const row = perItem.get(m.stockId) ?? { qty: 0, value: 0 };
    row.qty += m.qty;
    row.value += value;
    perItem.set(m.stockId, row);
    total += value;
  }
  return { perItem, total };
}

export type ProfitRow = { name: string; sold: number; revenue: number; ingredientCost: number; profit: number; margin: number };

/**
 * Revenue from paid orders, COGS from the sale rows of the ledger (voids net out through their own
 * rows), and a per-product table priced at each ingredient's current cost. Per-product revenue is
 * list price × quantity, so it sits above the discounted headline when discounts were given.
 */
export function profitReport(orders: Order[], products: Product[], items: StockItem[], movements: StockMovement[], period: Period): {
  revenue: number; cogs: number; grossProfit: number; margin: number; missingCosts: boolean; perProduct: ProfitRow[];
} {
  const inPeriod = (at: number) => at >= period.from && at < period.to;
  const costOf = new Map(items.map((i) => [i.id, i.cost]));
  const paid = orders.filter((o) => o.status === "paid" && inPeriod(o.createdAt));
  const revenue = paid.reduce((sum, o) => sum + o.total, 0);

  let cogs = 0;
  let missingCosts = false;
  for (const m of movements) {
    if ((m.reason !== "sale" && m.reason !== "void") || !inPeriod(m.at)) continue;
    const unit = m.cost ?? costOf.get(m.stockId);
    if (unit === undefined) { missingCosts = true; continue; }
    cogs += -m.qty * unit;
  }

  const byId = new Map(products.map((p) => [p.id, p]));
  const agg = new Map<string, { sold: number; revenue: number; cost: number }>();
  for (const o of paid) {
    for (const line of o.lines) {
      const row = agg.get(line.productId) ?? { sold: 0, revenue: 0, cost: 0 };
      row.sold += line.qty;
      row.revenue += line.unitPrice * line.qty;
      const product = byId.get(line.productId);
      for (const ing of product?.recipe ?? []) {
        const unit = costOf.get(ing.stockId);
        if (unit === undefined) missingCosts = true;
        row.cost += ing.qty * (unit ?? 0) * line.qty;
      }
      agg.set(line.productId, row);
    }
  }
  const perProduct = [...agg].map(([productId, row]) => {
    const profit = row.revenue - row.cost;
    return {
      name: byId.get(productId)?.name ?? productId, sold: row.sold, revenue: row.revenue,
      ingredientCost: row.cost, profit, margin: row.revenue > 0 ? (profit / row.revenue) * 100 : 0,
    };
  }).sort((a, b) => b.profit - a.profit);

  const grossProfit = revenue - cogs;
  return { revenue, cogs, grossProfit, margin: revenue > 0 ? (grossProfit / revenue) * 100 : 0, missingCosts, perProduct };
}

export type WasteRow = { qty: number; value: number };

/** The loss split by cause and by item, valued at the movement's cost or the item's. */
export function wasteByTag(movements: StockMovement[], period: Period, items: StockItem[]): {
  perTag: Map<string, WasteRow>; perItem: Map<string, WasteRow>; totalQty: number; totalValue: number;
} {
  const costOf = new Map(items.map((i) => [i.id, i.cost]));
  const perTag = new Map<string, WasteRow>();
  const perItem = new Map<string, WasteRow>();
  let totalQty = 0;
  let totalValue = 0;
  for (const m of movements) {
    if (m.reason !== "wastage" || m.at < period.from || m.at >= period.to) continue;
    const qty = -m.qty;
    const value = qty * (m.cost ?? costOf.get(m.stockId) ?? 0);
    const tag = m.tag ?? "other";
    const byCause = perTag.get(tag) ?? { qty: 0, value: 0 };
    byCause.qty += qty;
    byCause.value += value;
    perTag.set(tag, byCause);
    const byStock = perItem.get(m.stockId) ?? { qty: 0, value: 0 };
    byStock.qty += qty;
    byStock.value += value;
    perItem.set(m.stockId, byStock);
    totalQty += qty;
    totalValue += value;
  }
  return { perTag, perItem, totalQty, totalValue };
}

/** Manual changes only — purchases recorded here, wastage and counts — newest first. Sales live in Spend & profit. */
export function activity(movements: StockMovement[], period: Period, opts: { person?: string } = {}): StockMovement[] {
  const manual = new Set<StockMovement["reason"]>(["purchase", "wastage", "correction"]);
  return movements
    .filter((m) => manual.has(m.reason) && m.at >= period.from && m.at < period.to)
    .filter((m) => !opts.person || m.by === opts.person)
    .sort((a, b) => b.at - a.at);
}

/** Excel runs a cell that starts with =, +, - or @ as a formula, so those are prefixed. */
const cell = (value: string | number) => {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function toCsv(header: string[], rows: (string | number)[][]): string {
  return [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}