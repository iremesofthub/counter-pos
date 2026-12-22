import type { CartLine, Product, StockItem, StockMovement } from "./types";

export function cartTotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
}

export function lineKey(line: Pick<CartLine, "productId" | "choices">): string {
  return `${line.productId}|${line.choices.join(",")}`;
}

export function addLine(lines: CartLine[], line: CartLine): CartLine[] {
  const key = lineKey(line);
  if (!lines.some((l) => lineKey(l) === key)) return [...lines, line];
  return lines.map((l) => (lineKey(l) === key ? { ...l, qty: l.qty + line.qty } : l));
}

/** Total stock used by a cart, one entry per stock item. */
export function stockUsage(lines: CartLine[], products: Product[]): Map<string, number> {
  const usage = new Map<string, number>();
  for (const line of lines) {
    const product = products.find((p) => p.id === line.productId);
    for (const ing of product?.recipe ?? []) {
      usage.set(ing.stockId, (usage.get(ing.stockId) ?? 0) + ing.qty * line.qty);
    }
  }
  return usage;
}

export function onHand(movements: StockMovement[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const m of movements) totals.set(m.stockId, (totals.get(m.stockId) ?? 0) + m.qty);
  return totals;
}

export function formatReceiptNo(device: string, seq: number): string {
  return `${device}-${String(seq).padStart(6, "0")}`;
}

export function money(amount: number, currency = "RWF"): string {
  return `${currency} ${Math.round(amount).toLocaleString("en-US")}`;
}

/** The cost of each sold row is kept, so a void nets its consumption value out of COGS. */
export function reverseMovements(movements: StockMovement[], at: number, by?: string): StockMovement[] {
  return movements.map((m) => ({ ...m, id: crypto.randomUUID(), qty: -m.qty, reason: "void", at, location: m.location, ...(by && { by }) }));
}

const roundCost = (n: number) => Math.round(n * 1000) / 1000;
const knownCost = (cost: number | undefined): cost is number =>
  typeof cost === "number" && Number.isFinite(cost) && cost > 0;

/**
 * Records each line's recipe and its ingredient cost at sale time. A line gets a unitCost only
 * when it has a recipe and every ingredient has a positive cost; otherwise cost stays unset.
 */
export function snapshotLines(lines: CartLine[], products: Product[], items: StockItem[]): CartLine[] {
  const productById = new Map(products.map((p) => [p.id, p]));
  const stockById = new Map(items.map((i) => [i.id, i]));
  return lines.map((line) => {
    const product = productById.get(line.productId);
    const ingredients = product?.recipe.map((ing) => ({ ...ing }));
    const costs = ingredients?.map((ing) => stockById.get(ing.stockId)?.cost);
    const unitCost = ingredients && ingredients.length > 0 && costs?.every(knownCost)
      ? roundCost(ingredients.reduce((sum, ing, index) => sum + ing.qty * (costs[index] as number), 0))
      : undefined;
    return {
      ...line,
      ...(ingredients && { ingredients }),
      ...(unitCost !== undefined && { unitCost }),
    };
  });
}

/** The cost per unit to record on each sale movement, only when that stock item has a positive cost. */
export function usageCosts(usage: Map<string, number>, items: StockItem[]): Map<string, number> {
  const stockById = new Map(items.map((i) => [i.id, i]));
  const costs = new Map<string, number>();
  for (const stockId of usage.keys()) {
    const cost = stockById.get(stockId)?.cost;
    if (knownCost(cost)) costs.set(stockId, cost);
  }
  return costs;
}
