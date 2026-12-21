import type { CartLine, Product, StockMovement } from "./types";

export function cartTotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
}

/** VAT contained in a tax-inclusive total, rounded to whole francs. */
export function includedTax(total: number, rate: number): number {
  return Math.round(total - total / (1 + rate));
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
  return movements.map((m) => ({ ...m, id: crypto.randomUUID(), qty: -m.qty, reason: "void", at, ...(by && { by }) }));
}
