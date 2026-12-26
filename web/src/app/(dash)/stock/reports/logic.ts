import { lineOptionLabels } from "@/lib/options";
import type { CartLine, Ingredient, Order, Product, StockItem, StockMovement } from "@/lib/types";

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

export type SalesProfitRow = {
  productId: string;
  name: string;
  taken: Ingredient[];
  sold: number;
  costSet: boolean;
  costEach?: number;
  priceEach: number;
  revenue: number;
  cost?: number;
  grossProfit?: number;
};

/** Food, coffee and the like: nothing comes from stock, so the sale is only money earned. */
const offStock = (product?: Product) =>
  !!product && product.recipe.length === 0 && !product.options.some((g) => g.choices.some((c) => c.recipe?.length));

/**
 * Whether a sold line belongs to the stock table or to the menu-only one. The menu item as it is
 * now decides; a deleted item goes by what its sale took.
 */
export function fromStock(products: Product[]): (line: CartLine) => boolean {
  const byId = new Map(products.map((p) => [p.id, p]));
  return (line) => {
    const product = byId.get(line.productId);
    return product ? !offStock(product) : !!line.ingredients?.length;
  };
}

export type MenuSaleRow = { productId: string; name: string; options?: string; sold: number; price: number; total: number };

/**
 * What each menu item sold: paid orders in the period, with discounts shared across lines in
 * proportion to line value. Price is the average charged per unit; total is the money taken.
 * Different option choices keep their labels and amounts in their own rows.
 */
export function menuSalesReport(orders: Order[], period: Period, keep: (line: CartLine) => boolean = () => true): {
  rows: MenuSaleRow[];
  totals: { sold: number; total: number };
} {
  const inPeriod = (at: number) => at >= period.from && at < period.to;
  const paid = orders
    .filter((o) => o.status === "paid" && inPeriod(o.createdAt))
    .sort((a, b) => a.createdAt - b.createdAt);
  const byVariant = new Map<string, { productId: string; name: string; options?: string; sold: number; total: number }>();

  for (const order of paid) {
    const subtotal = order.lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);
    const net = Math.max(0, order.total);
    const share = subtotal > 0 ? net / subtotal : 0;
    for (const line of order.lines) {
      if (!keep(line)) continue;
      const options = lineOptionLabels(line, ", ");
      const key = `${line.productId}|${options}`;
      const row = byVariant.get(key) ?? { productId: line.productId, name: line.name, ...(options && { options }), sold: 0, total: 0 };
      row.name = line.name;
      row.sold += line.qty;
      row.total += line.unitPrice * line.qty * share;
      byVariant.set(key, row);
    }
  }

  const rows = [...byVariant.values()]
    .map((row) => ({ ...row, price: row.sold > 0 ? row.total / row.sold : 0 }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name) || (a.options ?? "").localeCompare(b.options ?? ""));
  return {
    rows,
    totals: {
      sold: rows.reduce((sum, row) => sum + row.sold, 0),
      total: rows.reduce((sum, row) => sum + row.total, 0),
    },
  };
}

export type SalesProfitTotals = {
  sold: number;
  revenue: number;
  cost: number;
  grossProfit: number;
  excludedRevenue: number;
};

export type MissingCostItem = { productId: string; name: string };

export type SalesProfitReport = {
  rows: SalesProfitRow[];
  totals: SalesProfitTotals;
  margin: number;
  missingCosts: boolean;
  /** Units sold whose line has a complete cost, for the "X of Y items sold" hint. */
  costedSold: number;
  /** The best-selling menu item names, all of them when quantities tie. */
  bestSellers: string[];
  bestQty: number;
  /** Stock-linked menu items with an ingredient that has no positive cost. */
  missingCostItems: MissingCostItem[];
};

/**
 * Sales and profit using the cost and recipe snapshots saved on each paid order line.
 * Each order's paid total (after the discount) is shared across its lines in proportion to
 * line value. Void and open orders are ignored. An item with any sale lacking a saved cost is
 * shown as cost-not-set and left out of totals.
 */
export function salesProfitReport(
  orders: Order[], products: Product[], items: StockItem[], period: Period, keep: (line: CartLine) => boolean = () => true,
): SalesProfitReport {
  const inPeriod = (at: number) => at >= period.from && at < period.to;
  const productById = new Map(products.map((p) => [p.id, p]));
  const costOf = new Map(items.map((i) => [i.id, i.cost]));
  const paid = orders
    .filter((o) => o.status === "paid" && inPeriod(o.createdAt))
    .sort((a, b) => a.createdAt - b.createdAt);

  type Agg = {
    productId: string; name: string; taken: Ingredient[]; sold: number;
    costSet: boolean; cost: number; revenue: number;
  };
  const byProduct = new Map<string, Agg>();

  for (const order of paid) {
    const subtotal = order.lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);
    const net = Math.max(0, order.total);
    const share = subtotal > 0 ? net / subtotal : 0;

    for (const line of order.lines) {
      // Left out only after the discount was shared, so both tables add up to what was paid.
      if (!keep(line)) continue;
      const product = productById.get(line.productId);
      const row = byProduct.get(line.productId) ?? {
        productId: line.productId, name: product?.name ?? line.name, taken: [],
        sold: 0, costSet: true, cost: 0, revenue: 0,
      };
      row.name = product?.name ?? line.name;
      row.sold += line.qty;
      row.revenue += line.unitPrice * line.qty * share;

      const recipe = line.ingredients ?? product?.recipe;
      // Everything that left stock for this item, so shots and whole bottles add up.
      for (const ing of recipe ?? []) {
        const found = row.taken.find((t) => t.stockId === ing.stockId);
        if (found) found.qty += ing.qty * line.qty;
        else row.taken.push({ stockId: ing.stockId, qty: ing.qty * line.qty });
      }

      if (typeof line.unitCost === "number" && Number.isFinite(line.unitCost) && line.unitCost > 0) {
        row.cost += line.unitCost * line.qty;
      } else if (!offStock(product) || line.ingredients?.length) {
        row.costSet = false;
      }
      byProduct.set(line.productId, row);
    }
  }

  const rows: SalesProfitRow[] = [...byProduct.values()].map((row) => {
    const costEach = row.costSet && row.sold > 0 ? row.cost / row.sold : undefined;
    const grossProfit = row.costSet ? row.revenue - row.cost : undefined;
    return {
      productId: row.productId,
      name: row.name,
      taken: row.taken,
      sold: row.sold,
      costSet: row.costSet,
      ...(costEach !== undefined && { costEach }),
      priceEach: row.sold > 0 ? row.revenue / row.sold : 0,
      revenue: row.revenue,
      ...(row.costSet && { cost: row.cost, grossProfit }),
    };
  }).sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));

  const sold = rows.reduce((sum, row) => sum + row.sold, 0);
  const revenue = rows.reduce((sum, row) => sum + row.revenue, 0);
  const cost = rows.reduce((sum, row) => sum + (row.cost ?? 0), 0);
  const excludedRevenue = rows.reduce((sum, row) => sum + (row.costSet ? 0 : row.revenue), 0);
  const grossProfit = revenue - excludedRevenue - cost;
  const costedRevenue = revenue - excludedRevenue;
  const costedSold = rows.reduce((sum, row) => sum + (row.costSet ? row.sold : 0), 0);
  const bestQty = rows.reduce((best, row) => Math.max(best, row.sold), 0);
  const bestSellers = bestQty > 0
    ? rows.filter((row) => row.sold === bestQty).map((row) => row.name).sort((a, b) => a.localeCompare(b))
    : [];
  const costKnown = (stockId: string) => {
    const cost = costOf.get(stockId);
    return typeof cost === "number" && Number.isFinite(cost) && cost > 0;
  };
  const gaps = new Map<string, string>();
  for (const product of products) {
    if (product.recipe.some((ing) => !costKnown(ing.stockId))) {
      gaps.set(product.id, product.name);
    }
  }
  // A dish that takes nothing from stock now is not something to add a cost to, whatever an old sale took.
  for (const row of rows) if (!row.costSet && !offStock(productById.get(row.productId))) gaps.set(row.productId, row.name);
  const missingCostItems = [...gaps].map(([productId, name]) => ({ productId, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    rows,
    totals: { sold, revenue, cost, grossProfit, excludedRevenue },
    margin: costedRevenue > 0 ? (grossProfit / costedRevenue) * 100 : 0,
    missingCosts: rows.some((row) => !row.costSet),
    costedSold,
    bestSellers,
    bestQty,
    missingCostItems,
  };
}

/** The report without the items that lack a cost: their rows go, and the totals cover what is left. */
export function costedOnly(report: SalesProfitReport): SalesProfitReport {
  const { revenue, excludedRevenue } = report.totals;
  return {
    ...report,
    rows: report.rows.filter((row) => row.costSet),
    totals: {
      ...report.totals,
      sold: report.costedSold,
      revenue: revenue - excludedRevenue,
      excludedRevenue: 0,
    },
  };
}

/** The profit card's hint, which says how much of the period's sales the figure is based on. */
export function profitHint(report: SalesProfitReport): string {
  if (report.totals.sold === 0) return "No sales in this period";
  if (!report.missingCosts) return "After stock costs";
  return `Based on ${report.costedSold} of ${report.totals.sold} items sold`;
}

/** The change against the previous period, only when both periods have complete costs. */
export function profitChange(now: SalesProfitReport, before: SalesProfitReport): string {
  if (now.totals.sold === 0 || before.totals.sold === 0) return "";
  if (now.missingCosts || before.missingCosts) return "";
  const previous = before.totals.grossProfit;
  if (previous <= 0) return "";
  const percent = Math.round(((now.totals.grossProfit - previous) / previous) * 100);
  return `${now.totals.grossProfit >= previous ? "▲" : "▼"} ${Math.abs(percent)}% vs previous`;
}

/** The recipe shown in the "Takes from stock" column, with stock units when known. */
export function takenText(taken: Ingredient[], items: StockItem[]): string {
  if (taken.length === 0) return "—";
  const stockById = new Map(items.map((i) => [i.id, i]));
  return taken.map((ing) => {
    const item = stockById.get(ing.stockId);
    const qty = Number(ing.qty.toFixed(3)).toLocaleString("en-US");
    return `${item?.name ?? ing.stockId} ${qty}${item?.unit ? ` ${item.unit}` : ""}`;
  }).join(", ");
}

const csvNumber = (n: number) => Math.round(n * 1000) / 1000;

/** The page's three tables in one file: stock, menu only, and what they add up to. */
export function reportCsv(stock: SalesProfitReport, menu: ReturnType<typeof menuSalesReport>, items: StockItem[], lost?: ReturnType<typeof losses>): string {
  return [
    "Stock products: sales and profit", salesProfitCsv(stock, items), "",
    "Menu only: money earned",
    toCsv(["Menu item", "Options", "Average price", "Sold", "Money"], [
      ...menu.rows.map((r) => [r.name, r.options ?? "", csvNumber(r.price), r.sold, csvNumber(r.total)]),
      ["Total", "", "", menu.totals.sold, csvNumber(menu.totals.total)],
    ]),
    ...(lost?.rows.length ? ["", "Losses", toCsv(["Stock item", "Why", "Quantity", "Unit", "Value at cost"], [
      ...lost.rows.map((r) => [r.name, r.why, r.qty, r.unit, r.value === null ? "Cost not set" : csvNumber(r.value)]),
      ["Total", "", "", "", csvNumber(lost.total)],
    ])] : []),
  ].join("\r\n");
}

/** The same table as the page, with its Total row, ready for Excel. */
export function salesProfitCsv(report: SalesProfitReport, items: StockItem[]): string {
  const header = ["Menu item", "Taken from stock", "Sold", "Cost each", "Average price", "Revenue", "Cost", "Profit"];
  const rows: (string | number)[][] = report.rows.map((row) => [
    row.name,
    takenText(row.taken, items),
    csvNumber(row.sold),
    row.costSet ? csvNumber(row.costEach ?? 0) : "Cost not set",
    csvNumber(row.priceEach),
    csvNumber(row.revenue),
    row.costSet ? csvNumber(row.cost ?? 0) : "Cost not set",
    row.costSet ? csvNumber(row.grossProfit ?? 0) : "Cost not set",
  ]);
  const totals = report.totals;
  rows.push([
    "Total", "", csvNumber(totals.sold), "", "", csvNumber(totals.revenue),
    csvNumber(totals.cost), csvNumber(totals.grossProfit),
  ]);
  return toCsv(header, rows);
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

export type LossRow = { stockId: string; name: string; unit: string; why: string; qty: number; value: number | null };

/**
 * Stock that left without being sold: recorded wastage, by cause, and what a count found missing.
 * Counts are netted per item, so a miscount put right in the same period is not a loss.
 * A value is null when no cost is recorded; the total holds only the known ones.
 */
export function losses(movements: StockMovement[], period: Period, items: StockItem[]): { rows: LossRow[]; total: number; uncosted: number } {
  const byId = new Map(items.map((i) => [i.id, i]));
  const found = new Map<string, { stockId: string; why: string; qty: number; value: number; costed: boolean }>();
  for (const m of movements) {
    if ((m.reason !== "wastage" && m.reason !== "correction") || m.at < period.from || m.at >= period.to) continue;
    const why = m.reason === "correction" ? "Missing at count" : (m.tag ?? "other").replace(/^./, (c) => c.toUpperCase());
    const key = `${m.stockId}|${why}`;
    const row = found.get(key) ?? { stockId: m.stockId, why, qty: 0, value: 0, costed: true };
    const cost = m.cost ?? byId.get(m.stockId)?.cost;
    row.qty -= m.qty;
    if (cost) row.value -= m.qty * cost;
    else row.costed = false;
    found.set(key, row);
  }
  const rows = [...found.values()]
    .filter((r) => r.qty > 0)
    .map((r) => ({
      stockId: r.stockId, why: r.why, qty: Math.round(r.qty * 1000) / 1000, value: r.costed ? r.value : null,
      name: byId.get(r.stockId)?.name ?? r.stockId, unit: byId.get(r.stockId)?.unit ?? "",
    }))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || a.name.localeCompare(b.name));
  return { rows, total: rows.reduce((sum, r) => sum + (r.value ?? 0), 0), uncosted: rows.filter((r) => r.value === null).length };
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