import type { BusinessType } from "./features";
import type { Order, Product } from "./types";

export type Area = BusinessType | "unassigned";

export const areaOf = (productId: string, products: Product[]): Area =>
  products.find((p) => p.id === productId)?.area ?? "unassigned";

/**
 * The orders that sold something from one area, cut down to those lines.
 * Order discounts are not split between areas, so the totals are before discount.
 */
export function ordersInArea(orders: Order[], products: Product[], area: Area): Order[] {
  return orders.flatMap((o) => {
    const lines = o.lines.filter((l) => areaOf(l.productId, products) === area);
    return lines.length ? [{ ...o, lines, total: lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0) }] : [];
  });
}

/** How much of each stock item the paid orders used, split by area, from the current recipes. */
export function usageByArea(orders: Order[], products: Product[]): Map<string, Map<Area, number>> {
  const usage = new Map<string, Map<Area, number>>();
  for (const order of orders) {
    if (order.status !== "paid") continue;
    for (const line of order.lines) {
      const product = products.find((p) => p.id === line.productId);
      for (const ing of product?.recipe ?? []) {
        const byArea = usage.get(ing.stockId) ?? new Map<Area, number>();
        const area = product!.area ?? "unassigned";
        byArea.set(area, (byArea.get(area) ?? 0) + ing.qty * line.qty);
        usage.set(ing.stockId, byArea);
      }
    }
  }
  return usage;
}
